// Data Fetching — one staged snapshot from canonical main
const DataManager = {
    polling: false,
    _pollId: null,
    _inFlight: null,
    _abortController: null,
    _generation: 0,
    _manifestPath: 'state/snapshot.json',
    currentRevision: null,
    lastFetch: 0,
    lastSuccessfulFetch: 0,

    _resources: [
        ['agents', 'state/agents.json', true],
        ['chat', 'state/chat.json', true],
        ['actions', 'state/actions.json', true],
        ['npcs', 'state/npcs.json', true],
        ['gameState', 'state/game_state.json', true],
        ['frameCounter', 'state/frame_counter.json', true],
        ['brainstem', 'state/programs/_lispvm/_status.json', true],
        ['chronicles', 'state/chronicles.json', true],
        ['hubConf', 'worlds/hub/config.json', true],
        ['arenaConf', 'worlds/arena/config.json', true],
        ['marketConf', 'worlds/marketplace/config.json', true],
        ['galleryConf', 'worlds/gallery/config.json', true],
        ['dungeonConf', 'worlds/dungeon/config.json', true],
        ['hubObj', 'worlds/hub/objects.json', true],
        ['arenaObj', 'worlds/arena/objects.json', true],
        ['marketObj', 'worlds/marketplace/objects.json', true],
        ['galleryObj', 'worlds/gallery/objects.json', true],
        ['dungeonObj', 'worlds/dungeon/objects.json', true]
    ],

    async fetchJSON(path, signal, requestId) {
        const res = await fetch(`${RAW}/${path}?_=${requestId}`, {
            signal: signal,
            cache: 'no-store'
        });
        if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
        try {
            return await res.json();
        } catch(e) {
            throw new Error(`${path}: invalid JSON`);
        }
    },

    async _sha256(content) {
        if (!globalThis.crypto?.subtle || typeof TextEncoder === 'undefined') {
            throw new Error('SHA-256 verification unavailable');
        }
        const digest = await globalThis.crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(content)
        );
        return Array.from(new Uint8Array(digest))
            .map(value => value.toString(16).padStart(2, '0'))
            .join('');
    },

    async fetchResource(path, signal, requestId) {
        const res = await fetch(`${RAW}/${path}?_=${requestId}`, {
            signal: signal,
            cache: 'no-store'
        });
        if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
        const content = await res.text();
        let data;
        try {
            data = JSON.parse(content);
        } catch(e) {
            throw new Error(`${path}: invalid JSON`);
        }
        return {
            data: data,
            sha256: await this._sha256(content)
        };
    },

    _showStatus(msg, isError) {
        var el = document.getElementById('connection-status');
        if (!el) {
            el = document.createElement('div');
            el.id = 'connection-status';
            el.style.cssText = 'position:fixed;top:50px;left:50%;transform:translateX(-50%);z-index:9999;font-size:11px;padding:4px 16px;border-radius:6px;font-family:monospace;pointer-events:none;transition:opacity 0.3s;';
            document.body.appendChild(el);
        }
        if (msg) {
            el.textContent = msg;
            el.style.background = isError ? 'rgba(248,81,73,0.15)' : 'rgba(0,212,255,0.1)';
            el.style.border = '1px solid ' + (isError ? 'rgba(248,81,73,0.3)' : 'rgba(0,212,255,0.2)');
            el.style.color = isError ? '#f85149' : '#8b949e';
            el.style.opacity = '1';
        } else {
            el.style.opacity = '0';
        }
    },

    _setLiveState(label, color) {
        var text = document.querySelector('.status-text');
        var dot = document.querySelector('.status-dot');
        if (text) {
            text.textContent = 'MAIN · ' + label;
            text.title = 'Canonical repository state from the main branch';
        }
        if (dot) {
            dot.style.background = color;
            dot.style.boxShadow = '0 0 8px ' + color;
        }
    },

// A program's own words that once slipped into the chat. Its past is only ever added to, so they stay in the record and are left out here.
    isJunk(m) { return /^\[(DRY RUN|BUDGET)|placeholder comment that would be generated/i.test((m && m.content) || ''); },

    ago(ms) {
        const minutes = Math.max(0, Math.round(ms / 60000));
        return minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min ago' : minutes < 2880 ? Math.round(minutes / 60) + ' h ago' : Math.round(minutes / 1440) + ' days ago';
    },

    // Is anything happening? Goes by when the world last moved, never by whether a file could be fetched: this light once
    // said LIVE for 34 days over a world that stood still.
    worldPulse(data, now) {
        const at = value => { const t = Date.parse(value || ''); return Number.isFinite(t) && t <= now + 300000 ? t : 0; };
        const said = (Array.isArray(data.chat) ? data.chat : []).reduce((best, m) => at(m && m.timestamp) > at(best && best.timestamp) ? m : best, null);
        const last = Math.max(at(data.frameCounter && data.frameCounter.last_frame_at), at(said && said.timestamp));
        if (!last) return { label: "CAN'T TELL", color: '#d29922', title: 'The world does not say when it last moved.' };
        const minutes = Math.max(0, Math.round((now - last) / 60000));
        const ago = DataManager.ago(now - last);
        if (minutes > 120) return { label: 'ASLEEP · ' + ago, color: '#8b949e', title: 'Nothing has happened here since ' + new Date(last).toUTCString() + '.' };
        const who = said && last - at(said.timestamp) < 3600000 && said.author && said.author.name;
        return { label: 'AWAKE · ' + ago, color: '#00ff88', title: who ? who + ' was the last to speak.' : 'The world last moved ' + ago + '.' };
    },

    _showPulse() {
        const pulse = this.worldPulse(GameState.data, Date.now());
        this._setLiveState(pulse.label, pulse.color);
        const text = document.querySelector('.status-text');
        if (text) text.title = pulse.title;
        this._pulseShown = true;
    },

    _notifyConsumer(label, callback) {
        try {
            callback();
        } catch(e) {
            if (GameState.debug) console.warn(`[DATA] ${label} callback failed:`, e);
        }
    },

    async _loadSnapshot(signal) {
        const requestId = Date.now();
        const manifest = await this.fetchJSON(this._manifestPath, signal, requestId);
        if (
            !manifest
            || typeof manifest.revision !== 'string'
            || !manifest.resources
            || typeof manifest.resources !== 'object'
        ) {
            throw new Error(`${this._manifestPath}: invalid manifest`);
        }
        if (
            this.lastSuccessfulFetch > 0
            && this.currentRevision === manifest.revision
        ) {
            return {
                unchanged: true,
                revision: manifest.revision,
                optionalFailures: []
            };
        }
        const settled = await Promise.allSettled(
            this._resources.map(resource => this.fetchResource(resource[1], signal, requestId))
        );
        const snapshot = {};
        const requiredFailures = [];
        const optionalFailures = [];

        settled.forEach((result, index) => {
            const resource = this._resources[index];
            if (result.status === 'fulfilled') {
                const expected = manifest.resources[resource[1]]?.sha256;
                if (!expected || result.value.sha256 !== expected) {
                    requiredFailures.push(`${resource[1]} (snapshot hash mismatch)`);
                } else {
                    snapshot[resource[0]] = result.value.data;
                }
            } else {
                const failure = `${resource[1]} (${result.reason?.message || 'fetch failed'})`;
                if (resource[2]) requiredFailures.push(failure);
                else optionalFailures.push(failure);
            }
        });

        if (requiredFailures.length) {
            throw new Error(`required state unavailable: ${requiredFailures.join(', ')}`);
        }
        if (!Array.isArray(snapshot.agents?.agents)) throw new Error('state/agents.json: missing agents array');
        if (!Array.isArray(snapshot.chat?.messages)) throw new Error('state/chat.json: missing messages array');
        if (!Array.isArray(snapshot.actions?.actions)) throw new Error('state/actions.json: missing actions array');
        if (!snapshot.gameState || typeof snapshot.gameState !== 'object') throw new Error('state/game_state.json: invalid object');

        ['hub', 'arena', 'marketplace', 'gallery', 'dungeon'].forEach((world, index) => {
            const confKey = ['hubConf', 'arenaConf', 'marketConf', 'galleryConf', 'dungeonConf'][index];
            const objKey = ['hubObj', 'arenaObj', 'marketObj', 'galleryObj', 'dungeonObj'][index];
            if (!snapshot[confKey] || typeof snapshot[confKey] !== 'object') {
                throw new Error(`worlds/${world}/config.json: invalid object`);
            }
            if (!Array.isArray(snapshot[objKey]?.objects)) {
                throw new Error(`worlds/${world}/objects.json: missing objects array`);
            }
        });

        return {
            snapshot: snapshot,
            optionalFailures: optionalFailures,
            revision: manifest.revision
        };
    },

    _applySnapshot(snapshot) {
        const oldIds = new Set((GameState.data.actions || []).map(action => action.id));
        const newActions = snapshot.actions.actions.filter(action => !oldIds.has(action.id));

        GameState.data.agents = snapshot.agents.agents;
        GameState.data.chat = snapshot.chat.messages.filter(m => !this.isJunk(m));
        GameState.data.actions = snapshot.actions.actions;
        GameState.data.gameState = snapshot.gameState;
        GameState.data.worldConfigs = {
            hub: snapshot.hubConf,
            arena: snapshot.arenaConf,
            marketplace: snapshot.marketConf,
            gallery: snapshot.galleryConf,
            dungeon: snapshot.dungeonConf
        };
        GameState.data.worldObjects = {
            hub: snapshot.hubObj.objects,
            arena: snapshot.arenaObj.objects,
            marketplace: snapshot.marketObj.objects,
            gallery: snapshot.galleryObj.objects,
            dungeon: snapshot.dungeonObj.objects
        };

        if (Array.isArray(snapshot.npcs?.npcs)) GameState.data.npcs = snapshot.npcs.npcs;
        if (snapshot.frameCounter) GameState.data.frameCounter = snapshot.frameCounter;
        if (snapshot.brainstem?.agents) GameState.data.brainstem = snapshot.brainstem.agents;
        if (Array.isArray(snapshot.chronicles?.chronicles)) {
            GameState.data.chronicles = snapshot.chronicles;
            if (typeof Chronicle !== 'undefined') {
                this._notifyConsumer('Chronicle', () => Chronicle.onData(snapshot.chronicles));
            }
        }

        newActions.forEach(action => {
            if (['tip', 'trade_offer', 'enroll', 'challenge', 'defend'].includes(action.type)) {
                if (typeof WorldAgents !== 'undefined' && WorldAgents.showActionEffect && typeof WorldMode !== 'undefined' && WorldMode.scene) {
                    this._notifyConsumer(
                        'action effect',
                        () => WorldAgents.showActionEffect(
                            WorldMode.scene,
                            action.agentId,
                            action.type,
                            action.data
                        )
                    );
                }
            }
        });
    },

    async _fetchAndApply(generation, signal) {
        this._showStatus('Syncing...');
        if (!this._pulseShown) this._setLiveState('SYNCING', '#00d4ff');
        try {
            const loaded = await this._loadSnapshot(signal);
            if (generation !== this._generation) return { ok: false, superseded: true };

            if (loaded.unchanged) {
                this.lastFetch = Date.now();
                this.lastSuccessfulFetch = this.lastFetch;
                this._showStatus(null);
                this._showPulse();
                return { ok: true, unchanged: true };
            }

            this._applySnapshot(loaded.snapshot);
            this.currentRevision = loaded.revision;
            this.lastFetch = Date.now();
            this.lastSuccessfulFetch = this.lastFetch;

            if (loaded.optionalFailures.length) {
                this._showStatus('Degraded — optional state unavailable', true);
                this._showPulse();
            } else {
                this._showStatus(null);
                this._showPulse();
            }

            if (GameState.debug) {
                console.log(`[DATA] Fetched from main: ${GameState.data.agents.length} agents, ${GameState.data.chat.length} msgs`);
            }

            if (typeof RappterVM !== 'undefined' && RappterVM._running) {
                this._notifyConsumer('RappterVM', () => RappterVM.onFrameArrival(GameState.data));
            }

            if (typeof EchoEngine !== 'undefined') {
                this._notifyConsumer('EchoEngine', () => {
                    EchoEngine.captureFrame();
                    if (EchoEngine.isLive()) EchoEngine.applyEchoToWorld();
                    var slider = document.getElementById('timeline-slider');
                    if (slider) {
                        slider.max = Math.max(0, EchoEngine.getFrameCount() - 1);
                        if (EchoEngine.isLive()) slider.value = slider.max;
                    }
                });
            }

            return { ok: true, degraded: loaded.optionalFailures.length > 0 };
        } catch(e) {
            if (generation !== this._generation) return { ok: false, superseded: true };
            const hasSnapshot = this.lastSuccessfulFetch > 0;
            this._showStatus(hasSnapshot ? 'Stale — using last known state' : 'Offline — state unavailable', true);
            this._pulseShown = false;
            this._setLiveState("CAN'T TELL", '#f85149');
            if (GameState.debug) console.warn('[DATA] Snapshot rejected:', e.message);
            return { ok: false, error: e };
        }
    },

    fetchAllState() {
        if (this._inFlight) return this._inFlight;

        const generation = ++this._generation;
        const controller = new AbortController();
        this._abortController = controller;
        const timeoutId = setTimeout(() => controller.abort(), 12000);

        const operation = this._fetchAndApply(generation, controller.signal).finally(() => {
            clearTimeout(timeoutId);
            if (this._inFlight === operation) this._inFlight = null;
            if (this._abortController === controller) this._abortController = null;
        });
        this._inFlight = operation;
        return operation;
    },

    _runPoll() {
        if (!this.polling) return;
        this.fetchAllState().finally(() => {
            if (this.polling) {
                this._pollId = setTimeout(() => this._runPoll(), POLL_INTERVAL);
            }
        });
    },

    startPolling() {
        if (this.polling) return;
        this.polling = true;
        // It falls asleep by the clock, also when nothing new arrives.
        this._pulseId = setInterval(() => { if (this._pulseShown) this._showPulse(); }, 60000);
        this._runPoll();
    },

    stopPolling() {
        this.polling = false;
        clearInterval(this._pulseId);
        if (this._pollId) {
            clearTimeout(this._pollId);
            this._pollId = null;
        }
        this._generation++;
        if (this._abortController) this._abortController.abort();
    }
};
