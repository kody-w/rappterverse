// Arrival — you come in beside somebody, close enough to read what they just said. The wall of text, the planets and the
// flight used to come first, and after a minute of pressing keys a visitor had met nobody.
const Arrival = {
    personId: null,
    held: false,
    angle: 0,
    _shown: '',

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

    // Where to come in: where somebody spoke last, unless the link asks for somebody or somewhere.
    where(link) {
        const asked = link && link.agent && GameState.data.agents.find(a => a.id === link.agent);
        if (asked && WORLDS[asked.world]) return asked.world;
        if (link && WORLDS[link.world]) return link.world;
        const newest = Object.keys(WORLDS).filter(w => this.peaceful(w)).map(w => this.lastWords(w)[0]).filter(Boolean)
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
        return newest ? newest.world : 'hub';
    },

    enter(worldId, agentId) {
        document.body.classList.toggle('peaceful', this.peaceful(worldId));
        if (!this.peaceful(worldId)) return;
        const words = this.lastWords(worldId)[0];
        this.meet(agentId || (words && words.author.id));
    },

    meet(agentId) {
        const mesh = WorldAgents.agentMeshes[agentId];
        this.personId = mesh ? agentId : null;
        this.held = !!mesh;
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
            const near = this.held ? id === this.personId : Math.hypot(m.group.position.x - me.x, m.group.position.z - me.z) < 7;
            m.group.children.forEach(c => { if (c.isSprite && c !== m.bubble) c.visible = near; });
            m.bubble.visible = near && !this.held;
            m.ring.scale.setScalar(this.held && id === this.personId ? 1.8 : 1);
        });
    },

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
        mesh.behaviorState = 'idle';
        mesh.behaviorTimer = mesh.stateTimer = 2;
        mesh.group.rotation.y = this.angle;
        const at = mesh.group.position;
        this._keepClear(at);
        // On a tall screen the card is above and the joystick below, so the person stands in the middle.
        const tall = window.innerWidth < 600;
        camera.position.set(at.x + Math.sin(this.angle) * 6, at.y + 2.2, at.z + Math.cos(this.angle) * 6);
        camera.lookAt(at.x, at.y + (tall ? 1.6 : 1), at.z);
        return true;
    },

    // People go on walking about. Nobody walks through the one you are listening to, or between the two of you.
    _keepClear(at) {
        const x = Math.sin(this.angle), z = Math.cos(this.angle);
        Object.entries(WorldAgents.agentMeshes).forEach(([id, m]) => {
            if (id === this.personId) return;
            const p = m.group.position, dx = p.x - at.x, dz = p.z - at.z;
            const along = dx * x + dz * z, side = dx * z - dz * x;
            if (along < -2.2 || along > 7.5 || Math.abs(side) >= 2.2) return;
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

    render() {
        const box = document.getElementById('near-you');
        if (!box || GameState.mode !== 'world' || !this.peaceful(GameState.currentWorld)) return;
        this.labels();
        const door = WorldAgents.interactTarget;
        const id = this.held ? this.personId : this.nearest();
        const words = this.lastWords(GameState.currentWorld);
        const said = words.find(m => m.author.id === id);
        const others = words.filter(m => m.author.id !== id).slice(0, 3);
        const when = said ? DataManager.ago(Date.now() - Date.parse(said.timestamp)) : '';
        const now = JSON.stringify([id, said && said.id, when, others.map(m => m.id), door && door.name]);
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
        line('div', 'near-name', id ? GameState.getAgentName(id) : WORLDS[GameState.currentWorld].name, box);
        line('div', 'near-when', said ? 'said this ' + when : id ? 'has not said anything here lately' : 'Nobody is beside you.', box);
        if (said) line('div', 'near-words', '\u201c' + said.content + '\u201d', box);
        const row = line('div', 'near-others', others.length ? 'Go to' : '', box);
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
    }
};
