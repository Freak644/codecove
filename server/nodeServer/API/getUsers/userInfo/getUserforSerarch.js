import { database } from "../../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";

export const findUsers = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {username} = rkv.query;
    let {user_id} = rkv.authData;
    
    try {
        if (!username || username.length<4) return rspo.status(403).send({err:"Username is too short"});
        if (!/^[a-z0-9_]+$/.test(username)) return rspo.status(400).json({err:"Username can only contain lowercase letters, numbers, and underscore (_)"});
        const [similerUser] = await database.query(
            `SELECT u.username, u.avatar, u.follower_count, u.following_count,
                    u.bio,
                    (f.follower_id IS NOT NULL) AS isFollowing
             FROM users u LEFT JOIN follows f ON f.following_id = u.user_id AND f.follower_id = ?
             WHERE u.acStatus = 1 ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects hidden WHERE hidden.target=u.user_id AND hidden.scope='profile' AND hidden.effect='hide' AND hidden.active=1)" : ""} AND (u.username LIKE ? OR SOUNDEX(u.username) = SOUNDEX(?))
             LIMIT 20`, [user_id, username + "%", username]);
        rspo.json({pass:"Ok",userData:similerUser})
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"Server side error"});   
    } finally {
        completeRequest(crntIP,crntAPI);
    }
}