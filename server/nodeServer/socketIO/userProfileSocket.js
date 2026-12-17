import { database } from "../Controllers/myConnectionFile.js";

export function changeBioSocket(socket) {
    // The UI watches one profile at a time. A later leave/join wins over a pending lookup.
    let version = 0;
    let room;
    socket.on("joinProfile", async id => {
        if (typeof id !== "string" || id.length !== 36) return;
        const current = ++version;
        if (room) socket.leave(room);
        room = null;
        try {
            const [profiles] = await database.execute(
                "SELECT user_id FROM users WHERE user_id = ? AND acStatus = 1", [id]
            );
            if (!profiles.length || current !== version || !socket.connected) return;
            room = `profile_${profiles[0].user_id}`;
            socket.join(room);
        } catch {
            socket.disconnect(true);
        }
    });
    socket.on("leaveProfile", () => {
        version++;
        if (room) socket.leave(room);
        room = null;
    });
}
