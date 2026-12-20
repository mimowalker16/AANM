export function useLocalQuizWorker(env) {
    return env.QUIZ_ENABLED === 'true' && env.QUIZ_LOCAL_WORKER === 'true' && env.NODE_ENV === 'development';
}

export function createLocalQuizWorker(processDue) {
    let timer = null;
    let running = false;
    return {
        async runOnce() {
            if (running) return;
            running = true;
            try { await processDue(); }
            finally { running = false; }
        },
        start() {
            if (timer) return;
            const run = () => this.runOnce().catch(error => console.error('Local quiz worker failed:', error.message));
            timer = setInterval(run, 60_000);
            timer.unref();
            run();
        },
        stop() {
            if (timer) clearInterval(timer);
            timer = null;
        }
    };
}
