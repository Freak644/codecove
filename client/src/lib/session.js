// Both cookies stay HttpOnly. The client only needs the time until the next check.
export function createSessionClient({ send, locks, now = Date.now, random = Math.random }) {
    let generation = 0;
    let pending;
    let initial;
    let current;
    let due = 0;
    let pause;
    const listeners = new Set();

    async function call(path, method, epoch) {
        if (epoch !== generation) return null;
        const response = await send("/myServer/auth/" + path, {
            method, credentials: "include", cache: "no-store", signal: AbortSignal.timeout(12000),
        });
        if (epoch !== generation || response.status === 401) return null;
        if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            const error = new Error(response.status === 403 ? "Session check denied."
                : response.status === 429 ? "Session checks are temporarily limited."
                : "Session service temporarily unavailable.");
            error.status = response.status;
            error.code = body.code;
            error.retryAfter = Math.max(0, Number(response.headers.get("retry-after") || body.retryAfter) || 0);
            if (epoch === generation && (response.status === 429 || response.status === 503)) {
                const until = now() + Math.max(1, error.retryAfter) * 1000;
                pause = { error, until };
                due = until;
            }
            throw error;
        }
        const data = await response.json();
        if (!data || !Number.isFinite(data.expiresIn) ||
            !(path === "checkAuth" ? data.userInfo?.user_id : data.user_id)) {
            throw new Error("Invalid session response");
        }
        return data;
    }

    async function check(epoch) {
        // Read inside the lock so a waiting tab sees the winner's rotated cookies.
        let state = await call("checkAuth", "GET", epoch);
        if (!state || (state.renewable && state.expiresIn <= 90)) {
            const fresh = await call("refresh", "POST", epoch);
            if (fresh && state?.userInfo?.user_id === fresh.user_id) {
                state = { ...state, ...fresh };
            } else if (fresh || !locks) {
                // Without Web Locks, a stale refresh can lose to a concurrent tab.
                state = await call("checkAuth", "GET", epoch);
                if (!fresh && state?.renewable && state.expiresIn <= 90) state = null;
            } else {
                state = null;
            }
        }
        if (epoch !== generation) return null;
        if (state && state.expiresIn <= 0) state = null;
        const margin = state?.renewable ? 60 + Math.floor(random() * 30) : 0;
        due = state ? now() + Math.max(1, state.expiresIn - margin) * 1000 : Infinity;
        current = state?.userInfo ?? null;
        for (const listener of listeners) listener(current);
        return current;
    }

    function sync() {
        if (pause && now() < pause.until) {
            pause.error.retryAfter = Math.ceil((pause.until - now()) / 1000);
            return Promise.reject(pause.error);
        }
        pause = undefined;
        if (!pending) {
            const epoch = generation;
            const run = () => check(epoch);
            const task = locks ? locks.request("echonexy-session", {signal:AbortSignal.timeout(12000)}, run) : run();
            pending = task.catch(error => {
                if (epoch === generation) throw error;
                return null;
            }).finally(() => {
                if (epoch === generation) pending = undefined;
            });
        }
        return pending;
    }

    function invalidate() {
        generation++;
        current = pending = pause = initial = undefined;
        due = 0;
    }

    const viewerId = () => current?.user_id;
    async function recover(viewer) {
        if (!viewer || viewer !== viewerId()) return false;
        const user = await sync();
        return user?.user_id === viewer;
    }

    async function request(url, options) {
        const viewer = viewerId();
        const response = await send(url, options);
        // This marker is emitted by Auth before the controller runs. Never replay
        // a business error, a network failure or a request already sent to a handler.
        if (response.status !== 401 || response.headers.get("X-Session-Status") !== "required" ||
            !url.startsWith("/myServer/") || options?.signal?.aborted) return response;
        if (!await recover(viewer) || options?.signal?.aborted) return response;
        return send(url, options);
    }

    return {
        sync, request, recover, viewerId,
        prime() {
            initial = sync();
            return initial;
        },
        start() {
            const task = initial;
            if (task) queueMicrotask(() => {
                if (initial === task) initial = undefined;
            });
            return task || sync();
        },
        async signedIn() {
            invalidate();
            if (!await sync()) throw new Error("Sign-in could not be confirmed. Please try again.");
        },
        signedOut() {
            invalidate();
            due = Infinity;
            for (const listener of listeners) listener(null);
        },
        remaining: () => due - now(),
        subscribe(listener) {
            listeners.add(listener);
            if (initial && current !== undefined) listener(current);
            return () => listeners.delete(listener);
        },
    };
}

export const session = createSessionClient({
    send: (...args) => globalThis.fetch(...args),
    locks: globalThis.navigator?.locks,
});
export const sessionFetch = session.request;

export function installSessionRetry(axios, client = session) {
    axios.interceptors.request.use(config => {
        if (config.url?.startsWith("/myServer/")) config.sessionViewer = client.viewerId();
        return config;
    });
    return axios.interceptors.response.use(undefined, async error => {
        const { response, config } = error;
        if (response?.status !== 401 || response.headers?.["x-session-status"] !== "required" ||
            !config?.url?.startsWith("/myServer/") || config.sessionRetried || config.signal?.aborted) throw error;
        if (!await client.recover(config.sessionViewer) || config.signal?.aborted) throw error;
        return axios.request({ ...config, sessionRetried: true });
    });
}


// Stop background retries after three temporary failures. A permission denial
// needs user action. The API's retry window always wins over the local backoff.
export function retryDelay(error, failures, random = Math.random) {
    if (error.status === 403 || failures > 3) return Infinity;
    const seconds = Math.max(5 * 2 ** (failures - 1), error.retryAfter || 0);
    return seconds * 1000 + Math.floor(random() * 1000);
}
