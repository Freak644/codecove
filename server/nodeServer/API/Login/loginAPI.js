import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { database } from '../../Controllers/myConnectionFile.js';
import { withTransaction } from "../../Controllers/withTransaction.js";
import { SaveThisSession } from './userSession.js';
import { nanoid } from 'nanoid';
import { Encrypt } from '../../utils/Encryption.js';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { emailQueue } from '../../Controllers/src/queue/myQue.js';
export const LoginAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let token_id = nanoid(32);
    let {Email,Password,clientInfo} = rkv.body || {};
    
    try {
        if (!Email?.trim() || !Password?.trim() || Object.keys(clientInfo).length !== 2) {
            return rspo.status(400).send({ err: "Please Provide proper information"})
        }
        let [isUser] = await database.query(
            "SELECT username,password,user_id,email,acStatus,avatar FROM users WHERE username=? OR email=?",
            [Email,Email]
        )
        if (!isUser.length>0) {
            if (Email.endsWith("@gmail.com")) {
                return rspo.status(401).send({ err: "Please check your Email"})
            } else {
                return rspo.status(401).send({ err: "Please check your username"})
            }
        }
        const pepper = process.env.pepper_sec
        let {password,username,email,user_id,acStatus,avatar} = isUser[0];
        if (acStatus !== 1) return rspo.status(401).send({err:"Your account Block"});
        if (!password) {
            return rspo.status(404).send({err:"You have an OAuth service account"});
        }
        let isPassMatch = await bcrypt.compare(Password + pepper ,password);
        if (!isPassMatch) {
            return rspo.status(401).send({ err: "Check your Password"})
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
                "INSERT INTO validationToken (token_id, user_id, session_id, username, email) VALUES (?,?,?,?,?)",
                [token_id, user_id, saved.session_id, username, email]
            );
            return saved;
        });
        const {session_id,platform,city,country,region,device_type,ip} = session;

        let activity_url = `${process.env.FRONTEND_URL}/checkInfo/${token_id}`
        
        
        let authToken = jwt.sign({user_id,session_id},process.env.jwt_sec,{expiresIn:"1d"});
        
        let encryptedToken = await Encrypt(authToken);
        console.log("here");
        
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
        rspo.cookie("myAuthToken",encryptedToken,{
            httpOnly:true,
            secure:true,
            sameSite:"strict",
            maxAge: 24 * 60 * 60 *1000 //  1day
        })
        rspo.status(200).send({ pass: "Login",authToken:isUser[0].username,session_id})
        
    } catch (error) {
        console.log(error.message)
        rspo.clearCookie("myAuthToken");
        await database.query("DELETE v,s FROM validationToken v JOIN user_sessions s ON v.session_id = s.session_id WHERE v.token_id = ?",[token_id]);
        rspo.status(500).send({ err: "Sever Side Error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}

