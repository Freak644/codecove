import { create } from "zustand";
import { sessionFetch } from "../../lib/session";
import { alertsEnabled, dismissAlerts, showActivity } from "../../utils/notificationSender";

const empty = { uid: null, items: [], unread: 0, mentions: 0, through: "0", next: null,
    error: "", busy: false, browsingOlder: false, updates: false };
export const useNotifications = create(() => ({ ...empty, type: "summary" }));
let pending, refreshTimer, account, lastUnread, liveChange = false;

async function load(more = false, background = false) {
    const { type, next, busy, browsingOlder } = useNotifications.getState();
    if (!account || (more && (!next || busy))) return;
    if (background && busy) return refreshNotifications();
    // Live updates must not move the cursor or throw away pages being read.
    const hidden = background && document.hidden;
    if (hidden && !alertsEnabled(account)) return;
    const preserve = background && (browsingOlder || hidden);
    // A hint arriving during this request belongs to the next refresh.
    const checkAlerts = liveChange;
    liveChange = false;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    useNotifications.setState({ busy: true, error: "" });
    try {
        const query = new URLSearchParams({ type: preserve ? "summary" : type });
        if (more) query.set("before", next);
        const response = await sessionFetch("/myServer/readUser/notifications?" + query, {
            cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!Number.isInteger(data.unread) || !Number.isInteger(data.mentions) ||
            (!preserve && type !== "summary" && !Array.isArray(data.items))) throw new Error();
        const newActivity = checkAlerts && lastUnread !== undefined && data.unread > lastUnread;
        const cleared = lastUnread > 0 && !data.unread;
        lastUnread = data.unread;
        if (newActivity && document.hidden) void showActivity(account);
        if (cleared && alertsEnabled(account)) void dismissAlerts();
        useNotifications.setState(state => {
            const counts = { unread: data.unread, mentions: data.mentions, through: data.through };
            if (preserve) return { ...counts, busy: false, updates: browsingOlder };
            const page = data.items || [];
            const previous = new Map(state.items.map(row => [row.id, row]));
            const combined = more ? [...state.items, ...page.filter(row => !previous.has(row.id))] : page;
            return { ...counts, items: combined, next: data.next, busy: false,
                browsingOlder: more, updates: more && state.updates };
        });
    } catch {
        if (!controller.signal.aborted)
            useNotifications.setState({ busy: false, error: "Could not load notifications." });
    }
}

export function refreshNotifications() {
    if (refreshTimer || (document.hidden && !alertsEnabled(account))) return;
    refreshTimer = setTimeout(() => { refreshTimer = null; void load(false, true); }, 250);
}

export function connectNotifications(socket, uid) {
    account = uid;
    lastUnread = undefined;
    liveChange = false;
    useNotifications.setState({ ...empty, uid, busy:useNotifications.getState().type !== "summary" });
    function changed() {
        liveChange = document.hidden && alertsEnabled(uid);
        refreshNotifications();
    }
    function resume() {
        if (!document.hidden) refreshNotifications();
    }
    socket.on("notificationsChanged", changed);
    socket.on("connect", refreshNotifications);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", refreshNotifications);
    if (useNotifications.getState().type === "summary") refreshNotifications();
    else void load();
    return () => {
        socket.off("notificationsChanged", changed);
        socket.off("connect", refreshNotifications);
        document.removeEventListener("visibilitychange", resume);
        window.removeEventListener("online", refreshNotifications);
        clearTimeout(refreshTimer);
        refreshTimer = null;
        pending?.abort();
        if (alertsEnabled(uid)) void dismissAlerts();
        account = null;
        useNotifications.setState(empty);
    };
}

export function viewNotifications(type) {
    useNotifications.setState({ type, items: [], busy:true, error:"", next: null, browsingOlder: false, updates: false });
    void load();
    return () => {
        pending?.abort();
        useNotifications.setState({ type: "summary", items: [], busy: false, next: null, browsingOlder: false, updates: false });
    };
}

export function loadOlder() { void load(true); }
export function loadLatest() { void load(); }

export async function markRead(item) {
    if (item?.isRead) return;
    const uid = account;
    const body = item ? { id: item.id, through: item.revision } : { through: useNotifications.getState().through };
    try {
        const response = await sessionFetch("/myServer/writeUser/notifications/read", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error();
        if (account === uid) {
            useNotifications.setState(state => ({ items: state.items.map(row =>
                (!item || item.id === row.id) && BigInt(row.revision) <= BigInt(body.through)
                    ? { ...row, isRead: true } : row) }));
            refreshNotifications();
        }
    } catch {
        if (account === uid) useNotifications.setState({ error: "Could not mark notifications as read." });
    }
}
