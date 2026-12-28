import { useEffect, useState, useRef } from "react";
import { checkChatResponse } from "./chatResponse";
import { forgetRoom } from "./lastRoom";

async function request(path, options) {
    let response;
    try {
        response = await fetch(path, { cache: "no-store", credentials: "same-origin", ...options });
    } catch (error) {
        if (error.name === "AbortError") throw error;
        throw new Error("Can’t reach chat. Check your connection and try again.");
    }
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
        if (response.headers.get("cf-mitigated") === "challenge") {
            error.chatBlock = "Cloudflare requires a browser check. Reload the site to continue.";
        } else if (response.status === 403 && data?.detail === "Chat origin denied") {
            error.chatBlock = "Chat is not configured for this site address. Contact the site administrator.";
        }
        if (error.chatBlock) error.message = error.chatBlock;
        throw error;
    }
    return data;
}

export async function directory(params, signal) {
    const result = await request("/myServer/readUser/chatDirectory?" + new URLSearchParams(params), {
        signal,
    });
    checkChatResponse("directory", result);
    return result;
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
    const { storage } = await availability;
    if (typeof storage !== "boolean") {
        availability = undefined;
        throw new Error("Chat returned incomplete data. Please try again.");
    }
    if (!storage) {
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
    const result = await request("/api/chat/v1/" + path, {
        signal,
        headers,
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
    });
    if (!body) checkChatResponse(path.split("?")[0], result);
    return result;
}

export function useRoom(id, revision, refresh, account) {
    const [detail, set] = useState(null);
    const [problem, fail] = useState("");
    const [connection, reconnect] = useState(0);
    const reauthorize = useRef(null);
    const [after, page] = useState("");
    useEffect(() => {
        page("");
        set(null);
        fail("");
        reauthorize.current = null;
    }, [id, account]);
    useEffect(() => {
        if (!id) return;
        const controller = new AbortController();
        chat("rooms/" + id + "?after=" + after, undefined, controller.signal)
            .then((data) => {
                if (!controller.signal.aborted) {
                    if (account && account !== data.me.uid)
                        throw new Error("Your account changed. Reload chat to continue.");
                    set({ ...data, revision });
                    fail("");
                }
            })
            .catch((e) => {
                if (!controller.signal.aborted) {
                    if (e.status === 403 || e.status === 404) forgetRoom(account, id);
                    set(null);
                    fail(e.message);
                }
            });
        return () => controller.abort();
    }, [id, revision, after, account]);
    const [registration, registered] = useState(null);
    const [attempt, retryRegistration] = useState(0);
    const [tick, sync] = useState(0);
    const transport = useRef(null);
    const uid = account || detail?.me.uid;
    const registrationDone = !!uid && registration?.uid === uid;
    const device = registrationDone ? registration.device : null;
    const deviceError = registrationDone ? registration.error : "";
    const identity = device?.state === "active" ? device : null;
    const retryDevice = registrationDone && registration.blocked ? () => {
        registered(null);
        retryRegistration(n => n + 1);
    } : null;
    useEffect(() => {
        if (!uid) return;
        let ignore = false;
        let workerStopped;
        function encryptionStopped() {
            if (!ignore) registered({
                uid,
                error: "Chat encryption stopped. Sending is disabled. Save your draft before reloading.",
            });
        }
        // Keep route loading independent of the encryption module and its WASM dependencies.
        async function enroll() {
            try {
                const mls = await import("./mls");
                if (ignore) return;
                workerStopped = mls.workerStopped;
                if (workerStopped.aborted) return encryptionStopped();
                workerStopped.addEventListener("abort", encryptionStopped, { once: true });
                const { boot, exclusive } = mls;
                const local = await boot(uid);
                if (ignore || workerStopped.aborted) return;
                registered({ uid, device: { ...local, exclusive, workerStopped } });
                if (local.state === "active") refresh();
            } catch (error) {
                if (ignore || workerStopped?.aborted) return;
                const reason =
                    /^(Chat keys are in use|This browser lacks|Reload chat after|Browser storage changed)/.test(
                        error?.message,
                    )
                        ? error.message
                        : "Chat encryption couldn’t load. Sending is disabled. Reload the page to try again.";
                registered({
                    uid,
                    error: error.chatBlock || (error.status === 403
                        ? "Chat device registration was denied. Sending is disabled."
                        : reason),
                    blocked: Boolean(error.chatBlock),
                });
            }
        }
        enroll();
        return () => {
            ignore = true;
            workerStopped?.removeEventListener("abort", encryptionStopped);
        };
    }, [uid, refresh, attempt]);
    const current = !!detail && detail.room._id === id && detail.me.uid === uid;
    const active = current && detail.me.state === "active";
    const waiting = active && !detail.room.group && !detail.members.some((m) => m.uid === detail.me.peer);
    const epoch = detail?.room.epoch;
    // Room details renew the social access grant. Device and history reads must follow that response.
    const checkedRevision = detail?.revision;
    const [directoryState, setDirectory] = useState(null);
    useEffect(() => {
        if (!active) {
            reauthorize.current = null;
            return;
        }
        const resuming = reauthorize.current === id;
        if (!identity) {
            // Metadata-only subscriptions also need the freshly renewed room grant.
            if (resuming) {
                reauthorize.current = null;
                reconnect((n) => n + 1);
            }
            return;
        }
        if (waiting || identity.uid !== uid) return;
        const controller = new AbortController();
        const { signal } = controller;
        chat("rooms/" + id + "/devices", undefined, signal)
            .then((result) => {
                if (signal.aborted) return;
                setDirectory({ ...result, id, uid });
                if (resuming) {
                    reauthorize.current = null;
                    reconnect((n) => n + 1);
                }
            })
            .catch((e) => {
                if (!signal.aborted) setDirectory({ id, uid, epoch, error: e.message });
            });
        return () => controller.abort();
    }, [active, waiting, identity, uid, id, epoch, checkedRevision]);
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
        ready: !!identity && !waiting && !!roster?.members?.length && (!status || status === "ready"),
        members: waiting || !identity ? [] : roster?.members || [],
        notice: notice || deviceError,
    };
    useEffect(() => {
        // Choose the device or metadata subscription once, after enrollment settles.
        if (!active || !registrationDone || registration.blocked) return;
        let stopped = false,
            subscribed = false,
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
                let data;
                try {
                    data = JSON.parse(event.data);
                } catch {
                    socket.close(4000);
                    return;
                }
                if (data?.v !== 1 || typeof data.type !== "string") return;
                if (data.type === "sync") {
                    sync((n) => n + 1);
                    return;
                }
                if (data.type === "ack" || data.type === "error") {
                    socket.pending?.get(data.client_id)?.(data);
                    return;
                }
                if (data.type === "ready") {
                    subscribed = true;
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
                    // The handshake cookie can expire while the account session stays valid.
                    // Reopen after a fresh room grant and, for encrypted sends, device approval.
                    if (subscribed) reauthorize.current = id;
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
    }, [active, id, refresh, identity, registrationDone, registration?.blocked, connection]);
    function send(body) {
        if (!identity || identity.workerStopped.aborted) throw new Error("Chat encryption unavailable.");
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
        current ? detail : null,
        problem,
        page,
        { identity, device, deviceError, retryDevice, tick, send, revision: checkedRevision, devices },
    ];
}
