// A navigation hint only. Room access and device authorization always come from the server.
const key = (uid) => "echo:last-chat:" + uid;
const validId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
const validTab = (tab) => ["General", "Primary", "Requests"].includes(tab);

export function lastRoom(uid) {
    if (!uid) return null;
    try {
        const saved = JSON.parse(localStorage.getItem(key(uid)));
        if (validId(saved?.id) && validTab(saved.tab)) return saved;
    } catch {
        // Storage can be blocked or contain a value from an older app version.
    }
    return null;
}

export function rememberRoom({ room, me }) {
    if (!me.uid || me.state !== "active" || !validId(room._id) || !validTab(me.tab)) return;
    try {
        localStorage.setItem(key(me.uid), JSON.stringify({ id: room._id, tab: me.tab }));
    } catch {
        // The open conversation still works without persistent browser storage.
    }
}

export function forgetRoom(uid, id) {
    try {
        if (lastRoom(uid)?.id === id) localStorage.removeItem(key(uid));
    } catch {
        // Do not prevent navigation when storage is unavailable.
    }
}
