import { clearFactorCookies } from "../TwoFactor/browser.js";
import { discardChallenge } from "../TwoFactor/login.js";
import { removeSessions } from "./sessionStore.js";
import { cookieOptions } from "./accessTokens.js";
import { getIO } from '../../myServer.js';
import geoip from 'geoip-lite';
import {UAParser} from "ua-parser-js";
import { database } from '../../Controllers/myConnectionFile.js';
import {nanoid} from 'nanoid'
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
export const SaveThisSession = async (rkv,userID, connection = database) => {
    let session_id = nanoid();
    const ip = rkv.userIp;
    const userAgent = rkv.headers["user-agent"] || "";
    const geo = geoip.lookup(ip)
    const parser = new UAParser(userAgent);
    const uAresult = parser.getResult();

    try {
        const [rows] = await connection.execute(
        `INSERT INTO user_sessions (user_id, session_id,ip, country, region, city, latitude, longitude, isp, user_agent, browser, browser_version, os, device_type)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?);`,
         [userID, session_id, ip, geo?.country || null, geo?.region || null, geo?.city || null,
        geo?.ll ? geo.ll[0] : null, geo?.ll ? geo.ll[1] : null, null, userAgent,
        uAresult.browser.name ?? null, uAresult.browser.version ?? null, uAresult.os.name ?? null,
        uAresult.device.type || "desktop"]
         );
         // i am use || null only becuase localhost have 127.0.0.1 so this don't have geo location
        return {session_id,device_type:uAresult.os.name ,ip,city:geo?.city,region:geo?.region,country:geo?.country};
    } catch (error) {
        return {err:"server side error", details: error.message}
    }
}

export const loggedMeOut = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id,session_id} = rkv.authData;
    try {
        await removeSessions(user_id, [session_id]);
        await database.execute("UPDATE user_sessions SET revoked=?, revoked_at=CURRENT_TIMESTAMP WHERE session_id=? AND user_id=?",
            [true,session_id,user_id]
        )
        await database.execute("DELETE FROM totp_returns WHERE session_id=? AND user_id=?",[session_id,user_id]);
        await discardChallenge(rkv);
        clearFactorCookies(rkv,rspo);
        rspo.clearCookie("myRefreshToken", cookieOptions);
        getIO().in(`session_${session_id}`).disconnectSockets(true);
        rspo.clearCookie("myAuthToken",{
            httpOnly:true,
            secure:true,
            sameSite:"strict"
        })
        rspo.status(200).send({pass:"Logged-Out"})
    } catch (error) {
        return rspo.status(500).json({err:"Logout failed."})
    } finally {
        completeRequest(crntIP,crntAPI)
    }

}
/*
Tu meri Memory meinn ek allocated space hai,
DiL ke pointer pe sirf tera address trace hai,
Garbage collector bhi tujeeh chooo nhi sakta ,
Tera referrence meri har line main base hai.
*/
