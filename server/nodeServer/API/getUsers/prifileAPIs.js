import { database } from "../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";

export const getUserinfo = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {username} = rkv.query;
    if (typeof username !== "string" || !username.trim() || username.length > 50) return rspo.status(400).json({err:"Invalid username."});
    try {
        let [rows] = await database.query(`SELECT user_id, username, avatar, bio, follower_count, following_count, private_ac, 
            EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND following_id = u.user_id) AS isFollowing,
            EXISTS (SELECT 1 FROM follows WHERE follower_id = u.user_id AND following_id = ?) AS isFollowMe,
            (SELECT CAST(request_id AS CHAR) FROM follow_requests
                WHERE requester_id = ? AND owner_id = u.user_id) AS requestId
            FROM users u WHERE u.username = ? AND u.acStatus = 1 LIMIT 1`,[user_id,user_id,user_id,username]);
        if(rows.length !== 1) return rspo.status(404).send({err:"User not found"});
        let {private_ac,isFollowing} = rows[0];
        if (private_ac && !isFollowing && rows[0].user_id !== user_id) {
            rows[0].bio = "This profile is private!"
        }
        rows[0].isFollowing = Boolean(rows[0].isFollowing);
        rows[0].isFollowMe = Boolean(rows[0].isFollowMe);
        rspo.set("Cache-Control", "private, no-store");
        rspo.status(200).send({pass:"Got it", userInfo:rows[0]});
    } catch (error) {
        // console.log(error.message)
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}