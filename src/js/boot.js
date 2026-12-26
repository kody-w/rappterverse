// Boot — fetch the world and go in
const Boot = {
    done: false,

    // Nothing to read before you may come in: fetch the world, then stand beside somebody in it.
    async run() {
        document.getElementById('boot-skip').addEventListener('click', () => this.skip());
        const progressBar = document.getElementById('boot-progress');
        const statusEl = document.getElementById('boot-status');
        statusEl.textContent = 'Looking for somebody to meet\u2026';
        progressBar.style.width = '60%';
        try {
            await Promise.race([
                DataManager.fetchAllState(),
                new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000))
            ]);
        } catch(e) { /* the planets are there without anybody on them */ }
        progressBar.style.width = '100%';
        this.complete();
    },

    skip() {
        this.done = true;
        this.complete();
    },

    complete() {
        if (this.completed) return;
        this.completed = true;
        this.done = true;

        const screen = document.getElementById('boot-screen');
        screen.classList.add('fade-out');
        setTimeout(() => {
            screen.style.display = 'none';
            GameState.setMode('galaxy');
            Galaxy.init();
            HUD.show();
            HUD.showPanels();
            DataManager.startPolling();

            if (GameState.data.agents.length && !GameState.deepLink?.chronicle) {
                const worldId = Arrival.where(GameState.deepLink);
                Galaxy.hide();
                WorldMode.init(worldId);
            }
        }, 300);
    }
};
