import { createHash } from "node:crypto";
import { accountPreview } from "../../Controllers/imgcontroller.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";


export const ActivityInfo = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {token} = rkv.query;
    rspo.set("Cache-Control", "private, no-store");

    try {
        if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return rspo.status(401).json({ err: "Invalid activity token" });
        let [rows] = await database.execute(`SELECT u.username, u.avatar,s.ip,s.country,s.city,s.region,s.os, s.isp, s.browser,v.created_at, v.session_id
                    FROM validationToken v
                    LEFT JOIN users u ON u.user_id = v.user_id
                    LEFT JOIN user_sessions s ON s.session_id = v.session_id
                    WHERE v.token_hash = ? AND v.expires_at > CURRENT_TIMESTAMP AND v.isUsed = 0`,
            [createHash("sha256").update(token).digest("hex")]
        );
        if (rows.length<1) return rspo.status(401).send({err:"Invalid token",details:"The token is Expired or Used"});
        if (!rows[0].session_id || rows[0].session_id.length<10) return rspo.status(401).send({err:"Bad Request", details:"....Wrong Route"})
        let timeInMs = new Date(rows[0].created_at).getTime(); //get Time in ms
        let now = Date.now();
       const isExpired = (now - timeInMs) >= (48 * 60 * 60 * 1000);
        if (isExpired) {
            return rspo.status(401).send({err:"Bad request",details:"The Token is now expire"});
        }
        const utcTime = rows[0].created_at;
        let dateObj = new Date(utcTime);
        rows[0].time = dateObj.toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            weekday: "short",
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
        delete rows[0].session_id;
        rows[0].avatar = await accountPreview(rows[0].avatar);
        rspo.status(201).send({pass:"Data found",data:rows[0]})
    } catch (error) {
        rspo.status(500).send({err:"Sever Side Error"})
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}
