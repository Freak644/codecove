import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { profileSource, recordInteraction } from "../../Controllers/src/services/interactions.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";

export async function profileOpen(req, res) {
    const viewer = req.authData.user_id;
    const { user_id: target, visitId } = req.body ?? {};
    try {
        if (typeof target !== "string" || !/^[\w-]{1,36}$/.test(target) ||
            typeof visitId !== "string" || !/^[a-f\d]{32}$/i.test(visitId)) {
            return res.status(400).json({ err: "Invalid profile visit" });
        }
        if (viewer === target) return res.sendStatus(204);
        const found = await withTransaction(database, async connection => {
            const [[profile]] = await connection.execute("SELECT user_id FROM users WHERE user_id = ?", [target]);
            if (!profile) return false;
            if (profile.user_id === viewer) return true;
            const { postId } = await profileSource(connection, viewer, profile.user_id, req.body);
            await recordInteraction(connection, "profile_open", viewer, { target: profile.user_id, postId, visitId });
            return true;
        });
        return found ? res.sendStatus(204) : res.status(404).json({ err: "Profile unavailable" });
    } catch (error) {
        console.error("Profile visit", error.code ?? error.name);
        return res.status(500).json({ err: "Could not record profile visit" });
    } finally {
        completeRequest(req.userIp, req.originalUrl.split("?")[0]);
    }
}
