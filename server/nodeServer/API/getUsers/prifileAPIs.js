import { database } from "../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";

export const getUserinfo = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {username} = rkv.query;
    if (typeof username !== "string" || !username.trim() || username.length > 50) return rspo.status(400).json({err:"Invalid username."});
    try {
        let [rows] = await database.query(`SELECT u.user_id, u.name, u.username, u.avatar, u.bio, u.follower_count, u.following_count,
            d.location, d.website, EXISTS (SELECT 1 FROM roles r WHERE r.user_id=u.user_id AND r.role_name='verified') AS verified,
            EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND following_id = u.user_id) AS isFollowing,
            EXISTS (SELECT 1 FROM follows WHERE follower_id = u.user_id AND following_id = ?) AS isFollowMe
            FROM users u LEFT JOIN profile_details d ON d.user_id=u.user_id WHERE u.username = ? AND u.acStatus = 1 ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects hidden WHERE hidden.target=u.user_id AND hidden.scope='profile' AND hidden.effect='hide' AND hidden.active=1)" : ""} LIMIT 1`,[user_id,user_id,username]);
        if(rows.length !== 1) return rspo.status(404).send({err:"User not found"});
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