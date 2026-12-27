import { useEffect, useState, useRef } from "react";

async function request(path, options) {
    const response = await fetch(path, { cache: "no-store", credentials: "same-origin", ...options });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
        const error = new Error(
            response.status === 409
                ? typeof data?.detail === "string" &&
                  /^(Waiting for|Browser storage changed)/.test(data.detail)
                    ? data.detail
                    : "This changed or the handle is taken. Refresh and retry."
                : response.status === 429
                  ? "Please retry in " + (response.headers.get("Retry-After") || 5) + " seconds."
                  : response.status === 422
                    ? "Check the name, tag or handle."
                    : response.status === 401
                      ? "Session expired. Sign in again."
                      : response.status === 403
                        ? "This action is unavailable."
                        : "Chat service unavailable.",
        );
        error.status = response.status;
        throw error;
    }
    return data;
}

export function directory(params, signal) {
    return request("/myServer/readUser/chatDirectory?" + new URLSearchParams(params), { signal });
}

// Cache only the worker configuration flag. Each operation still authenticates independently.
let availability;
let expires = 0;

async function requireStorage() {
    if (!availability || Date.now() >= expires) {
        expires = Date.now() + 30000;
        availability = request("/api/chat/v1/capabilities", {}).catch((error) => {
            availability = undefined;
            throw error;
        });
    }
    if ((await availability).storage === false) {
        const error = new Error("Chat storage is not configured. You can still search users.");
        error.status = 503;
        throw error;
    }
}

export async function chat(path, body, signal, grant) {
    await requireStorage();
    signal?.throwIfAborted();
    const headers = {};
    if (/^(inbox|groups|direct|rooms\/[a-f0-9]{32})(\?|$)/.test(path))
        headers["X-Chat-Directory"] = (grant || (await directory({}, signal))).ticket;
    if (body) headers["Content-Type"] = "application/json";
    return request("/api/chat/v1/" + path, {
        signal,
        headers,
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
    });
}

export function useRoom(id, revision, refresh) {
    const [detail, set] = useState(null);
    const [problem, fail] = useState("");
    const [after, page] = useState("");
    useEffect(() => page(""), [id]);
    useEffect(() => {
        if (!id) return;
        const controller = new AbortController();
        chat("rooms/" + id + "?after=" + after, undefined, controller.signal)
            .then((data) => {
                if (!controller.signal.aborted) {
                    set(data);
                    fail("");
                }
            })
            .catch((e) => {
                if (!controller.signal.aborted) {
                    set(null);
                    fail(e.message);
                }
            });
        return () => controller.abort();
    }, [id, revision, after]);
    const [registration, registered] = useState(null);
    const [tick, sync] = useState(0);
    const transport = useRef(null);
    const uid = detail?.me.uid;
    const registrationDone = !!uid && registration?.uid === uid;
    const identity = registrationDone ? registration.identity : null;
    useEffect(() => {
        if (!uid) return;
        let ignore = false;
        import("./mls")
            .then(({ boot }) => boot(uid))
            .catch(() => null)
            .then((local) => {
                if (ignore) return;
                const identity = local?.state === "active" ? local : null;
                registered({ uid, identity });
                if (identity) refresh();
            });
        return () => {
            ignore = true;
        };
    }, [uid, refresh]);
    const active = detail?.room._id === id && detail.me.state === "active";
    const waiting = active && !detail.room.group && !detail.members.some((m) => m.uid === detail.me.peer);
    const epoch = detail?.room.epoch;
    const [directoryState, setDirectory] = useState(null);
    useEffect(() => {
        if (!active || waiting || !identity || identity.uid !== uid) return;
        const controller = new AbortController();
        const { signal } = controller;
        chat("rooms/" + id + "/devices", undefined, signal)
            .then((result) => {
                if (!signal.aborted) setDirectory({ ...result, id, uid });
            })
            .catch((e) => {
                if (!signal.aborted) setDirectory({ id, uid, epoch, error: e.message });
            });
        return () => controller.abort();
    }, [active, waiting, identity, uid, id, epoch, revision]);
    const roster =
        directoryState?.id === id && directoryState.uid === uid && directoryState.epoch === epoch
            ? directoryState
            : null;
    const status = waiting ? "awaiting_acceptance" : roster?.status;
    const notice =
        {
            awaiting_acceptance: "Request sent. You can send messages once the recipient accepts.",
            waiting_for_devices: "Waiting for everyone to open Chat and register an encryption device.",
            device_limit: "This conversation exceeds the limit of 64 active encryption devices.",
        }[status] || roster?.error;
    const devices = {
        waiting,
        ready: !waiting && !!roster?.members?.length && (!status || status === "ready"),
        members: waiting ? [] : roster?.members || [],
        notice,
    };
    useEffect(() => {
        // Choose the device or metadata subscription once, after enrollment settles.
        if (!active || !registrationDone) return;
        let stopped = false,
            socket,
            retry,
            attempts = 0;
        function connect() {
            socket = new WebSocket(
                (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/api/chat/v1/live",
            );
            socket.onopen = () => {
                // A room switch can retire this connection during the HTTP upgrade.
                if (stopped) {
                    socket.close();
                    return;
                }
                socket.send(identity ? JSON.stringify({ v: 1, room: id, device: identity.device }) : id);
            };
            socket.onmessage = (event) => {
                if (stopped) return;
                const data = JSON.parse(event.data);
                if (data.type === "sync") {
                    sync((n) => n + 1);
                    return;
                }
                if (data.type === "ack" || data.type === "error") {
                    socket.pending?.get(data.client_id)?.(data);
                    return;
                }
                if (data.type === "ready") {
                    if (identity) {
                        socket.pending = new Map();
                        transport.current = socket;
                    }
                    sync((n) => n + 1);
                    attempts = 0;
                    refresh();
                } else if (data.type === "invalidate" && data.v === 1) refresh();
            };
            socket.onclose = (event) => {
                if (transport.current === socket) transport.current = null;
                if (stopped) return;
                if (event.code === 1008) {
                    refresh();
                    return;
                }
                retry = setTimeout(
                    connect,
                    Math.min(30000, 1000 * 2 ** Math.min(5, attempts++)) * (1 + Math.random()),
                );
            };
        }
        connect();
        return () => {
            stopped = true;
            clearTimeout(retry);
            if (transport.current === socket) transport.current = null;
            if (socket.readyState === WebSocket.OPEN) socket.close();
        };
    }, [active, id, refresh, identity, registrationDone]);
    function send(body) {
        const ws = transport.current;
        const fallback = () => chat("rooms/" + id + "/messages", body);
        if (ws?.readyState !== 1) return fallback();
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                ws.pending.delete(body.client_id);
                fallback().then(resolve, reject);
            }, 6000);
            ws.pending.set(body.client_id, (data) => {
                clearTimeout(timer);
                ws.pending.delete(body.client_id);
                if (data.type === "ack") resolve(data);
                else
                    reject(
                        Error(
                            data.status === 429
                                ? "Retry in " + (data.retry || 5) + " seconds."
                                : "Send rejected (" + data.status + "). Check permissions and retry.",
                        ),
                    );
            });
            ws.send(JSON.stringify(body));
        });
    }
    return [
        detail?.room._id === id ? detail : null,
        problem,
        page,
        { identity, tick, send, revision, devices },
    ];
}
