import { useCallback, useEffect, useRef, useState } from "react";
import { authResult } from "../../lib/authResponse";

export function useAccountForm() {
    const operation = useRef(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(
        () => () => {
            operation.current?.abort();
            operation.current = null;
        },
        [],
    );
    const run = useCallback(async (work) => {
        if (operation.current) return;
        const controller = new AbortController();
        operation.current = controller;
        setBusy(true);
        setError("");
        try {
            await work(async (path, body, method = body ? "POST" : "GET") => {
                const response = await fetch("/myServer/" + path, {
                    method,
                    signal: controller.signal,
                    cache: "no-store",
                    ...(body && {
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(body),
                    }),
                });
                const data = await authResult(response);
                controller.signal.throwIfAborted();
                if (data.err || !response.ok) throw Error(data.err || "Please try again.");
                return data;
            });
        } catch (err) {
            if (!controller.signal.aborted)
                setError(
                    err instanceof TypeError || err instanceof SyntaxError
                        ? "Couldn't reach EchoNexy. Please try again."
                        : err.message,
                );
        } finally {
            if (operation.current === controller) operation.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }, []);
    const submit = (work) => (event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        run((request) => work(request, values));
    };
    return { error, busy, run, submit };
}
