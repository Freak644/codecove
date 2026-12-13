import { changeFollow } from "./followRelationship.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import {getIO} from '../../myServer.js'
export const followAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    const {user_id, active} = rkv.body ?? {};
    let {user_id:id} = rkv.authData;
    try {
        if (typeof user_id !== "string" || !/^[\w-]{1,36}$/.test(user_id) ||
            (active !== undefined && typeof active !== "boolean")) return rspo.status(400).json({err:"Invalid follow request"});
        if (user_id === id) return rspo.status(401).send({err:"U can't follow your self"});
        const result = await withTransaction(database, connection =>
            changeFollow(connection, id, user_id, active, rkv.body));
        if (!result) return rspo.status(404).json({err:"Profile unavailable"});
        const { following, changed, targetId } = result;
        if (!changed) return rspo.json({pass:"Done!", isFollowing: following});
        const io = getIO();
        if (!following) {
            const [[profile]] = await database.query("SELECT private_ac FROM users WHERE user_id = ?", [targetId]);
            if (profile?.private_ac) io.in(`user_${id}`).socketsLeave(`profile_${targetId}`);
        }
        io.to(`profile_${targetId}`).to(`user_${id}`).emit("fnf",{user_id:targetId,viewer_id:id,isFollow:following});
        rspo.status(200).send({pass:"Done!", isFollowing:following})
    } catch (error) {
        console.error("Change follow", error.code ?? error.name);
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP, crntAPI);
    }
}
