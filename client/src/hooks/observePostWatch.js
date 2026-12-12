const dwellMs = 5000;

// Measure one uninterrupted interval. Virtualized overscan can mount cards off screen.
export function observePostWatch(element, onWatch) {
    let start = null;
    let timer;
    let stopped = false;
    const observer = new IntersectionObserver(onIntersection, { threshold: [0, 0.01] });

    function reset() {
        clearTimeout(timer);
        start = null;
    }
    function stop() {
        stopped = true;
        reset();
        observer.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
    }
    function finish() {
        onIntersection(observer.takeRecords());
        if (stopped || start === null || document.visibilityState !== "visible") return;
        const elapsed = Math.floor(performance.now() - start);
        if (elapsed < dwellMs) {
            clearTimeout(timer);
            timer = setTimeout(finish, dwellMs - elapsed);
            return;
        }
        stop();
        onWatch(elapsed);
    }
    function onIntersection(entries) {
        if (stopped) return;
        for (const entry of entries) {
            if (!entry.isIntersecting || entry.intersectionRatio < 0.01 || document.visibilityState !== "visible") {
                reset();
            } else if (start === null) {
                start = performance.now();
                timer = setTimeout(finish, dwellMs);
            }
        }
    }
    function onVisibility() {
        reset();
        observer.disconnect();
        observer.takeRecords();
        if (document.visibilityState === "visible") observer.observe(element);
    }
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    return stop;
}
