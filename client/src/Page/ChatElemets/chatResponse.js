// Reject incomplete successful responses before placing them in React state.
const text = (value) => typeof value === "string" && value.length > 0;
const list = (values, valid) => Array.isArray(values) && values.every(valid);
const member = (m) => text(m?.uid) && text(m.name) && Array.isArray(m.powers);
const fingerprint = (m) => text(m?.device) && text(m.thumb);

export function checkChatResponse(path, data) {
    const [resource, id, section] = path.split("/");
    let valid = true;
    if (resource === "directory") {
        valid =
            text(data.ticket) &&
            list(
                data.users,
                (u) => text(u?.user_id) && text(u.username) && (u.name == null || typeof u.name === "string"),
            );
    } else if (resource === "inbox") {
        valid = text(data.uid) && list(data.items, (r) => text(r?.id) && text(r.name) && text(r.handle) && text(r.tab));
    } else if (resource === "groups") {
        valid = list(data.items, (r) => text(r?._id) && text(r.title) && text(r.handle));
    } else if (path === "devices") {
        valid = list(data.devices, (d) => fingerprint(d) && text(d.state));
    } else if (resource === "rooms" && !section) {
        valid =
            data.room?._id === id &&
            typeof data.room.group === "boolean" &&
            text(data.room.group ? data.room.title : data.me?.handle) &&
            member(data.me) &&
            list(data.members, member);
    } else if (section === "devices") {
        valid = list(data.members, (d) => fingerprint(d) && text(d.uid));
    } else if (section === "messages") {
        valid =
            list(data.items, (m) => Number.isSafeInteger(m?.seq) && text(m.gid)) &&
            list(data.groups, (g) => text(g?._id)) &&
            list(data.receipts, (r) => text(r?.uid));
    }
    if (!valid) throw new Error("Chat returned incomplete data. Please try again.");
}
