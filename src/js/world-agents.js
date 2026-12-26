// World Agents — NPC Meshes, Portals, Screens, Decorations, Interactions
// === v1: CharacterKit — shared low-poly humanoids (replaces the capsule peg) ===
// All geometries and accessory materials are created once and shared by every
// character; only the per-agent body/head materials (which existing code
// recolours per agent) stay per-agent, exactly as before.
const CharacterKit = {
    _g: null, _m: null,
    ARCHETYPES: ['fighter', 'trader', 'social', 'explorer', 'builder'],
    geos() {
        if (this._g) return this._g;
        const B = (x, y, z) => new THREE.BoxGeometry(x, y, z);
        const C = (a, b, h, s) => new THREE.CylinderGeometry(a, b, h, s);
        this._g = {
            leg: B(0.18, 0.55, 0.2),
            visor: B(0.32, 0.07, 0.06),
            torso: {
                fighter: B(0.74, 0.72, 0.42),
                trader: C(0.26, 0.37, 0.74, 8),
                social: C(0.17, 0.36, 0.8, 8),
                explorer: B(0.5, 0.72, 0.32),
                builder: B(0.64, 0.68, 0.42),
                hero: B(0.6, 0.72, 0.36),
            },
            arm: {
                fighter: B(0.21, 0.62, 0.21), trader: B(0.14, 0.56, 0.14), social: B(0.11, 0.56, 0.11),
                explorer: B(0.13, 0.6, 0.13), builder: B(0.17, 0.58, 0.17), hero: B(0.14, 0.58, 0.14),
            },
            pad: B(0.3, 0.14, 0.34),
            crest: B(0.06, 0.2, 0.44),
            brim: C(0.44, 0.44, 0.04, 10),
            crown: C(0.2, 0.23, 0.22, 8),
            pack: B(0.4, 0.42, 0.18),
            bun: new THREE.SphereGeometry(0.14, 6, 4),
            hood: new THREE.ConeGeometry(0.3, 0.46, 8),
            roll: C(0.11, 0.11, 0.52, 6),
            hardhat: new THREE.SphereGeometry(0.29, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
            hardbrim: C(0.34, 0.34, 0.03, 10),
            belt: B(0.68, 0.08, 0.46),
            cape: new THREE.PlaneGeometry(0.62, 0.95),
            heroCrest: new THREE.ConeGeometry(0.09, 0.24, 4),
        };
        return this._g;
    },
    mats() {
        if (this._m) return this._m;
        const S = (c, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6, metalness: 0.2 }, extra || {}));
        this._m = {
            leg: S(0x2a2c3a),
            visor: new THREE.MeshBasicMaterial({ color: 0x0b0d18 }),
            dark: S(0x3a3a48, { metalness: 0.5 }),
            leather: S(0x6b4a2a, { roughness: 0.85, metalness: 0 }),
            gold: S(0xffcc33, { emissive: 0x664400, emissiveIntensity: 0.4, metalness: 0.8, roughness: 0.3 }),
            hard: S(0xffb020, { roughness: 0.4 }),
            hair: S(0x2a1a14, { roughness: 0.9, metalness: 0 }),
            cape: new THREE.MeshStandardMaterial({ color: 0xff3366, emissive: 0x661022, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.7 }),
        };
        return this._m;
    },
    archetypeOf(agent) {
        if (!agent) return 'explorer';
        if (this.ARCHETYPES.indexOf(agent.archetype) >= 0) return agent.archetype;
        const t = agent.traits;
        if (t && typeof t === 'object') {
            let best = null, bv = -1;
            this.ARCHETYPES.forEach(k => { if (typeof t[k] === 'number' && t[k] > bv) { bv = t[k]; best = k; } });
            if (best) return best;
        }
        let h = 0; const s = String(agent.id || agent.name || '');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
        return this.ARCHETYPES[Math.abs(h) % this.ARCHETYPES.length];
    },
    _mesh(geo, mat, x, y, z, parent) {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
    },
    // v1b: pooled part = an empty Object3D placeholder (no draw call); the
    // CharacterPool draws every placeholder of one geometry+material as one
    // InstancedMesh. tint=true parts follow the agent's own body material.
    _slot(geo, mat, x, y, z, parent, parts, tint) {
        const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o);
        o.userData.kp = { geo, mat, tint: !!tint }; parts.push(o); return o;
    },
    // Builds torso (returned as `body`, at y 0.9 like the old cylinder) with
    // arms/legs parented to it, and the head (y 1.65) with its accessories.
    build(group, bodyMat, headMat, kind, opts) {
        const G = this.geos(), M = this.mats();
        opts = opts || {};
        const parts = [];
        const mk = opts.pool
            ? (geo, mat, x, y, z, parent) => this._slot(geo, mat === bodyMat ? null : mat, x, y, z, parent, parts, mat === bodyMat)
            : this._mesh.bind(this);
        const body = new THREE.Mesh(G.torso[kind] || G.torso.explorer, bodyMat);
        body.position.y = 0.9;
        group.add(body);
        const head = new THREE.Mesh(opts.headGeo || new THREE.SphereGeometry(0.25, 8, 8), headMat);
        head.position.y = 1.65;
        group.add(head);
        const limbs = {};
        const armGeo = G.arm[kind] || G.arm.explorer;
        const sh = kind === 'fighter' ? 0.48 : kind === 'social' ? 0.27 : kind === 'trader' ? 0.34 : kind === 'builder' ? 0.42 : 0.36;
        const limbParent = opts.limbParent || body;   // player: limbs stay top-level
        const baseY = limbParent === body ? 0 : 0.9;
        ['L', 'R'].forEach((side, i) => {
            const sx = i === 0 ? -1 : 1;
            const ap = new THREE.Group(); ap.position.set(sx * sh, baseY + 0.3, 0); limbParent.add(ap);
            mk(armGeo, bodyMat, 0, -0.29, 0, ap);
            limbs['arm' + side] = ap;
            const lp = new THREE.Group(); lp.position.set(sx * 0.14, baseY - 0.35, 0); limbParent.add(lp);
            mk(G.leg, M.leg, 0, -0.275, 0, lp);
            limbs['leg' + side] = lp;
        });
        if (!opts.noVisor) mk(G.visor, M.visor, 0, 0.03, 0.22, head);
        if (kind === 'fighter') {
            mk(G.pad, M.dark, -0.42, 0.34, 0, body); mk(G.pad, M.dark, 0.42, 0.34, 0, body);
            mk(G.crest, M.dark, 0, 0.3, -0.02, head);
        } else if (kind === 'trader') {
            mk(G.brim, M.leather, 0, 0.17, 0, head); mk(G.crown, M.leather, 0, 0.3, 0, head);
            mk(G.pack, M.leather, 0, 0.05, -0.28, body);
        } else if (kind === 'social') {
            mk(G.bun, M.hair, 0, 0.12, -0.2, head);
        } else if (kind === 'explorer') {
            mk(G.hood, M.dark, 0, 0.26, -0.03, head);
            const r = mk(G.roll, M.leather, 0, 0.22, -0.24, body); r.rotation.z = Math.PI / 2;
        } else if (kind === 'builder') {
            mk(G.hardhat, M.hard, 0, 0.06, 0, head); mk(G.hardbrim, M.hard, 0, 0.06, 0.02, head);
            mk(G.belt, M.leather, 0, -0.28, 0, body);
        } else if (kind === 'hero') {
            const c = mk(G.cape, M.cape, 0, -0.08, -0.22, body); c.rotation.x = 0.12;
            mk(G.heroCrest, M.gold, 0, 0.32, 0, head);
        }
        return { body, head, limbs, kind, parts: opts.pool ? parts : null };
    },
    // Idle sway / walk swing for agents whose limbs ride on the torso.
    animate(a, time) {
        if (!a.limbs || !a.group) return;
        const p = a.group.position;
        const now = performance.now();
        if (a._kLast === undefined) { a._kLast = now; a._kx = p.x; a._kz = p.z; a._kSpd = 0; a._kPh = Math.random() * 6.28; }
        const dt = Math.max(1, now - a._kLast) / 1000;
        const d = Math.hypot(p.x - a._kx, p.z - a._kz);
        a._kSpd = a._kSpd * 0.85 + (d / dt) * 0.15;
        a._kLast = now; a._kx = p.x; a._kz = p.z;
        const L = a.limbs, t = now / 1000 + a._kPh;
        if (a._kSpd > 0.25) {
            const w = Math.sin(t * 9) * Math.min(0.7, 0.25 + a._kSpd * 0.15);
            L.armL.rotation.x = w; L.armR.rotation.x = -w;
            L.legL.rotation.x = -w; L.legR.rotation.x = w;
            L.armL.rotation.z = L.armR.rotation.z = 0;
        } else {
            const s = Math.sin(t * 1.6) * 0.06;
            L.armL.rotation.x *= 0.85; L.armR.rotation.x *= 0.85;
            L.legL.rotation.x *= 0.85; L.legR.rotation.x *= 0.85;
            L.armL.rotation.z = -0.08 - s; L.armR.rotation.z = 0.08 + s;   // breathe
        }
    }
};

// v1b: instanced drawing for CharacterKit parts (limbs, visor, accessories).
// One InstancedMesh per geometry+material for the whole crowd, so a world adds
// ~15 draw calls instead of ~8 per character. Tinted parts (arms) carry the
// agent's body colour and its live emissive (template glow, attack red) per instance.
const CharacterPool = {
    pools: {},
    _tintMat: null,
    tintMat() {
        if (this._tintMat) return this._tintMat;
        const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.7, transparent: true, opacity: 0.85 });
        m.onBeforeCompile = (sh) => {
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec3 instEmis;\nvarying vec3 vEmis;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = instEmis;');
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vEmis;')
                .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vEmis;');
        };
        return (this._tintMat = m);
    },
    _key(kp) { return kp.geo.uuid + (kp.tint ? ':tint' : ':' + kp.mat.uuid); },
    _make(geo, mat, tint, cap) {
        const g = tint ? geo.clone() : geo;   // tinted pool gets its own instEmis attribute
        const im = new THREE.InstancedMesh(g, tint ? this.tintMat() : mat, cap);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false; im.matrixAutoUpdate = false;
        im.raycast = function () {};
        if (tint) {
            im.setColorAt(0, new THREE.Color(1, 1, 1));
            im.instanceColor.setUsage(THREE.DynamicDrawUsage);
            const e = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
            e.setUsage(THREE.DynamicDrawUsage);
            g.setAttribute('instEmis', e);
            im._emis = e;
        }
        im.count = 0;
        return im;
    },
    _get(kp) {
        const key = this._key(kp);
        let p = this.pools[key];
        if (!p) p = this.pools[key] = { mesh: this._make(kp.geo, kp.mat, kp.tint, 64), cap: 64, n: 0, tint: kp.tint };
        if (p.n >= p.cap) {
            const cap = p.cap * 2, old = p.mesh, parent = old.parent;
            const nm = this._make(kp.geo, kp.mat, kp.tint, cap);
            nm.instanceMatrix.array.set(old.instanceMatrix.array);
            if (p.tint) { nm.instanceColor.array.set(old.instanceColor.array); nm._emis.array.set(old._emis.array); }
            if (parent) { parent.remove(old); parent.add(nm); }
            if (p.tint) old.geometry.dispose();
            p.mesh = nm; p.cap = cap;
        }
        return p;
    },
    _vis(o, root) {
        for (; o && o !== root; o = o.parent) if (!o.visible) return false;
        return true;
    },
    update(list) {
        const pools = this.pools;
        for (const k in pools) pools[k].n = 0;
        let scene = null;
        const c = this._c || (this._c = new THREE.Color());
        // Per-character frustum cull against the world camera (the only camera the
        // world's render passes use), so offscreen characters cost nothing, as with
        // v1's per-mesh culling.
        const cam = typeof WorldMode !== 'undefined' && WorldMode.camera;
        const fr = this._fr || (this._fr = new THREE.Frustum()), pm = this._pm || (this._pm = new THREE.Matrix4());
        const sp = this._sp || (this._sp = new THREE.Sphere(new THREE.Vector3(), 1.15));
        if (cam) { cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); }
        for (let i = 0; i < list.length; i++) {
            const a = list[i];
            if (!a.parts || !a.group || !a.group.parent || !a.group.visible) continue;
            if (!scene) scene = a.group.parent;
            a.group.updateMatrixWorld(true);
            if (cam) { sp.center.setFromMatrixPosition(a.group.matrixWorld); sp.center.y += 1.1; if (!fr.intersectsSphere(sp)) continue; }
            const bm = a.body && a.body.material;
            for (let j = 0; j < a.parts.length; j++) {
                const o = a.parts[j];
                if (!this._vis(o.parent, a.group)) continue;
                const p = this._get(o.userData.kp);
                p.mesh.setMatrixAt(p.n, o.matrixWorld);
                if (p.tint && bm) {
                    p.mesh.setColorAt(p.n, bm.color);
                    c.copy(bm.emissive).multiplyScalar(bm.emissiveIntensity);
                    p.mesh._emis.setXYZ(p.n, c.r, c.g, c.b);
                }
                p.n++;
            }
        }
        for (const k in pools) {
            const p = pools[k], m = p.mesh;
            m.count = p.n; m.visible = p.n > 0;
            if (scene && m.parent !== scene) scene.add(m);
            if (!scene && m.parent) m.parent.remove(m);
            if (p.n) {
                m.instanceMatrix.needsUpdate = true;
                if (p.tint) { m.instanceColor.needsUpdate = true; m._emis.needsUpdate = true; }
            }
        }
    }
};

const WorldAgents = {
    agentMeshes: {},
    portalMeshes: [],
    objectMeshes: [],
    floatingTexts: [],
    interactTarget: null,
    pokeTarget: null,
    _edgeLines: null,
    _lastEdgeUpdate: 0,

    syncAgents(scene, worldId) {
        const agents = GameState.getWorldAgents(worldId);
        const currentIds = new Set(agents.map(a => a.id));

        // Remove departed agents
        Object.keys(this.agentMeshes).forEach(id => {
            if (!currentIds.has(id)) {
                scene.remove(this.agentMeshes[id].group);
                delete this.agentMeshes[id];
                // Drop the stale attack-swarm timer too — otherwise if this
                // same agent id re-enters agentMeshes while the enemy hero is
                // already mid-fight, it inherits a leftover cooldown instead
                // of starting fresh (only the "swarm ended" branch of
                // updateAnimations() clears this, which never runs for an id
                // that's no longer in agentMeshes to iterate over).
                delete this.agentAttackTimers[id];
            }
        });

        // Add/update
        agents.forEach(agent => {
            if (!this.agentMeshes[agent.id]) {
                this.createAgentMesh(scene, agent, worldId);
            } else {
                this.agentMeshes[agent.id].targetPos.set(agent.position.x, 0, agent.position.z);
            }
        });
    },

    createAgentMesh(scene, agent, worldId) {
        const w = WORLDS[worldId];
        const group = new THREE.Group();

        // Body (v1: shared low-poly humanoid, see CharacterKit)
        const bodyMat = new THREE.MeshStandardMaterial({
            color: w.accent, emissive: w.accent, emissiveIntensity: 0.2,
            roughness: 0.3, metalness: 0.7, transparent: true, opacity: 0.85
        });
        const headMat = new THREE.MeshStandardMaterial({
            color: 0xffffff, emissive: w.accent, emissiveIntensity: 0.4,
            roughness: 0.2, metalness: 0.5
        });
        const kit = CharacterKit.build(group, bodyMat, headMat, CharacterKit.archetypeOf(agent), { pool: true, headGeo: this._headGeo || (this._headGeo = new THREE.SphereGeometry(0.25, 8, 8)) });
        const body = kit.body, head = kit.head;

        // Emoji sprite
        const emojiCanvas = document.createElement('canvas');
        emojiCanvas.width = 128; emojiCanvas.height = 128;
        const ectx = emojiCanvas.getContext('2d');
        ectx.font = '72px serif';
        ectx.textAlign = 'center';
        ectx.textBaseline = 'middle';
        ectx.fillText(agent.avatar || '🤖', 64, 64);
        const emoji = new THREE.Sprite(new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(emojiCanvas), transparent: true
        }));
        emoji.position.y = 2.5;
        emoji.scale.set(0.8, 0.8, 1);
        group.add(emoji);

        // Name label
        const nameCanvas = document.createElement('canvas');
        nameCanvas.width = 256; nameCanvas.height = 48;
        const nctx = nameCanvas.getContext('2d');
        nctx.font = 'bold 18px monospace';
        nctx.textAlign = 'center';
        nctx.fillStyle = '#ffffff';
        nctx.fillText(agent.name, 128, 30);
        const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(nameCanvas), transparent: true, opacity: 0.7
        }));
        nameSprite.position.y = 3.2;
        nameSprite.scale.set(2.2, 0.4, 1);
        group.add(nameSprite);

        // Ground ring
        const ringGeo = new THREE.RingGeometry(0.4, 0.55, 12);
        const ringMat = new THREE.MeshBasicMaterial({
            color: w.accent, side: THREE.DoubleSide, transparent: true, opacity: 0.3
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.01;
        group.add(ring);

        // Speech bubble (initially hidden)
        const bubbleCanvas = document.createElement('canvas');
        bubbleCanvas.width = 640; bubbleCanvas.height = 128;
        const bctx = bubbleCanvas.getContext('2d');
        const bubbleTex = new THREE.CanvasTexture(bubbleCanvas);
        const bubble = new THREE.Sprite(new THREE.SpriteMaterial({
            map: bubbleTex, transparent: true, opacity: 0
        }));
        bubble.position.y = 4.5;
        bubble.scale.set(7, 1.4, 1);
        group.add(bubble);

        group.position.set(agent.position.x, 0, agent.position.z);
        scene.add(group);
        this.agentMeshes[agent.id] = {
            group, body, head, ring, bubble, bubbleCanvas, bubbleTex, limbs: kit.limbs, kind: kit.kind, parts: kit.parts,
            targetPos: new THREE.Vector3(agent.position.x, 0, agent.position.z),
            homePos: new THREE.Vector3(agent.position.x, 0, agent.position.z),
            wanderTarget: null,
            behaviorTimer: Math.random() * 8,
            behaviorState: 'idle',
            stateTimer: 0,
            lookDir: 0,
            socialTarget: null,
            bubbleTimer: 0,
            pokeReaction: 0,
            // Brainstem template visual cache — set once on template change,
            // animated per-frame from these baselines (see applyTemplateStyle).
            template: null,
            templateStyle: null,
            worldAccent: w.accent,
        };
    },

    // Per-template visual signature. Tactical state from compiled lispy
    // programs (state/programs/_lispvm/_status.json) drives ring color,
    // emissive baseline, bob cadence, and a gentle facing bias. The
    // existing Animal-Crossing locomotion keeps running underneath — this
    // is a presentation layer, not a replacement.
    TEMPLATE_STYLES: {
        engaging:    { ring: 0xff3b3b, ringOpacity: 0.75, emissive: 0xff5050, glow: 0.55, bob: 4.0,  bias: 'threat' },
        fleeing:     { ring: 0xffffff, ringOpacity: 0.35, emissive: 0x6688aa, glow: 0.10, bob: 6.0,  bias: 'awayFromThreat' },
        retreating:  { ring: 0xff9933, ringOpacity: 0.45, emissive: 0xaa6633, glow: 0.20, bob: 3.5,  bias: 'awayFromThreat' },
        pushing:     { ring: null,     ringOpacity: 0.55, emissive: null,     glow: 0.45, bob: 2.5,  bias: null },           // ring=null → use worldAccent
        supporting:  { ring: 0x3fb950, ringOpacity: 0.65, emissive: 0x5fcf70, glow: 0.40, bob: 2.0,  bias: 'hurtAlly' },
        socializing: { ring: 0xff6ec7, ringOpacity: 0.55, emissive: 0xff6ec7, glow: 0.35, bob: 1.8,  bias: 'topBond' },
        roaming:     { ring: null,     ringOpacity: 0.30, emissive: null,     glow: 0.20, bob: 1.5,  bias: null },
    },

    applyTemplateStyle(a, template) {
        if (a.template === template) return;
        const style = this.TEMPLATE_STYLES[template] || this.TEMPLATE_STYLES.roaming;
        const ringHex = style.ring !== null ? style.ring : a.worldAccent;
        const emiHex  = style.emissive !== null ? style.emissive : a.worldAccent;
        if (a.ring && a.ring.material) {
            a.ring.material.color.setHex(typeof ringHex === 'number' ? ringHex : parseInt(String(ringHex).replace('#',''), 16));
            a.ring.material.opacity = style.ringOpacity;
        }
        if (a.body && a.body.material) {
            a.body.material.emissive.setHex(typeof emiHex === 'number' ? emiHex : parseInt(String(emiHex).replace('#',''), 16));
        }
        a.template = template;
        a.templateStyle = style;
    },

    // Look up a brainstem-named target (threat_top, top_bond_partner, hurt_ally)
    // and return its current world position, or null if not loaded in this
    // world's mesh set.
    _lookupTargetPos(targetId) {
        if (!targetId) return null;
        const m = this.agentMeshes[targetId];
        return m ? m.group.position : null;
    },

    loadObjects(scene, worldId) {
        this.objectMeshes.forEach(m => scene.remove(m));
        this.objectMeshes = [];
        this.portalMeshes.forEach(m => scene.remove(m));
        this.portalMeshes = [];

        const objects = GameState.getWorldObjects(worldId);
        this._madeShown = objects.filter(o => o.made).map(o => o.id).join();
        objects.forEach(obj => {
            if (obj.type === 'portal') this.createPortal(scene, obj);
            else if (obj.type === 'browser') this.createScreen(scene, obj, worldId);
            else if (obj.type === 'decoration') this.createDecoration(scene, obj);
        });
    },

    createPortal(scene, obj) {
        const group = new THREE.Group();
        const color = new THREE.Color(obj.color || '#00d4aa');

        const torusGeo = new THREE.TorusGeometry(1.2, 0.12, 8, 24);
        const torusMat = new THREE.MeshStandardMaterial({
            color, emissive: color, emissiveIntensity: 0.7,
            roughness: 0.2, metalness: 0.8
        });
        const torus = new THREE.Mesh(torusGeo, torusMat);
        torus.position.set(obj.position.x, (obj.position.y || 0) + 1.5, obj.position.z);
        group.add(torus);

        const innerGeo = new THREE.CircleGeometry(1, 16);
        const innerMat = new THREE.MeshBasicMaterial({
            color, transparent: true, opacity: 0.15, side: THREE.DoubleSide
        });
        const inner = new THREE.Mesh(innerGeo, innerMat);
        inner.position.copy(torus.position);
        group.add(inner);

        // Label
        const lCanvas = document.createElement('canvas');
        lCanvas.width = 256; lCanvas.height = 48;
        const lctx = lCanvas.getContext('2d');
        lctx.font = 'bold 16px monospace';
        lctx.textAlign = 'center';
        lctx.fillStyle = obj.color || '#00d4aa';
        lctx.fillText('⟐ ' + obj.name, 128, 30);
        const label = new THREE.Sprite(new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(lCanvas), transparent: true
        }));
        label.position.set(obj.position.x, (obj.position.y || 0) + 3.5, obj.position.z);
        label.scale.set(2.5, 0.5, 1);
        group.add(label);

        group.userData = { type: 'portal', destination: obj.destination, name: obj.name, position: obj.position };
        scene.add(group);
        this.portalMeshes.push(group);
    },

    createScreen(scene, obj, worldId) {
        const w = WORLDS[worldId];
        const width = obj.size?.width || 6;
        const height = obj.size?.height || 4;
        const geo = new THREE.PlaneGeometry(width, height);

        // Create canvas texture for live chat feed
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 340;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0a0f18';
        ctx.fillRect(0, 0, 512, 340);
        ctx.fillStyle = '#00d4ff';
        ctx.font = 'bold 16px Consolas, monospace';
        ctx.fillText('💬 World Chat — Loading...', 16, 28);

        const tex = new THREE.CanvasTexture(canvas);
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(obj.position.x, obj.position.y || 3, obj.position.z);

        const edgeGeo = new THREE.EdgesGeometry(geo);
        const edgeMat = new THREE.LineBasicMaterial({ color: w.accent, transparent: true, opacity: 0.4 });
        mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));

        // Store for live updates
        mesh.userData.chatCanvas = canvas;
        mesh.userData.chatCtx = ctx;
        mesh.userData.chatTex = tex;
        mesh.userData.chatWorldId = worldId;
        mesh.userData.isScreen = true;

        scene.add(mesh);
        this.objectMeshes.push(mesh);
    },

    updateScreens() {
        // Render live chat onto in-world screen objects
        const msgs = GameState.data.chat || [];
        this.objectMeshes.forEach(mesh => {
            if (!mesh.userData.isScreen) return;
            const ctx = mesh.userData.chatCtx;
            const tex = mesh.userData.chatTex;
            const worldId = mesh.userData.chatWorldId;
            if (!ctx || !tex) return;

            const worldMsgs = msgs.filter(m => m.world === worldId).slice(-8);

            ctx.fillStyle = '#0a0f18';
            ctx.fillRect(0, 0, 512, 340);

            // Header
            const wName = WORLDS[worldId]?.name || worldId;
            ctx.fillStyle = '#00d4ff';
            ctx.font = 'bold 14px Consolas, monospace';
            ctx.fillText(`💬 ${wName} Chat`, 16, 24);
            ctx.fillStyle = 'rgba(255,255,255,0.1)';
            ctx.fillRect(12, 32, 488, 1);

            // Messages
            ctx.font = '12px Consolas, monospace';
            worldMsgs.forEach((m, i) => {
                const y = 52 + i * 36;
                const author = m.author?.name || '?';
                const avatar = m.author?.avatar || '🤖';
                const text = (m.content || '').substring(0, 50);

                ctx.fillStyle = '#00d4ff';
                ctx.fillText(`${avatar} ${author}`, 16, y);
                ctx.fillStyle = 'rgba(255,255,255,0.6)';
                ctx.fillText(text, 16, y + 14);
            });

            if (worldMsgs.length === 0) {
                ctx.fillStyle = 'rgba(255,255,255,0.3)';
                ctx.fillText('No messages yet...', 16, 52);
            }

            tex.needsUpdate = true;
        });
    },

    // What people here made or found: [shape, sizes, x, y, z, colour] for each part. Rough, but a bench is a bench.
    MADE: {
        box:    [['b', [1.2, 0.8, 0.9], 0, 0.4, 0, 0x9a6b3f], ['b', [1.3, 0.12, 1], 0, 0.86, 0, 0x7a5230]],
        book:   [['b', [0.9, 0.14, 0.65], 0, 0.75, 0, 0xb04a3a], ['b', [0.8, 0.7, 0.55], 0, 0.35, 0, 0x6b5a48]],
        sign:   [['b', [0.12, 1.8, 0.12], 0, 0.9, 0, 0x7a5230], ['b', [1.6, 0.8, 0.1], 0, 1.7, 0.05, 0xd8c08a]],
        plant:  [['c', [0.4, 0.3, 0.5], 0, 0.25, 0, 0xa8573a], ['s', [0.5], 0, 0.9, 0, 0x4f9a4a], ['s', [0.32], 0.3, 1.2, 0.1, 0x67b35c]],
        lamp:   [['c', [0.08, 0.12, 1.5], 0, 0.75, 0, 0x55504a], ['s', [0.3], 0, 1.65, 0, 0xffd27a, 1]],
        cloth:  [['b', [1.4, 0.18, 1], 0, 0.1, 0, 0x8a6fb0], ['b', [1.1, 0.16, 0.8], 0.05, 0.26, 0, 0xa58acb]],
        tool:   [['c', [0.06, 0.06, 2], 0, 1, 0, 0x8a6238, 0, 0.25], ['b', [0.7, 0.14, 0.2], -0.26, 1.95, 0, 0x8d9499]],
        pot:    [['c', [0.55, 0.4, 0.7], 0, 0.35, 0, 0x6d7278], ['c', [0.6, 0.6, 0.08], 0, 0.74, 0, 0x8d9499]],
        bench:  [['b', [2, 0.14, 0.6], 0, 0.6, 0, 0x9a6b3f], ['b', [0.14, 0.6, 0.5], -0.8, 0.3, 0, 0x7a5230], ['b', [0.14, 0.6, 0.5], 0.8, 0.3, 0, 0x7a5230]],
        statue: [['b', [0.9, 0.5, 0.9], 0, 0.25, 0, 0x8d9499], ['c', [0.25, 0.4, 1.1], 0, 1.05, 0, 0xc9cdd1], ['s', [0.28], 0, 1.8, 0, 0xc9cdd1]],
        wheel:  [['t', [0.7, 0.1], 0, 0.8, 0, 0x7a5230], ['b', [1.3, 0.08, 0.08], 0, 0.8, 0, 0x9a6b3f], ['b', [0.08, 1.3, 0.08], 0, 0.8, 0, 0x9a6b3f]],
        door:   [['b', [1.2, 2.2, 0.12], 0, 1.1, 0, 0x9a6b3f], ['s', [0.07], 0.42, 1.1, 0.12, 0xd8c08a]]
    },

    createMade(scene, obj) {
        const group = new THREE.Group();
        (this.MADE[obj.model] || this.MADE.box).forEach(([shape, size, x, y, z, colour, glows, leans]) => {
            const geo = shape === 'b' ? new THREE.BoxGeometry(...size) : shape === 'c' ? new THREE.CylinderGeometry(size[0], size[1], size[2], 12)
                : shape === 's' ? new THREE.SphereGeometry(size[0], 12, 10) : new THREE.TorusGeometry(size[0], size[1], 8, 20);
            const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
                color: colour, emissive: colour, emissiveIntensity: glows ? 1 : 0.18, roughness: 0.8, metalness: 0.05
            }));
            mesh.position.set(x, y, z);
            if (leans) mesh.rotation.z = leans;
            group.add(mesh);
        });
        const ground = typeof WorldTerrain !== 'undefined' && WorldTerrain.getHeight ? WorldTerrain.getHeight(obj.position.x, obj.position.z) : 0;
        group.position.set(obj.position.x, ground || 0, obj.position.z);
        group.userData.made = obj;
        scene.add(group);
        this.objectMeshes.push(group);
    },

    createDecoration(scene, obj) {
        if (obj.made) { this.createMade(scene, obj); return; }
        const color = new THREE.Color(obj.color || '#ffffff');
        let geo;
        switch(obj.model) {
            case 'fire': geo = new THREE.ConeGeometry(1.2, 2.5, 6); break;
            case 'crystal': geo = new THREE.OctahedronGeometry(1); break;
            default: geo = new THREE.BoxGeometry(1, 1, 1);
        }
        const mat = new THREE.MeshStandardMaterial({
            color, emissive: color, emissiveIntensity: 0.3,
            roughness: 0.3, metalness: 0.6, transparent: true, opacity: 0.7
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(obj.position.x, obj.position.y || 1, obj.position.z);
        scene.add(mesh);
        this.objectMeshes.push(mesh);
    },

    // ── Speech Bubbles ──
    showSpeechBubble(agentId, text) {
        const a = this.agentMeshes[agentId];
        if (!a || !a.bubbleCanvas) return;
        const ctx = a.bubbleCanvas.getContext('2d');
        ctx.clearRect(0, 0, 640, 128);
        // Background pill — solid and readable
        ctx.fillStyle = 'rgba(15, 20, 28, 0.92)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(6, 6, 628, 116, 20);
        else ctx.fillRect(6, 6, 628, 116);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 212, 255, 0.4)';
        ctx.lineWidth = 3;
        ctx.stroke();
        // Text — large and white
        ctx.font = 'bold 28px monospace';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const truncated = text.length > 35 ? text.substring(0, 32) + '...' : text;
        ctx.fillText(truncated, 320, 64);
        a.bubbleTex.needsUpdate = true;
        a.bubble.material.opacity = 0.9;
        a.bubbleTimer = 5; // show for 5 seconds
    },

    updateSpeechBubbles(dt) {
        Object.values(this.agentMeshes).forEach(a => {
            if (a.bubbleTimer > 0) {
                a.bubbleTimer -= dt;
                if (a.bubbleTimer <= 1) {
                    a.bubble.material.opacity = Math.max(0, a.bubbleTimer);
                }
                if (a.bubbleTimer <= 0) {
                    a.bubble.material.opacity = 0;
                }
            }
        });
        // Echo-driven ambient chatter
        this._echoChatter(dt);
    },

    // Echo-driven ambient chatter — agents comment on the world state
    _echoChatterTimer: 0,
    _echoChatter(dt) {
        this._echoChatterTimer -= dt;
        if (this._echoChatterTimer > 0) return;
        this._echoChatterTimer = 12 + Math.random() * 20; // Every 12-32 seconds

        if (typeof EchoEngine === 'undefined') return;
        var ef = EchoEngine.getCurrentFrame();
        if (!ef || !ef.echoes || !ef.echoes.L3) return;
        var L3 = ef.echoes.L3;
        var mood = ef.echoes.L2 ? ef.echoes.L2.dominantMood : 'neutral';

        // Pick a random visible agent
        var ids = Object.keys(this.agentMeshes);
        if (ids.length === 0) return;
        var id = ids[Math.floor(Math.random() * ids.length)];
        var a = this.agentMeshes[id];
        if (a.bubbleTimer > 0) return; // Don't interrupt existing speech

        // Generate contextual line based on echo state
        var lines;
        if (L3.tension > 0.6) {
            lines = ['Something feels off...', 'Stay alert.', 'The air is heavy.', 'I sense danger.', 'Be careful out there.', 'Tension is rising...'];
        } else if (L3.tension > 0.3) {
            lines = ['Hmm, interesting times.', 'Things are shifting.', 'Keep your eyes open.', 'The world is restless.'];
        } else if (L3.socialEnergy > 0.6) {
            lines = ['Great conversations today!', 'Love the energy here.', 'So many friends around!', 'This place is buzzing!'];
        } else if (L3.vitality > 0.6) {
            lines = ['What a beautiful world.', 'Life is good here.', 'The world feels alive.', 'Everything is thriving!'];
        } else if (mood === 'desperate') {
            lines = ['We need help...', 'Things look grim.', 'Is anyone there?', 'Dark times...'];
        } else if (mood === 'thriving') {
            lines = ['Best day ever!', 'Everything is perfect!', 'I could stay here forever.'];
        } else {
            lines = ['...', 'Nice weather.', 'Hmm.', 'Just vibing.', 'Another day.'];
        }

        var line = lines[Math.floor(Math.random() * lines.length)];
        this.showSpeechBubble(id, line);
    },

    // Scan chat for new messages and show bubbles
    _lastBubbleCheck: 0,
    checkNewChats() {
        const msgs = GameState.data.chat || [];
        if (msgs.length === this._lastBubbleCheck) return;
        const newMsgs = msgs.slice(this._lastBubbleCheck);
        this._lastBubbleCheck = msgs.length;
        newMsgs.forEach(m => {
            const aid = m.author && m.author.id ? m.author.id : null;
            if (aid && this.agentMeshes[aid] && m.content) {
                this.showSpeechBubble(aid, m.content);
            }
        });
    },

    // ── Poke Reaction (jump + spin) ──
    triggerPokeReaction(agentId) {
        const a = this.agentMeshes[agentId];
        if (a) a.pokeReaction = 1.0; // 1 second reaction
    },

    updatePokeReactions(time, dt) {
        Object.values(this.agentMeshes).forEach(a => {
            if (a.pokeReaction > 0) {
                a.pokeReaction -= dt;
                const t = 1 - a.pokeReaction;
                // Jump arc
                const jumpH = Math.sin(t * Math.PI) * 0.8;
                a.body.position.y = 0.9 + jumpH;
                a.head.position.y = 1.65 + jumpH;
                // Spin
                a.group.rotation.y += 0.15;
                // Scale bounce
                const s = 1 + Math.sin(t * Math.PI * 3) * 0.1;
                a.body.scale.set(s, s, s);
                if (a.pokeReaction <= 0) {
                    a.body.scale.set(1, 1, 1);
                    a.pokeReaction = 0;
                }
            }
        });
    },

    // ── Agent Relationship Edges (Rappterbook constellation pattern) ──
    updateEdges(scene, time) {
        // Only update every 5 seconds
        if (time - this._lastEdgeUpdate < 5) return;
        this._lastEdgeUpdate = time;

        // Remove old edges
        if (this._edgeLines) {
            this._edgeLines.forEach(function(l) { scene.remove(l); l.geometry.dispose(); l.material.dispose(); });
            this._edgeLines = null;
        }

        const agents = GameState.data.agents || [];
        if (agents.length < 2) return;

        // Build position lookup for agents in this world
        var posMap = {};
        var worldId = GameState.currentWorld;
        agents.forEach(function(a) {
            if (a.world === worldId && a.position) {
                posMap[a.id] = a.position;
            }
        });

        var ids = Object.keys(posMap);
        if (ids.length < 2) return;

        // Build edges from recent actions (chat proximity, same-action, combat)
        var chatEdges = [];
        var actionEdges = [];
        var combatEdges = [];

        // Chat edges: agents who chatted recently in same world
        var msgs = GameState.data.chat || [];
        var worldMsgs = msgs.filter(function(m) { return m.world === worldId; });
        var recentAuthors = [];
        worldMsgs.slice(-30).forEach(function(m) {
            var aid = m.author && m.author.id ? m.author.id : null;
            if (aid && posMap[aid]) recentAuthors.push(aid);
        });
        // Create edges between consecutive chatters
        for (var i = 1; i < recentAuthors.length && chatEdges.length < 80; i++) {
            if (recentAuthors[i] !== recentAuthors[i-1]) {
                chatEdges.push([recentAuthors[i-1], recentAuthors[i]]);
            }
        }

        // Proximity edges: agents close to each other
        for (var i = 0; i < ids.length && actionEdges.length < 100; i++) {
            for (var j = i + 1; j < ids.length; j++) {
                var a = posMap[ids[i]], b = posMap[ids[j]];
                var dx = a.x - b.x, dz = a.z - b.z;
                var dist = Math.sqrt(dx * dx + dz * dz);
                if (dist < 8) actionEdges.push([ids[i], ids[j]]);
            }
        }

        // Combat edges from game state
        var gs = GameState.data.gameState || {};
        var combatEvents = gs.combatEvents || [];
        combatEvents.forEach(function(ce) {
            var defenders = ce.defenders || [];
            defenders.slice(0, 20).forEach(function(did) {
                if (posMap[did] && ce.attackerId) {
                    combatEdges.push([did, ce.attackerId || 'enemy']);
                }
            });
        });

        this._edgeLines = [];

        // Render chat edges (green — social)
        if (chatEdges.length > 0) {
            var pos = [];
            chatEdges.forEach(function(e) {
                var a = posMap[e[0]], b = posMap[e[1]];
                if (a && b) {
                    pos.push(a.x, 1.5, a.z, b.x, 1.5, b.z);
                }
            });
            if (pos.length > 0) {
                var geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                var mat = new THREE.LineBasicMaterial({ color: 0x3fb950, transparent: true, opacity: 0.15 });
                var lines = new THREE.LineSegments(geo, mat);
                scene.add(lines);
                this._edgeLines.push(lines);
            }
        }

        // Render proximity edges (blue — co-located)
        if (actionEdges.length > 0) {
            var pos = [];
            actionEdges.forEach(function(e) {
                var a = posMap[e[0]], b = posMap[e[1]];
                if (a && b) {
                    pos.push(a.x, 1.2, a.z, b.x, 1.2, b.z);
                }
            });
            if (pos.length > 0) {
                var geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                var mat = new THREE.LineBasicMaterial({ color: 0x58a6ff, transparent: true, opacity: 0.08 });
                var lines = new THREE.LineSegments(geo, mat);
                scene.add(lines);
                this._edgeLines.push(lines);
            }
        }

        // Render combat edges (red)
        if (combatEdges.length > 0) {
            var pos = [];
            combatEdges.forEach(function(e) {
                var a = posMap[e[0]], b = posMap[e[1]];
                if (a && b) {
                    pos.push(a.x, 1.8, a.z, b.x, 1.8, b.z);
                }
            });
            if (pos.length > 0) {
                var geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                var mat = new THREE.LineBasicMaterial({ color: 0xf85149, transparent: true, opacity: 0.25 });
                var lines = new THREE.LineSegments(geo, mat);
                scene.add(lines);
                this._edgeLines.push(lines);
            }
        }
    },

    // Defensive swarm state
    swarmActive: false,
    swarmTarget: null,
    agentAttackTimers: {},

    updateAnimations(time) {
        const heroActive = typeof EnemyHero !== 'undefined' && EnemyHero.state
            && EnemyHero.state.alive && EnemyHero.state.aiState === 'fighting'
            && EnemyHero.state.target === 'player';
        const heroPos = heroActive && EnemyHero.mesh ? EnemyHero.mesh.position : null;

        // Agent idle bob + defensive swarm
        const brainstem = (typeof GameState !== 'undefined' && GameState.data && GameState.data.brainstem) || {};
        Object.entries(this.agentMeshes).forEach(([id, a]) => {
            // ── BRAINSTEM TEMPLATE — apply visual signature for tactical state ──
            // Sourced from state/programs/_lispvm/_status.json (compiled lispy
            // programs). Style is set ONCE on template change; per-frame we
            // only nudge bob speed / facing / glow to keep this cheap.
            const bs = brainstem[id];
            const tmpl = (bs && bs.template) || 'roaming';
            this.applyTemplateStyle(a, tmpl);
            const tStyle = a.templateStyle || this.TEMPLATE_STYLES.roaming;

            if (heroActive && heroPos) {
                // DEFENSIVE SWARM — rush toward enemy hero
                const agentPos = a.group.position;
                const dx = heroPos.x - agentPos.x;
                const dz = heroPos.z - agentPos.z;
                const dist = Math.sqrt(dx * dx + dz * dz);

                // Move toward hero FAST — defensive swarm rushes to protect player
                const speed = 0.15;
                const attackRange = 6;
                if (dist > attackRange) {
                    a.group.position.x += dx / dist * speed;
                    a.group.position.z += dz / dist * speed;
                } else {
                    // In range — attack! Deal damage every 0.8 seconds (fast swarm)
                    if (!this.agentAttackTimers[id]) this.agentAttackTimers[id] = 0;
                    this.agentAttackTimers[id] += 0.016;
                    if (this.agentAttackTimers[id] >= 0.8) {
                        this.agentAttackTimers[id] = 0;
                        const dmg = 5 + Math.random() * 6; // 5-11 damage per agent
                        EnemyHero.damage(dmg);
                    }
                    // Jitter around attack position
                    a.group.position.x += (Math.random() - 0.5) * 0.05;
                    a.group.position.z += (Math.random() - 0.5) * 0.05;
                }

                // Combat bob — faster, more aggressive
                const bob = Math.sin(time * 6 + agentPos.x * 3) * 0.12;
                a.body.position.y = 0.9 + bob;
                a.head.position.y = 1.65 + bob;

                // Tint red-ish to show aggression
                if (a.body.material && !a.body.material._originalEmissive) {
                    a.body.material._originalEmissive = a.body.material.emissive.getHex();
                    a.body.material.emissive.setHex(0xff4444);
                    a.body.material.emissiveIntensity = 0.6;
                }
            } else {
                // ── ANIMAL CROSSING-STYLE AUTONOMOUS BEHAVIOR ──
                // Echo-reactive: tension makes agents huddle (smaller wander), vitality makes them lively
                var echoT = 0, echoV = 0.5, echoS = 0;
                if (typeof EchoEngine !== 'undefined') {
                    var ef = EchoEngine.getCurrentFrame();
                    if (ef && ef.echoes && ef.echoes.L3) {
                        echoT = ef.echoes.L3.tension;
                        echoV = ef.echoes.L3.vitality;
                        echoS = ef.echoes.L3.socialEnergy;
                    }
                }
                // Emissive glow blends template baseline + echo modulation.
                // Template style is the floor (so a fleeing agent stays dim
                // even with high vitality); echo adds reactive shimmer.
                if (a.body.material) {
                    var targetGlow = tStyle.glow + echoV * 0.10 + echoS * 0.08;
                    a.body.material.emissiveIntensity = a.body.material.emissiveIntensity * 0.92 + targetGlow * 0.08;
                }

                const dt = 0.016; // ~60fps
                a.behaviorTimer -= dt;
                a.stateTimer -= dt;

                // When behavior timer expires, pick a new behavior
                if (a.behaviorTimer <= 0) {
                    const roll = Math.random();
                    const agentPos = a.group.position;

                    // Echo: tension shrinks wander radius (huddle), vitality expands it
                    var echoWanderMod = 1 + echoV * 0.5 - echoT * 0.4;
                    // Echo: social energy biases toward socializing
                    var socialBias = 0.35 + echoS * 0.15;

                    if (roll < (0.35 - echoS * 0.1)) {
                        // WANDER — echo modulates radius
                        const wanderRadius = (4 + Math.random() * 6) * echoWanderMod;
                        const angle = Math.random() * Math.PI * 2;
                        a.wanderTarget = new THREE.Vector3(
                            a.homePos.x + Math.cos(angle) * wanderRadius,
                            0,
                            a.homePos.z + Math.sin(angle) * wanderRadius
                        );
                        a.behaviorState = 'walking';
                        a.stateTimer = 3 + Math.random() * 5;
                        a.behaviorTimer = a.stateTimer + 1;
                    } else if (roll < socialBias) {
                        // SOCIALIZE — walk toward a nearby agent (echo: more social when energy high)
                        const others = Object.entries(this.agentMeshes);
                        const nearby = others.filter(([oid, o]) => {
                            if (oid === id) return false;
                            const d = agentPos.distanceTo(o.group.position);
                            return d < 15 && d > 1;
                        });
                        if (nearby.length > 0) {
                            const [tid, target] = nearby[Math.floor(Math.random() * nearby.length)];
                            a.socialTarget = target;
                            a.behaviorState = 'socializing';
                            a.stateTimer = 3 + Math.random() * 4;
                            a.behaviorTimer = a.stateTimer + 2;
                        } else {
                            a.behaviorState = 'looking';
                            a.stateTimer = 2 + Math.random() * 3;
                            a.behaviorTimer = a.stateTimer + 1;
                        }
                    } else if (roll < 0.75) {
                        // LOOK AROUND — stand still and rotate
                        a.behaviorState = 'looking';
                        a.lookDir = (Math.random() - 0.5) * 0.03;
                        a.stateTimer = 2 + Math.random() * 4;
                        a.behaviorTimer = a.stateTimer + 1;
                    } else if (roll < 0.88) {
                        // EMOTE — quick animation burst
                        a.behaviorState = 'emoting';
                        a.stateTimer = 1.5 + Math.random() * 2;
                        a.behaviorTimer = a.stateTimer + 2;
                    } else {
                        // IDLE — just stand and breathe
                        a.behaviorState = 'idle';
                        a.stateTimer = 3 + Math.random() * 5;
                        a.behaviorTimer = a.stateTimer;
                    }
                }

                // Execute current behavior
                const pos = a.group.position;
                if (a.behaviorState === 'walking' && a.wanderTarget) {
                    const dx = a.wanderTarget.x - pos.x;
                    const dz = a.wanderTarget.z - pos.z;
                    const dist = Math.sqrt(dx * dx + dz * dz);
                    if (dist > 0.3 && a.stateTimer > 0) {
                        const speed = 0.025 + Math.random() * 0.005;
                        pos.x += (dx / dist) * speed;
                        pos.z += (dz / dist) * speed;
                        // Walking bob — bouncy stride
                        const stride = Math.sin(time * 8 + pos.x * 2) * 0.06;
                        a.body.position.y = 0.9 + Math.abs(stride);
                        a.head.position.y = 1.65 + Math.abs(stride);
                        // Rotate to face movement direction
                        a.group.rotation.y = Math.atan2(dx, dz);
                    } else {
                        a.behaviorState = 'idle';
                        a.stateTimer = 1;
                    }
                } else if (a.behaviorState === 'socializing' && a.socialTarget) {
                    const target = a.socialTarget.group.position;
                    const dx = target.x - pos.x;
                    const dz = target.z - pos.z;
                    const dist = Math.sqrt(dx * dx + dz * dz);
                    if (dist > 2 && a.stateTimer > 1) {
                        // Walk toward friend
                        const speed = 0.03;
                        pos.x += (dx / dist) * speed;
                        pos.z += (dz / dist) * speed;
                        a.group.rotation.y = Math.atan2(dx, dz);
                        const stride = Math.sin(time * 8) * 0.05;
                        a.body.position.y = 0.9 + Math.abs(stride);
                        a.head.position.y = 1.65 + Math.abs(stride);
                    } else {
                        // Face friend and do a little nod
                        a.group.rotation.y = Math.atan2(dx, dz);
                        const nod = Math.sin(time * 3) * 0.04;
                        a.body.position.y = 0.9 + nod;
                        a.head.position.y = 1.65 + nod * 1.5;
                    }
                } else if (a.behaviorState === 'looking') {
                    // Slowly rotate in place
                    a.group.rotation.y += a.lookDir;
                    const bob = Math.sin(time * 1.5 + pos.x) * 0.04;
                    a.body.position.y = 0.9 + bob;
                    a.head.position.y = 1.65 + bob;
                } else if (a.behaviorState === 'emoting') {
                    // Excited bounce + spin
                    const bounce = Math.abs(Math.sin(time * 10)) * 0.15;
                    a.body.position.y = 0.9 + bounce;
                    a.head.position.y = 1.65 + bounce;
                    a.group.rotation.y += 0.05;
                } else {
                    // Idle — gentle breathing bob
                    const bob = Math.sin(time * 2 + pos.x) * 0.05;
                    a.body.position.y = 0.9 + bob;
                    a.head.position.y = 1.65 + bob;
                }

                // ── TEMPLATE OVERLAY ─────────────────────────────────
                // Add tactical-state pose on top of locomotion. Bob speed
                // comes from the template (engaging=fast/aggressive,
                // socializing=slow/calm). Facing bias gently rotates
                // toward a tactical target (threat/ally/bond) at low
                // weight so it doesn't fight the locomotion's own facing.
                if (tStyle.bob && tStyle.bob > 1.5) {
                    const tBob = Math.sin(time * tStyle.bob + (a.group.userData.phase || pos.x)) * 0.04;
                    a.body.position.y += tBob;
                    a.head.position.y += tBob * 0.5;
                }
                if (tStyle.bias && bs && a.behaviorState !== 'walking') {
                    let target = null;
                    let invert = false;
                    if (tStyle.bias === 'threat')          target = this._lookupTargetPos(bs.threat_top);
                    else if (tStyle.bias === 'awayFromThreat') { target = this._lookupTargetPos(bs.threat_top); invert = true; }
                    else if (tStyle.bias === 'hurtAlly')   target = this._lookupTargetPos(bs.hurt_ally);
                    else if (tStyle.bias === 'topBond')    target = this._lookupTargetPos(bs.top_bond_partner);
                    if (target) {
                        let bx = target.x - pos.x, bz = target.z - pos.z;
                        if (invert) { bx = -bx; bz = -bz; }
                        const desired = Math.atan2(bx, bz);
                        // Blend toward desired heading at 8% per frame
                        let cur = a.group.rotation.y;
                        let diff = desired - cur;
                        while (diff > Math.PI) diff -= Math.PI * 2;
                        while (diff < -Math.PI) diff += Math.PI * 2;
                        a.group.rotation.y = cur + diff * 0.08;
                    }
                }
                // Engaging agents lean forward slightly (forward tilt on body)
                if (tmpl === 'engaging' || tmpl === 'pushing') {
                    a.body.rotation.x = (a.body.rotation.x || 0) * 0.9 + 0.12 * 0.1;
                } else if (tmpl === 'fleeing' || tmpl === 'retreating') {
                    a.body.rotation.x = (a.body.rotation.x || 0) * 0.9 + (-0.10) * 0.1;
                } else {
                    a.body.rotation.x = (a.body.rotation.x || 0) * 0.92;
                }

                // When server updates targetPos (new state poll), walk there instead
                const serverDist = pos.distanceTo(a.targetPos);
                if (serverDist > 1.5) {
                    // Server says agent moved — override local behavior
                    a.wanderTarget = a.targetPos.clone();
                    a.behaviorState = 'walking';
                    a.stateTimer = 8;
                    a.behaviorTimer = 10;
                }

                // Restore original color if swarm ended
                if (a.body.material && a.body.material._originalEmissive !== undefined) {
                    a.body.material.emissive.setHex(a.body.material._originalEmissive);
                    a.body.material.emissiveIntensity = 0.2;
                    delete a.body.material._originalEmissive;
                }
                delete this.agentAttackTimers[id];
            }
        });

        // v1: limb idle/walk motion for the humanoid characters
        Object.values(this.agentMeshes).forEach(a => CharacterKit.animate(a, time));
        CharacterPool.update(Object.values(this.agentMeshes));   // v1b: instanced parts

        // Portal spin
        this.portalMeshes.forEach(g => {
            g.children.forEach(c => {
                if (c.isMesh && c.geometry.type === 'TorusGeometry') {
                    c.rotation.z = time * 0.5;
                    c.rotation.y = Math.sin(time * 0.3) * 0.2;
                }
            });
        });

        // Floating text animations (tips, trades, enrollments)
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
            const ft = this.floatingTexts[i];
            ft.age += 0.016;
            ft.mesh.position.y += 0.02;
            ft.mesh.material.opacity = Math.max(0, 1 - ft.age / ft.duration);
            if (ft.age >= ft.duration) {
                if (ft.mesh.parent) ft.mesh.parent.remove(ft.mesh);
                this.floatingTexts.splice(i, 1);
            }
        }
    },

    spawnFloatingText(scene, position, text, color) {
        const canvas = document.createElement('canvas');
        canvas.width = 256; canvas.height = 64;
        const ctx = canvas.getContext('2d');
        ctx.font = 'bold 28px Consolas, monospace';
        ctx.fillStyle = color || '#ffcc00';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        ctx.textAlign = 'center';
        ctx.strokeText(text, 128, 40);
        ctx.fillText(text, 128, 40);
        const tex = new THREE.CanvasTexture(canvas);
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(position.x, 2.5, position.z);
        sprite.scale.set(3, 0.75, 1);
        scene.add(sprite);
        this.floatingTexts.push({ mesh: sprite, age: 0, duration: 2.5 });
    },

    showActionEffect(scene, agentId, actionType, data) {
        const a = this.agentMeshes[agentId];
        if (!a) return;
        const pos = a.group.position;

        if (actionType === 'tip' && data) {
            this.spawnFloatingText(scene, pos, `+${data.amount || '?'} RAPP 🪙`, '#ffcc00');
        } else if (actionType === 'trade_offer') {
            this.spawnFloatingText(scene, pos, '🤝 Trade!', '#00ffaa');
        } else if (actionType === 'enroll' && data) {
            this.spawnFloatingText(scene, pos, `📚 ${data.courseName || 'Enrolled!'}`, '#00d4ff');
        } else if (actionType === 'challenge') {
            this.spawnFloatingText(scene, pos, '⚔️ FIGHT!', '#ff4545');
        } else if (actionType === 'defend' && data) {
            this.spawnFloatingText(scene, pos, `🛡️ -${data.damage || '?'} HP`, '#ff8c00');
        }
    },

    checkInteractions(playerPos) {
        let nearest = null;
        let nearestDist = 4;

        this.portalMeshes.forEach(p => {
            const pos = p.userData.position;
            if (!pos) return;
            const dist = Math.sqrt((playerPos.x - pos.x) ** 2 + (playerPos.z - pos.z) ** 2);
            if (dist < nearestDist) {
                nearest = p.userData;
                nearestDist = dist;
            }
        });

        // Check nearby agents for poke
        let nearestAgent = null;
        let nearestAgentDist = 5;
        Object.entries(this.agentMeshes).forEach(([id, mesh]) => {
            const pos = mesh.group.position;
            const dist = Math.sqrt((playerPos.x - pos.x) ** 2 + (playerPos.z - pos.z) ** 2);
            if (dist < nearestAgentDist) {
                nearestAgent = { id, name: id, position: pos };
                nearestAgentDist = dist;
                // Resolve display name from state
                const agentData = GameState.data.agents.find(a => a.id === id);
                if (agentData) nearestAgent.name = agentData.name || id;
            }
        });

        const prompt = document.getElementById('interaction-prompt');
        if (!prompt) {
            this.interactTarget = null;
            this.pokeTarget = null;
        } else if (nearest) {
            prompt.textContent = `Press E → ${nearest.name}`;
            prompt.classList.add('visible');
            this.interactTarget = nearest;
            this.pokeTarget = null;
        } else if (nearestAgent) {
            prompt.textContent = `Press F → Poke ${nearestAgent.name}`;
            prompt.classList.add('visible');
            this.interactTarget = null;
            this.pokeTarget = nearestAgent;
        } else {
            prompt.classList.remove('visible');
            this.interactTarget = null;
            this.pokeTarget = null;
        }
    },

    interact() {
        if (!this.interactTarget) return false;
        if (this.interactTarget.type === 'portal' && this.interactTarget.destination) {
            return this.interactTarget.destination;
        }
        return false;
    },

    poke(worldId) {
        if (!this.pokeTarget) {
            if (typeof DebugOverlay !== 'undefined') DebugOverlay.logEvent('poke() called but pokeTarget=null');
            return;
        }
        const target = this.pokeTarget;
        this.pokeTarget = null;
        if (typeof DebugOverlay !== 'undefined') DebugOverlay.logEvent(`POKE → ${target.id} (${target.name})`);

        // Visual feedback — flash the agent's ground ring
        const mesh = this.agentMeshes[target.id];
        if (mesh && mesh.group) {
            const ring = mesh.group.children.find(c => c.geometry && c.geometry.type === 'RingGeometry');
            if (ring) {
                const origColor = ring.material.color.getHex();
                ring.material.color.setHex(0xffff00);
                ring.material.opacity = 0.8;
                setTimeout(() => {
                    ring.material.color.setHex(origColor);
                    ring.material.opacity = 0.3;
                }, 1500);
            } else {
                if (typeof DebugOverlay !== 'undefined') DebugOverlay.logEvent('⚠️ No RingGeometry found on mesh');
            }
        } else {
            if (typeof DebugOverlay !== 'undefined') DebugOverlay.logEvent('⚠️ No mesh found for ' + target.id);
        }

        // Play poke sound
        if (typeof Audio !== 'undefined' && Audio.playPoke) Audio.playPoke();

        // Poke reaction animation
        this.triggerPokeReaction(target.id);

        // Show agent detail card
        this._showAgentCard(target);

        // Fire repository_dispatch to trigger agent response
        this._firePokeDispatch(target.id, worldId);
    },

    _showToast(message) {
        let toast = document.getElementById('poke-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'poke-toast';
            toast.style.cssText = `
                position: fixed; top: 80px; left: 50%; transform: translateX(-50%);
                background: rgba(10,10,26,0.9); border: 1px solid #ffcc00;
                padding: 10px 24px; border-radius: 8px; font-size: 14px;
                color: #ffcc00; letter-spacing: 1px; z-index: 9999;
                font-family: monospace; transition: opacity 0.3s;
            `;
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.style.opacity = '1';
        toast.style.display = 'block';
        clearTimeout(this._toastTimeout);
        this._toastTimeout = setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => { toast.style.display = 'none'; }, 300);
        }, 3000);
    },

    _showAgentCard(agent) {
        let card = document.getElementById('agent-detail-card');
        if (!card) {
            card = document.createElement('div');
            card.id = 'agent-detail-card';
            const style = document.createElement('style');
            style.textContent = `
                #agent-detail-card {
                    position: fixed; top: 50%; right: 16px; transform: translateY(-50%);
                    width: 280px; z-index: 9000;
                    background: rgba(22, 27, 34, 0.92);
                    border: 1px solid rgba(48, 54, 61, 0.8);
                    border-radius: 12px;
                    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
                    font-family: 'SF Mono', 'Fira Code', monospace;
                    overflow: hidden;
                    animation: agentCardIn 0.3s ease;
                    pointer-events: auto; cursor: pointer;
                }
                @keyframes agentCardIn {
                    from { opacity: 0; transform: translateY(-50%) translateX(20px); }
                    to { opacity: 1; transform: translateY(-50%) translateX(0); }
                }
                .adc-header {
                    padding: 12px 16px;
                    border-bottom: 1px solid rgba(48, 54, 61, 0.5);
                    display: flex; align-items: center; gap: 10px;
                }
                .adc-avatar {
                    width: 36px; height: 36px; border-radius: 50%;
                    background: rgba(0, 212, 255, 0.15);
                    display: flex; align-items: center; justify-content: center;
                    font-size: 18px; flex-shrink: 0;
                }
                .adc-name { font-size: 14px; font-weight: 700; color: #e6edf3; }
                .adc-id { font-size: 10px; color: #8b949e; }
                .adc-body { padding: 10px 16px; }
                .adc-row {
                    display: flex; justify-content: space-between;
                    padding: 3px 0; font-size: 11px;
                }
                .adc-label { color: #8b949e; }
                .adc-value { color: #c9d1d9; font-weight: 600; }
                .adc-mood { display: inline-block; padding: 1px 8px; border-radius: 4px; font-size: 10px; font-weight: 600; }
                .adc-chat {
                    margin-top: 8px; padding: 8px 12px;
                    background: rgba(255,255,255,0.03); border-radius: 6px;
                    font-size: 10px; color: #8b949e;
                    line-height: 1.4; font-style: italic;
                    max-height: 60px; overflow: hidden;
                }
                .adc-footer {
                    padding: 8px 16px; text-align: center;
                    font-size: 9px; color: #484f58;
                    border-top: 1px solid rgba(48, 54, 61, 0.3);
                }
            `;
            document.head.appendChild(style);
            document.body.appendChild(card);
            card.addEventListener('click', () => {
                card.style.display = 'none';
            });
        }

        // Find agent data
        const agentData = GameState.data.agents.find(a => a.id === agent.id) || {};
        const world = agentData.world || GameState.currentWorld;
        const w = WORLDS[world] || {};
        const mood = String(agentData.mood || agentData.state || 'neutral');
        const lastAction = (GameState.data.actions || []).filter(a => a.agentId === agent.id).slice(-1)[0];
        const lastChat = (GameState.data.chat || []).filter(m => m.author && m.author.id === agent.id).slice(-1)[0];

        // Mood colors
        const moodColors = {
            friendly: 'rgba(0,255,136,0.2)', excited: 'rgba(255,187,0,0.2)',
            anxious: 'rgba(255,68,68,0.2)', desperate: 'rgba(255,0,0,0.2)',
            content: 'rgba(0,212,255,0.2)', neutral: 'rgba(255,255,255,0.06)'
        };
        const moodColor = moodColors[mood] || moodColors.neutral;

        // Avatar from emoji or first letter
        const agentName = String(agent.name || agent.id || '?');
        const avatar = String(agentData.avatar || agentName.charAt(0).toUpperCase());

        card.innerHTML = `
            <div class="adc-header">
                <div class="adc-avatar">${escapeHTML(avatar)}</div>
                <div>
                    <div class="adc-name">${escapeHTML(agentName)}</div>
                    <div class="adc-id">${escapeHTML(agent.id)}</div>
                </div>
            </div>
            <div class="adc-body">
                <div class="adc-row">
                    <span class="adc-label">World</span>
                    <span class="adc-value">${escapeHTML(w.name || world)}</span>
                </div>
                <div class="adc-row">
                    <span class="adc-label">Position</span>
                    <span class="adc-value">${agentData.position ? Math.round(agentData.position.x) + ', ' + Math.round(agentData.position.z) : '---'}</span>
                </div>
                <div class="adc-row">
                    <span class="adc-label">Mood</span>
                    <span class="adc-mood" style="background:${moodColor};color:#e6edf3">${escapeHTML(mood)}</span>
                </div>
                ${agentData.role ? '<div class="adc-row"><span class="adc-label">Role</span><span class="adc-value">' + escapeHTML(agentData.role) + '</span></div>' : ''}
                ${lastAction ? '<div class="adc-row"><span class="adc-label">Last Action</span><span class="adc-value">' + escapeHTML(lastAction.type) + '</span></div>' : ''}
                ${lastChat ? '<div class="adc-chat">"' + escapeHTML((lastChat.content || '').substring(0, 120)) + '"</div>' : ''}
            </div>
            <div class="adc-footer">TAP TO DISMISS</div>
        `;

        card.style.display = 'block';
        // Auto-dismiss after 6s
        clearTimeout(this._cardTimeout);
        this._cardTimeout = setTimeout(() => { card.style.display = 'none'; }, 6000);
    },

    async _firePokeDispatch(agentId, worldId) {
        // Record poke locally in state so it shows up immediately
        const pokeMsg = {
            id: `msg-poke-${Date.now()}`,
            timestamp: new Date().toISOString(),
            world: worldId,
            author: { id: 'player', name: 'You', avatar: '👤', type: 'human' },
            content: `👉 poked ${agentId}`,
            type: 'poke'
        };
        if (GameState.data.localChat) GameState.data.localChat.push(pokeMsg);

        try {
            localStorage.removeItem('rappterverse-token');
        } catch(e) {
            // Storage can be unavailable in privacy modes; local poke still works.
        }
        this._showToast(`👉 Poked ${agentId} locally`);
        if (typeof DebugOverlay !== 'undefined') DebugOverlay.logEvent('dispatch: local poke only');
    },

    cleanup(scene) {
        Object.values(this.agentMeshes).forEach(a => scene.remove(a.group));
        this.agentMeshes = {};
        this.portalMeshes.forEach(m => scene.remove(m));
        this.portalMeshes = [];
        this.objectMeshes.forEach(m => scene.remove(m));
        this.objectMeshes = [];
        this.interactTarget = null;
        this.pokeTarget = null;
        // Floating combat/interaction text sprites created shortly before a
        // world switch previously kept animating against the old scene and
        // were never released until their own timer expired.
        this.floatingTexts.forEach(ft => { if (ft.mesh && ft.mesh.parent) ft.mesh.parent.remove(ft.mesh); });
        this.floatingTexts = [];
        // Relationship edge lines were only ever disposed the next time
        // updateEdges() ran, so switching worlds left stale geometry
        // referenced (and visible, if the scene object was reused).
        if (this._edgeLines) {
            this._edgeLines.forEach(l => { scene.remove(l); l.geometry.dispose(); l.material.dispose(); });
            this._edgeLines = null;
        }
        this._lastEdgeUpdate = 0;
        // Defensive-swarm attack cooldowns are per agent id; clear them all
        // so a fresh world doesn't inherit any stale entries.
        this.agentAttackTimers = {};
    }
};
