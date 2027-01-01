import { challenge, verifyLogin } from "../TwoFactor/login.js";
import { credentialStamp } from "../TwoFactor/crypto.js";
import { endpoint } from "../TwoFactor/state.js";
import { unavailable } from "../../Controllers/src/limits/responses.js";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { issueSession } from './activeSession.js';
import { matchesPassword } from "../Secure/passwords.js";
import { database } from '../../Controllers/myConnectionFile.js';
import { withTransaction } from "../../Controllers/withTransaction.js";
import { SaveThisSession } from './userSession.js';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { emailQueue } from '../../Controllers/src/queue/myQue.js';
export const LoginAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {Email,Password,clientInfo} = rkv.body || {};
    
    try {
        if (typeof Email !== "string" || !Email.trim() || typeof Password !== "string" || !Password.trim() || !clientInfo || typeof clientInfo.timeZone !== "string") {
            return rspo.status(400).send({ err: "Please Provide proper information"})
        }
        try {
            new Intl.DateTimeFormat("en-US", { timeZone: clientInfo.timeZone });
        } catch {
            return rspo.status(400).json({ err: "Invalid time zone." });
        }
        let [isUser] = await database.query(
            `SELECT u.username,u.password,u.user_id,u.email,u.acStatus,t.enabled AS factorEnabled, SUBSTR(t.encrypted_secret,1,36) AS factor_id
             FROM users u LEFT JOIN user_2fa t ON t.user_id=u.user_id AND t.enabled=1 WHERE u.username=? OR u.email=?`,
            [Email,Email]
        )
        if (isUser.length === 0) {
            return rspo.status(401).send({ err: "Invalid credentials" });
        }
        const {password,acStatus} = isUser[0];
        if (acStatus !== 1) return rspo.status(401).send({err:"Invalid credentials"});
        if (!password) {
            return rspo.status(401).send({err:"Invalid credentials"});
        }
        let isPassMatch = await matchesPassword(Password, password);
        if (!isPassMatch) {
            return rspo.status(401).send({ err: "Invalid credentials"})
        }
        const user = isUser[0];
        if (user.factorEnabled) {
            await challenge(rkv,rspo,user,clientInfo.timeZone);
            return rspo.status(202).json({twoFactorRequired:true});
        }
        return await completeLogin(rkv,rspo,user,{stamp:credentialStamp(user)},clientInfo.timeZone);
    } catch {
        return unavailable(rspo);
    } finally {
        completeRequest(crntIP,crntAPI);
    }
}

export const completeFactorLogin = endpoint(async (req,res) => {
    const {user,stamp,previous,device,timeZone} = await verifyLogin(req,res);
    return completeLogin(req,res,user,{verified:true,stamp,previous,device},timeZone);
});

async function completeLogin(rkv,rspo,{user_id,username,email},proof,timeZone) {
    const crntIP = rkv.userIp;
    let token_id = randomUUID();
    const activityToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(activityToken).digest("hex");
    try {
        let [rows] = await database.query("SELECT ip FROM user_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",[user_id])
        const loginTime = new Date();
        const formattedTime = loginTime.toLocaleString('en-US', {
            timeZone,   
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true
        });
        const session = await withTransaction(database, async connection => {
            const saved = await SaveThisSession(rkv, user_id, connection);
            if (saved.err) throw new Error(saved.details);
            await connection.query(
                "INSERT INTO validationToken (token_id, user_id, session_id, username, email, token_hash, expires_at) VALUES (?,?,?,?,?,?,DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 48 HOUR))",
                [token_id, user_id, saved.session_id, username, email, tokenHash]
            );
            return saved;
        });
        const {session_id,platform,city,country,region,device_type,ip} = session;

        let activity_url = `${process.env.FRONTEND_URL}/checkInfo/${activityToken}`
        
        
        if (rows[0]?.ip !== crntIP) {
                await emailQueue.add("mail-job",{
                        mail:email,
                        subject:"New Login Detected 🧐",
                        tempLate:"Login",
                        infoObj:{platform,city,ip,country,region,device_type,username,login_time:formattedTime,activity_url}
                    });
        }
        await issueSession(rkv, rspo, user_id, session_id, proof);
        return rspo.status(200).json({ pass: "Login" });
        
    } catch (error) {
        console.log(error.message);
        console.error("Login failed", error.code || error.name);
        // A failed login must leave existing browser sessions intact.
        await database.query("DELETE v,s FROM validationToken v JOIN user_sessions s ON v.session_id = s.session_id WHERE v.token_id = ?", [token_id])
            .catch(() => console.error("Login cleanup unavailable"));
        return unavailable(rspo);
    }
}
