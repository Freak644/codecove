import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import {getIO} from '../../myServer.js'
export const followAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.body || {};
    let {user_id:id} = rkv.authData;
    try {
        if (user_id === id) return rspo.status(401).send({err:"U can't follow your self"});
        const following = await withTransaction(database, async connection => {
            await connection.query("SELECT user_id FROM users WHERE user_id IN (?, ?) ORDER BY user_id FOR UPDATE", [id, user_id]);
            let [userRows] = await connection.query("SELECT EXISTS ( SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?) AS isFollow",[id,user_id]);
            let {isFollow} = userRows[0];

            if (isFollow) {
                await connection.query("DELETE FROM follows WHERE follower_id = ? AND following_id = ?",[id,user_id]);
                await connection.query("UPDATE users SET follower_count = follower_count - 1 WHERE user_id = ?",[user_id]);
                await connection.query("UPDATE users SET following_count = following_count - 1 WHERE user_id = ?",[id]);

            } else {
                await connection.query("INSERT INTO follows ( follower_id, following_id) VALUES (?,?)",[id,user_id]);
                await connection.query("UPDATE users SET follower_count = follower_count + 1 WHERE user_id = ?",[user_id]);
                await connection.query("UPDATE users SET following_count = following_count + 1 WHERE user_id = ?",[id]);

            }
            return !isFollow;
        });
        const io = getIO();
        if (!following) {
            const [[profile]] = await database.query("SELECT private_ac FROM users WHERE user_id = ?", [user_id]);
            if (profile?.private_ac) io.in(`user_${id}`).socketsLeave(`profile_${user_id}`);
        }
        io.to(`profile_${user_id}`).to(`user_${id}`).emit("fnf",{user_id,viewer_id:id,isFollow:following});
        rspo.status(200).send({pass:"Done!"})
    } catch (error) {
        //console.log(error.message)
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP, crntAPI);
    }
}