export function timeOut(req, res, next) {
    const controller = new AbortController();
    req.abortController = controller;
    const timer = setTimeout(() => {
        controller.abort();
        if (res.destroyed || res.writableEnded) return;
        if (res.headersSent) return res.destroy();
        res.status(408).json({ err: "Request Timeout" });
    }, 60_000);
    timer.unref();

    function cancel() {
        clearTimeout(timer);
        if (!res.writableFinished) controller.abort();
    }
    res.once("finish", () => clearTimeout(timer));
    res.once("close", cancel);
    req.once("aborted", cancel);
    next();
}
