import { changeFollow } from "./followRelationship.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import { getIO } from "../../myServer.js";

function publishChange(result) {
    const state = {
        user_id: result.targetId, isFollowing: result.following,
        follower_count: result.followerCount, viewerFollowingCount: result.followingCount,
    };
    if (!result.changed) return state;
    try {
        const io = getIO();
        const profile = "profile_" + result.targetId;
        const viewer = "user_" + result.viewer;
        const owner = "user_" + result.targetId;
        io.to(viewer).emit("followChanged", state);
        io.to(profile).to(owner).emit("profileFollowers", {
            user_id: result.targetId, follower_count: result.followerCount,
        });
    } catch (error) {
        console.error("Follow notification unavailable", error.code ?? error.name);
    }
    return state;
}

export async function followAPI(req, res) {
    const viewer = req.authData.user_id;
    const { user_id: target, active } = req.body;
    try {
        if (target === viewer) return res.status(400).json({ err: "You cannot follow yourself." });
        const result = await withTransaction(database, connection =>
            changeFollow(connection, viewer, target, active, req.body));
        if (!result) return res.status(404).json({ err: "Profile unavailable." });
        return res.json({ pass: "Done!", ...publishChange(result) });
    } finally {
        completeRequest(req.userIp, req.originalUrl.split("?")[0]);
    }
}
