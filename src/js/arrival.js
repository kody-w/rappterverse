// Arrival — you come in beside somebody, close enough to read what they just said. The wall of text, the planets and the
// flight used to come first, and after a minute of pressing keys a visitor had met nobody.
const Arrival = {
    personId: null,
    held: false,
    angle: 0,
    _shown: '',
    talk: [],        // the last talk here, line by line, while you watch it
    step: 0,
    _nextAt: 0,
    _places: null,
    _middle: null,
    _story: '',

    // Only the arena is a battlefield. Everywhere else nothing attacks, and no weapons cover the people.
    peaceful(worldId) { return worldId !== 'arena'; },

    // The last thing each person here said, newest first.
    lastWords(worldId) {
        const here = new Set(GameState.getWorldAgents(worldId).map(a => a.id));
        const byWho = {};
        (GameState.data.chat || []).forEach(m => {
            const id = m && m.author && m.author.id;
            if (!here.has(id) || !m.content || m.world !== worldId) return;
            if (!byWho[id] || Date.parse(m.timestamp) >= Date.parse(byWho[id].timestamp)) byWho[id] = m;
        });
        return Object.values(byWho).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    },

    // The last talk here: the newest lines that answer each other, three at least. Two people passing the time of day are no talk: once they had
    // spoken, everything before them was lost, and half of the places showed visitors an old remark instead (27 December 2026).
    lastTalk(worldId) {
        const chat = GameState.data.chat || [], byId = {};
        chat.forEach(m => { byId[m.id] = m; });
        for (const last of chat.filter(m => m.world === worldId && m.replyTo && byId[m.replyTo]).reverse()) {
            const talk = [];
            for (let line = last; line && !talk.includes(line); line = byId[line.replyTo]) talk.unshift(line);
            if (talk.length > 2) return talk;
        }
        return [];
    },

    // Where to come in: where people last talked to each other, or else where somebody spoke last, unless the link asks for somebody or somewhere.
    where(link) {
        const asked = link && link.agent && GameState.data.agents.find(a => a.id === link.agent);
        if (asked && WORLDS[asked.world]) return asked.world;
        if (link && WORLDS[link.world]) return link.world;
        const talk = Object.keys(WORLDS).filter(w => this.peaceful(w)).map(w => this.lastTalk(w).pop()).filter(Boolean)
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
        if (talk) return talk.world;
        const newest = Object.keys(WORLDS).filter(w => this.peaceful(w)).map(w => this.lastWords(w)[0]).filter(Boolean)
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
        return newest ? newest.world : 'hub';
    },

    enter(worldId, agentId) {
        document.body.classList.toggle('peaceful', this.peaceful(worldId));
        if (!this.peaceful(worldId)) return;
        this.missed(worldId);
        const words = this.lastWords(worldId)[0];
        if (!agentId && this.listen(this.lastTalk(worldId))) return;
        this.meet(agentId || (words && words.author.id));
    },

    // Watch a talk from its first line. Whoever is in it stands side by side, so you see who says what to whom.
    listen(talk) {
        const people = [...new Set(talk.map(m => m.author.id))];
        if (people.length < 2 || people.some(id => !WorldAgents.agentMeshes[id])) return false;
        this.meet(people[0]);
        this.talk = talk;
        const at = WorldAgents.agentMeshes[people[0]].group.position.clone(), gap = window.innerWidth < 600 ? 0.9 : 1.7;
        this._places = people.map((id, i) => {
            const off = (i - (people.length - 1) / 2) * gap;
            return { id, x: at.x + Math.cos(this.angle) * off, z: at.z - Math.sin(this.angle) * off };
        });
        this._middle = at;
        this._say(0);
        return true;
    },

    _say(step) {
        this.step = step;
        this.personId = this.talk[step].author.id;
        // Time to read it, and a breath
        const about = !step && !this._story && this._place && this._place.sofar || '';
        this._nextAt = performance.now() + 1800 + (about + ' ' + this.talk[step].content).trim().split(/\s+/).length * 260;
        this.render();
    },

    // Called often: the next line when it is time, and a new talk as soon as one has come in.
    _follow() {
        if (!this.held || !this.talk.length || performance.now() < this._nextAt) return;
        if (this.step < this.talk.length - 1) { this._say(this.step + 1); return; }
        const newest = this.lastTalk(GameState.currentWorld);
        if (newest.length && newest[0].id !== this.talk[0].id) this.listen(newest);
    },

    meet(agentId) {
        const mesh = WorldAgents.agentMeshes[agentId];
        this.personId = mesh ? agentId : null;
        this.held = !!mesh;
        this.talk = [];
        this._places = null;
        if (mesh) {
            const at = mesh.group.position;
            this._makeRoom(agentId, at);
            this.angle = this._clearView(agentId, at);
            WorldMode.player.mesh.position.set(at.x + Math.sin(this.angle) * 2.5, 0, at.z + Math.cos(this.angle) * 2.5);
        }
        this.render();
    },

    // Dozens stand on the same few steps. Whoever is closer than an arm's length steps back, so that one person stands out.
    _makeRoom(agentId, at) {
        Object.entries(WorldAgents.agentMeshes).forEach(([id, m], i) => {
            if (id === agentId) return;
            const p = m.group.position;
            let dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
            if (d >= 3) return;
            if (d < 0.1) { dx = Math.sin(i * 2.4); dz = Math.cos(i * 2.4); d = 1; }
            p.x = at.x + dx / d * (3 + d / 2);
            p.z = at.z + dz / d * (3 + d / 2);
        });
    },

    // Names and speech bubbles only for whoever is near; all of them at once can't be read.
    labels() {
        const me = WorldMode.player && WorldMode.player.mesh.position;
        if (!me) return;
        Object.entries(WorldAgents.agentMeshes).forEach(([id, m]) => {
            const near = this.held ? id === this.personId || this._isIn(id) : Math.hypot(m.group.position.x - me.x, m.group.position.z - me.z) < 7;
            m.group.children.forEach(c => { if (c.isSprite && c !== m.bubble) c.visible = near; });
            m.bubble.visible = near && !this.held;
            m.group.children.forEach(c => { if (c.isSprite && c !== m.bubble) c.material.opacity = this._isIn(id) && id !== this.personId ? 0.35 : 1; });
            m.ring.scale.setScalar(this.held && id === this.personId ? 1.8 : 1);
        });
    },

    _isIn(id) { return !!this._places && this._places.some(p => p.id === id); },

    // From which side does nobody, and nothing, stand in between?
    _clearView(agentId, at) {
        let best = 0, fewest = Infinity;
        const things = [], people = new Set(Object.values(WorldAgents.agentMeshes).map(m => m.group));
        const collect = o => {
            if (people.has(o) || o === WorldMode.player.mesh) return;
            if (o.isMesh && !o.isInstancedMesh && o.visible) things.push(o);
            o.children.forEach(collect);
        };
        WorldMode.scene.updateMatrixWorld();
        collect(WorldMode.scene);
        const ray = new THREE.Raycaster();
        const head = new THREE.Vector3(at.x, at.y + 1.6, at.z), feet = new THREE.Vector3(at.x, at.y + 0.4, at.z);
        for (let i = 0; i < 12; i++) {
            const angle = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI / 6;
            const x = Math.sin(angle), z = Math.cos(angle);
            const between = Object.entries(WorldAgents.agentMeshes).filter(([id, m]) => {
                if (id === agentId) return false;
                const dx = m.group.position.x - at.x, dz = m.group.position.z - at.z, along = dx * x + dz * z;
                return along > -0.5 && along < 7 && Math.abs(dx * z - dz * x) < 1.4;
            }).length + [head, feet].filter(to => {
                const from = new THREE.Vector3(at.x + x * 6, at.y + 2.2, at.z + z * 6), way = to.clone().sub(from);
                ray.set(from, way.clone().normalize());
                ray.near = 0;
                ray.far = way.length() - 0.3;
                return ray.intersectObjects(things, false).length > 0;
            }).length * 3;
            if (between < fewest) { fewest = between; best = angle; }
        }
        return best;
    },

    // Called every frame. True while the camera stays with somebody; the first step you take lets go.
    camera(camera, keys) {
        const mesh = this.held && WorldAgents.agentMeshes[this.personId];
        const walking = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(k => keys[k]);
        if (!mesh || walking) this.held = false;
        if (WorldMode.player) WorldMode.player.mesh.visible = !this.held;
        if (!this.held) return false;
        const at = this._middle && this._places ? this._middle : mesh.group.position;
        const speaks = this._places && this._places.findIndex(p => p.id === this.personId);
        (this._places || [{ id: this.personId, x: at.x, z: at.z }]).forEach((p, i) => {
            const m = WorldAgents.agentMeshes[p.id];
            if (!m) return;
            m.behaviorState = 'idle';
            m.behaviorTimer = m.stateTimer = 2;
            m.group.position.x = p.x;
            m.group.position.z = p.z;
            // Whoever listens turns towards whoever speaks
            m.group.rotation.y = this.angle + (this._places ? Math.sign(speaks - i) * 0.7 : 0);
        });
        this._keepClear(at);
        // On a tall screen the card is above and the joystick below, so the person stands in the middle.
        const tall = window.innerWidth < 600;
        const far = this._places && tall ? 8 : 6;
        camera.position.set(at.x + Math.sin(this.angle) * far, at.y + 2.2, at.z + Math.cos(this.angle) * far);
        camera.lookAt(at.x, at.y + (tall ? (this._story || this._asking ? 3.4 : 1.6) : 1), at.z);
        return true;
    },

    // People go on walking about. Nobody walks through the one you are listening to, or between the two of you.
    _keepClear(at) {
        const x = Math.sin(this.angle), z = Math.cos(this.angle), wide = this._places ? 3.8 : 2.2;
        Object.entries(WorldAgents.agentMeshes).forEach(([id, m]) => {
            if (id === this.personId || this._isIn(id)) return;
            const p = m.group.position, dx = p.x - at.x, dz = p.z - at.z;
            const along = dx * x + dz * z, side = dx * z - dz * x;
            if (along < -2.2 || along > 7.5 || Math.abs(side) >= wide) return;
            const push = (side < 0 ? -1 : 1) * 0.12;
            p.x += z * push;
            p.z -= x * push;
        });
    },

    nearest() {
        const me = WorldMode.player && WorldMode.player.mesh.position;
        let best = null, near = 6;
        if (me) Object.entries(WorldAgents.agentMeshes).forEach(([id, m]) => {
            const d = Math.hypot(m.group.position.x - me.x, m.group.position.z - me.z);
            if (d < near) { near = d; best = id; }
        });
        return best;
    },

    // Something made or found here that you are standing at
    nearestThing() {
        const me = WorldMode.player && WorldMode.player.mesh.position;
        const at = me && WorldAgents.objectMeshes.filter(o => o.userData.made)
            .map(o => [Math.hypot(o.position.x - me.x, o.position.z - me.z), o.userData.made]).sort((a, b) => a[0] - b[0])[0];
        return at && at[0] < 3 ? at[1] : null;
    },

    render() {
        const box = document.getElementById('near-you');
        if (!box || GameState.mode !== 'world' || !this.peaceful(GameState.currentWorld)) return;
        this._follow();
        this.labels();
        const door = WorldAgents.interactTarget;
        const id = this.held ? this.personId : this.nearest();
        const words = this.lastWords(GameState.currentWorld);
        const talking = this.held && this.talk.length ? this.talk : null;
        const thing = this.held ? null : this.nearestThing();
        const said = thing ? null : talking ? talking[this.step] : words.find(m => m.author.id === id);
        const over = !talking || this.step === talking.length - 1;
        const others = talking ? [] : words.filter(m => m.author.id !== id).slice(0, 3);
        const when = said ? DataManager.ago(Date.now() - Date.parse(said.timestamp)) : '';
        const now = JSON.stringify([id, said && said.id, when, this._story, thing && thing.id, others.map(m => m.id), door && door.name, over && !this._story && this._place && this._place.deed && this._place.deed.id, talking && !this.step && !!this._place]);
        if (now === this._shown) return;
        this._shown = now;
        const line = (tag, cls, text, to) => {
            const el = document.createElement(tag);
            el.className = cls;
            el.textContent = text;
            to.appendChild(el);
            return el;
        };
        box.textContent = '';
        line('div', 'near-name', thing ? thing.name : id ? GameState.getAgentName(id) : WORLDS[GameState.currentWorld].name, box);
        line('div', 'near-when', thing ? (thing.by && thing.by.length ? 'by ' + thing.by.join(' and ') : 'found here') : said ? 'said this ' + when : id ? 'has not said anything here lately' : 'Nobody is beside you.', box);
        // What it is about, before the first line: strangers followed it better (63 to 70 of 100) than with the same words behind a button at the end
        if (talking && !this.step && !this._story && this._place && this._place.sofar) line('div', 'near-first', this._place.sofar, box);
        if (said) line('div', 'near-words', '\u201c' + said.content + '\u201d', box);
        if (thing) line('div', 'near-words', thing.description || '', box);
        if (this._story) line('div', 'near-story', this._story, box);
        // First they are heard, then you are asked
        this._asking = !thing && over && !this._story && !!this.openDeed(this._place);
        box.classList.toggle('near-scene', this._asking && !!this.chosen()[this._place.deed.id]);
        if (this._asking) this._renderDeed(line, box);
        if (talking && over && !this._story) line('div', 'near-next', this.nextTalk(this._place), box);
        const row = line('div', 'near-others', others.length ? 'Go to' : '', box);
        const press = (text, does) => {
            const button = line('button', 'near-go', text, row);
            button.type = 'button';
            button.addEventListener('click', () => { button.blur(); does(); });
        };
        if (talking) {
            line('span', '', `${this.step + 1} of ${talking.length}`, row);
            if (over) press('Again', () => this.listen(talking));
            else press('Next', () => this._say(this.step + 1));
            press(this._story ? 'Close' : 'What is going on?', () => this.story());
        } else if (this.lastTalk(GameState.currentWorld).length) {
            press('Listen to them', () => this.listen(this.lastTalk(GameState.currentWorld)));
        }
        others.forEach(m => {
            const button = line('button', 'near-go', GameState.getAgentName(m.author.id), row);
            button.type = 'button';
            button.title = m.content;
            button.addEventListener('click', () => { button.blur(); this.meet(m.author.id); });
        });
        if (door) {
            const through = line('button', 'near-go', 'Through to ' + door.name, row);
            through.type = 'button';
            through.addEventListener('click', () => WorldMode.interact());
        }
        const out = line('button', 'near-go near-out', 'All worlds', row);
        out.type = 'button';
        out.addEventListener('click', () => this.leave());
    },

    // What a place's own record says that this visitor hasn't read yet. Kept in their browser, sent nowhere.
    newToYou(place, before) {
        const now = [...(place.morning ? ['This morning: ' + place.morning.text] : []), ...(place.now || []), ...(place.lost || []).map(l => 'Lost for good: ' + l.name + (l.why ? ', ' + l.why : ''))];
        return { now, news: before ? now.filter(line => !before.includes(line)) : [] };
    },

    async missed(worldId) {
        let store = {};
        try { store = JSON.parse(localStorage.getItem('rappterverse-seen') || '{}') || {}; } catch(e) { /* every visit is the first */ }
        try {
            const place = (await (await fetch(`${RAW}/state/company.json?_=${Date.now()}`, { cache: 'no-store' })).json()).places[worldId];
            if (!place) return;
            if (GameState.currentWorld === worldId) {
                this._place = place;
                this._shown = '';
                if (this.talk.length && !this.step) this._say(0);     // now that it says what it is about, that wants reading too
            }
            // The chat holds the last hundred lines of the whole world. Where a talk has dropped out of it, the place itself still knows it.
            if (GameState.currentWorld === worldId && GameState.mode === 'world' && !this.talk.length && !this.lastTalk(worldId).length && (place.talk || []).length > 2) this.listen(place.talk);
            const before = store[worldId], { now, news } = this.newToYou(place, before && before.lines);
            localStorage.setItem('rappterverse-seen', JSON.stringify({ ...store, [worldId]: { lines: now, at: Date.now() } }));
            const told = JSON.parse(localStorage.getItem('rappterverse-told') || '{}') || {}, came = this.cameOf(place, this.chosen(), told);
            if (came && GameState.currentWorld === worldId && GameState.mode === 'world') {
                localStorage.setItem('rappterverse-told', JSON.stringify({ ...told, [came.id]: true }));
                this._story = came.text;
                this.render();
                return;
            }
            if (!news.length || GameState.currentWorld !== worldId || GameState.mode !== 'world' || this._story) return;
            this._story = `You were here ${DataManager.ago(Date.now() - before.at)}. Since then:\n` + news.slice(-4).map(n => '\u2022 ' + n).join('\n');
            this.render();
        } catch(e) { /* without it you simply come in */ }
    },

    // ── One question in every place, for whoever is here to settle by tomorrow morning (scripts/deeds.py) ──

    // The answers this visitor gave, kept in their browser: {question id: answer number}
    chosen(add) {
        let mine = {};
        try { mine = JSON.parse(localStorage.getItem('rappterverse-deeds') || '{}') || {}; } catch(e) { /* nothing kept */ }
        if (add) {
            mine = { ...mine, ...add };
            try { localStorage.setItem('rappterverse-deeds', JSON.stringify(mine)); } catch(e) { /* it still counts on GitHub */ }
        }
        return mine;
    },

    // When they will talk here again, as this place's own rhythm has it. "Nothing tells me when the next bit comes, so I have no reason to come back."
    nextTalk(place, now = Date.now()) {
        const due = place && place.gap ? Date.parse(place.lastTalk) + place.gap * 60000 : 0;
        if (!due || now - due > 3 * 36e5) return '';
        return due - now < 3 * 60000 ? 'They will talk again any minute.' : `They talk again at about ${new Date(due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
    },

    // Only what the page can show and GitHub can carry; anything else is no question.
    openDeed(place, now = Date.now()) {
        const d = place && place.deed;
        const good = d && /^[a-z]+-\d{4}-\d{2}-\d{2}$/.test(d.id) && typeof d.ask === 'string' && Array.isArray(d.choices) && d.choices.length > 1 && Array.isArray(d.scenes) && d.scenes.length === d.choices.length && Date.parse(d.until) > now;
        return good ? d : null;
    },

    // An issue in the visitor's own name, already written: they read it and press Submit. The page itself holds no key.
    deedUrl(deed, choice) {
        const text = `I say: **${deed.choices[choice - 1]}**\n\n${deed.to} asked: ${deed.ask}\n\nPress the green button to send it. Until the next morning you can edit the number below, or close this to take it back.\n\n`
            + '```json\n' + JSON.stringify({ action: 'deed', deed: deed.id, choice }) + '\n```\n';
        return `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(`[deed] ${deed.id}: ${deed.choices[choice - 1]}`)}&body=${encodeURIComponent(text)}`;
    },

    // What came of a question this visitor answered, once: the reason they looked in again.
    cameOf(place, mine, told = {}, now = Date.now()) {
        const theirs = place ? [...(place.deeds || []), place.settled, place.deed].filter(x => x && mine[x.id] && !told[x.id] && Date.parse(x.until) <= now && Array.isArray((x.after || [])[mine[x.id] - 1])).pop() : null;
        if (theirs) {
            const n = mine[theirs.id], rest = !theirs.how || theirs.chosen === n ? '' : theirs.chosen ? `\n\nOther visitors chose: ${theirs.choices[theirs.chosen - 1]}. So that is what the others here talk about.`
                : '\n\nIn the talk here they settled it themselves, so there it may have gone another way.';
            return { id: theirs.id, text: `You had said: ${theirs.choices[n - 1]}. This is what came of it.\n\n${theirs.after[n - 1].map(x => `${x.who}: ${x.says}`).join('\n')}${rest}` };
        }
        const d = ((place && place.deeds) || []).filter(x => mine[x.id] && x.came && !told[x.id]).pop();
        if (!d) return null;
        const yours = mine[d.id] === d.chosen;
        const how = !d.chosen ? 'In the end they settled it themselves.' : yours ? 'And so it was done.' : `But it went the other way: ${d.choices[d.chosen - 1]}.`;
        return { id: d.id, text: `${d.to} had asked you: ${d.ask}\nYou said: ${d.choices[mine[d.id] - 1]}. ${how}\n${d.came}` };
    },

    // You say what they should do, and in your visit they do it, at once. What came of it you hear tomorrow (cameOf), whatever the others chose:
    // as "If it goes your way", with the real thing to be waited for, it kept most strangers away (35 of 100 came back, 39 this way).
    // Blind readers: coming back 39 to 50 of 100 this way; 39 to 22 when they only had to wait for it, 41 to 30 when it asked for an account at once.
    // So sending it with GitHub, which makes it count, is offered to whoever has answered on an earlier day.
    _renderDeed(line, box) {
        const d = this.openDeed(this._place);
        if (!d) return;
        const all = this.chosen(), mine = all[d.id], when = new Date(d.until).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' });
        const card = line('div', 'near-deed', '', box);
        const button = (text, row, does) => {
            const b = line('button', 'near-go', text, row);
            b.type = 'button';
            b.addEventListener('click', () => { b.blur(); does(); });
        };
        const choose = n => { this.chosen({ [d.id]: n }); this._shown = ''; this.render(); box.scrollTop = 0; };
        if (!d.choices[mine - 1]) {
            line('b', '', `${d.to} asks you: `, card);
            line('span', '', d.ask, card);
            const row = line('div', 'near-others', '', card);
            d.choices.forEach((c, i) => button(c, row, () => choose(i + 1)));
            return;
        }
        const kept = Array.isArray((d.after || [])[mine - 1]);      // questions from before 27 December have no morning after of their own
        line('b', '', `${kept ? 'You said' : 'If it goes your way'}: ${d.choices[mine - 1]}`, card);
        d.scenes[mine - 1].forEach(x => { const p = line('div', 'near-line', '', card); line('b', '', `${x.who}: `, p); line('span', '', x.says, p); });
        line('div', 'near-when', kept ? 'That is how it went, because you said so. Look in tomorrow and they will tell you what came of it.' : `What they really do shows ${when}.`, card);
        const row = line('div', 'near-others', '', card);
        if (!kept) d.choices.forEach((c, i) => { if (i + 1 !== mine) button(`Or: ${c}`, row, () => choose(i + 1)); });
        if (!d.ahead && Object.keys(all).some(id => id.slice(-10) < d.id.slice(-10))) {      // what was written ahead (scripts/stock.py) no vote can change
            button('Make it count', row, () => window.open(this.deedUrl(d, mine), '_blank', 'noopener'));
            line('span', '', 'What most visitors send is what happens for everybody. It opens GitHub with everything filled in, and your GitHub name will be public.', row);
        }
    },

    // For whoever comes in the middle: what is true here just now, as the world itself keeps it.
    async story() {
        if (this._story) { this._story = ''; this.render(); return; }
        const world = GameState.currentWorld;
        let text = 'Nobody has written that down yet.';
        try {
            const res = await fetch(`${RAW}/state/company.json?_=${Date.now()}`, { cache: 'no-store' });
            const place = res.ok && (await res.json()).places[world];
            const lines = this.newToYou(place).now;
            // Eight to ten facts at once were "homework" to strangers: two sentences first, and the facts only where nobody has written those
            if (place && place.sofar) text = place.sofar;
            else if (lines.length) text = lines.map(n => '\u2022 ' + n).join('\n');
        } catch(e) { /* the talk can be followed without it */ }
        if (GameState.currentWorld !== world) return;
        this._story = text;
        this.render();
    },

    leave() {
        WorldMode.cleanup();
        if (typeof HUD !== 'undefined' && HUD.hideWorldPanels) HUD.hideWorldPanels();
        GameState.setMode('galaxy');
        Galaxy.show();
    },

    cleanup() {
        document.body.classList.remove('peaceful');
        this.personId = null;
        this.held = false;
        this._shown = '';
        this._story = '';
        this._place = null;
        this._asking = false;
        this.talk = [];
        this._places = null;
    }
};
