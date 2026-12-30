import { useCallback, useEffect, useRef, useState } from "react";

// The caller scopes this hook to one list (the comment sheet is keyed by post).
export function useCursorPages(readPage, seed = null) {
    const request = useRef(null);
    const cursor = useRef(null);
    const [status, setStatus] = useState(seed ? (seed.next == null ? "end" : "ready") : "initial");
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        if (request.current || cursor.current === undefined) return;
        const controller = new AbortController();
        request.current = controller;
        setStatus(cursor.current === null ? "initial" : "more");
        setError("");
        try {
            const next = await readPage(cursor.current, controller.signal);
            if (controller.signal.aborted) return;
            const finished = next == null || next === cursor.current;
            cursor.current = finished ? undefined : next;
            setStatus(finished ? "end" : "ready");
        } catch (cause) {
            if (controller.signal.aborted) return;
            setError(cause.response?.data?.err || cause.message);
            setStatus("error");
        } finally {
            if (request.current === controller) request.current = null;
        }
    }, [readPage]);

    useEffect(() => {
        cursor.current = seed ? seed.next ?? undefined : null;
        if (!seed) load();
        return () => {
            request.current?.abort();
            request.current = null;
        };
    }, [load, seed]);

    const loadMore = useCallback(() => {
        if (status === "ready") load();
    }, [status, load]);

    return { status, error, loadMore, retry: load };
}
