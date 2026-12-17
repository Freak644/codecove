import { createHash, randomUUID, randomBytes } from "node:crypto";
import { issueSession } from './activeSession.js';
import bcrypt from 'bcrypt';
import { database } from '../../Controllers/myConnectionFile.js';
import { withTransaction } from "../../Controllers/withTransaction.js";
import { SaveThisSession } from './userSession.js';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { emailQueue } from '../../Controllers/src/queue/myQue.js';
export const LoginAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let token_id = randomUUID();
    const activityToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(activityToken).digest("hex");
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
            "SELECT username,password,user_id,email,acStatus,avatar FROM users WHERE username=? OR email=?",
            [Email,Email]
        )
        if (isUser.length === 0) {
            return rspo.status(401).send({ err: "Invalid credentials" });
        }
        const pepper = process.env.pepper_sec
        let {password,username,email,user_id,acStatus,avatar} = isUser[0];
        if (acStatus !== 1) return rspo.status(401).send({err:"Invalid credentials"});
        if (!password) {
            return rspo.status(401).send({err:"Invalid credentials"});
        }
        let isPassMatch = await bcrypt.compare(Password + pepper ,password);
        if (!isPassMatch) {
            return rspo.status(401).send({ err: "Invalid credentials"})
        }
        let [rows] = await database.query("SELECT ip FROM user_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",[user_id])
        const loginTime = new Date();
        const formattedTime = loginTime.toLocaleString('en-US', {
            timeZone: clientInfo.timeZone,   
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
                        infoObj:{platform,city,ip,country,region,device_type,username,login_time:formattedTime,activity_url,img_url:`http://localhost:3222${avatar}`}
                    },{
                            attempts: 3,
                            backoff: {
                                type: "exponential",
                                delay: 5000
                                },
                                removeOnComplete: 100,
                                removeOnFail: 50
                            })
        }
        await issueSession(rkv, rspo, user_id, session_id);
        rspo.status(200).send({ pass: "Login",authToken:isUser[0].username,session_id})
        
    } catch (error) {
        console.error("Login failed", error.code || error.name);
        rspo.clearCookie("myAuthToken", { httpOnly: true, secure: true, sameSite: "strict", path: "/" });
        rspo.clearCookie("myRefreshToken", { httpOnly: true, secure: true, sameSite: "strict", path: "/" });
        await database.query("DELETE v,s FROM validationToken v JOIN user_sessions s ON v.session_id = s.session_id WHERE v.token_id = ?",[token_id]);
        rspo.status(500).send({ err: "Sever Side Error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}

