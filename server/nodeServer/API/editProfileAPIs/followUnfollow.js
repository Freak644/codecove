import { changeFollow, decideRequest } from "./followRelationship.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import { getIO } from "../../myServer.js";

function publishChange(result) {
    const state = {
        user_id: result.targetId, isFollowing: result.following, requestId: result.requestId,
        follower_count: result.followerCount, viewerFollowingCount: result.followingCount,
    };
    if (!result.changed && !result.requestChanged) return state;
    // Send pending state only to the requester. The owner's inbox is authenticated separately.
    try {
        const io = getIO();
        const profile = "profile_" + result.targetId;
        const viewer = "user_" + result.viewer;
        const owner = "user_" + result.targetId;
        if (result.changed && result.privateAccount && !result.following) io.in(viewer).socketsLeave(profile);
        io.to(viewer).emit("followChanged", state);
        if (result.requestChanged) io.to(owner).emit("followRequestsChanged");
        if (result.changed) io.to(profile).to(owner).emit("profileFollowers", {
            user_id: result.targetId, follower_count: result.followerCount,
        });
    } catch (error) {
        console.error("Follow notification unavailable", error.code ?? error.name);
    }
    return state;
}

export async function followAPI(req, res) {
    const viewer = req.authData.user_id;
    const { user_id: target, active, requestId } = req.body;
    try {
        if (target === viewer) return res.status(400).json({ err: "You cannot follow yourself." });
        if (active && requestId) return res.status(400).json({ err: "Only cancellations take a request ID." });
        const result = await withTransaction(database, connection =>
            changeFollow(connection, viewer, target, active, req.body));
        if (!result) return res.status(404).json({ err: "Profile unavailable." });
        return res.json({ pass: "Done!", ...publishChange(result) });
    } finally {
        completeRequest(req.userIp, req.originalUrl.split("?")[0]);
    }
}

export async function respondToRequest(req, res) {
    const { requestId, approve } = req.body;
    const result = await withTransaction(database, connection =>
        decideRequest(connection, req.authData.user_id, requestId, approve));
    if (!result) return res.status(404).json({ err: "This request is no longer available." });
    publishChange(result);
    return res.json({ approved: approve, follower_count: result.followerCount });
}

export async function setPrivacy(req, res) {
    const owner = req.authData.user_id;
    const { private_ac } = req.body;
    const [result] = await database.execute("UPDATE users SET private_ac = ? WHERE user_id = ? AND acStatus = 1",
        [private_ac, owner]);
    if (!result.affectedRows) return res.status(404).json({ err: "Profile unavailable." });
    try {
        const io = getIO();
        const room = "profile_" + owner;
        io.to(room).to("user_" + owner).emit("profilePrivacy", { user_id: owner, private_ac });
        // Clients must pass the new permission check before receiving private updates.
        if (private_ac) io.in(room).socketsLeave(room);
    } catch (error) {
        console.error("Profile notification unavailable", error.code ?? error.name);
    }
    res.json({ private_ac });
}
