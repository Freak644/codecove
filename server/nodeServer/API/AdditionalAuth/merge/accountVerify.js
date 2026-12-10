import jwt from "jsonwebtoken";
import { Decrypt, Encrypt } from "../../../utils/Encryption.js";
import {nanoid} from 'nanoid';
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import geoip from 'geoip-lite';
import { UAParser } from "ua-parser-js";
import redis from "../../../Controllers/src/config/redis.js";
import { emailQueue } from "../../../Controllers/src/queue/myQue.js";
export const VerifyUserMail = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    const geo = geoip.lookup(crntIP);
    const uAresult = new UAParser(rkv.headers["user-agent"] || "").getResult();


    try {
        let request_id = nanoid();
        
        let token = rkv.cookies.myMergeData;
        
        if (!token) {
            return rspo.status(400).send({ err: "Session Cookie is missing or expired" });
        }
        
        // decoding the token
        const tokenData = jwt.verify(await Decrypt(token), process.env.jwt_sec, { algorithms: ["HS256"] });
        if (!tokenData.user_id || !tokenData.providerAccount_id) {
            return rspo.status(400).send({ err: "Invalid merge request" });
        }
        const cooldownKey = `oauth:merge-mail:${tokenData.user_id}`;
        const reserved = await redis.set(cooldownKey, request_id, { NX: true, EX: 60 });
        if (!reserved) return rspo.status(429).send({ err: "A verification email was recently requested" });
        // console.log(uAresult)
        //save the token is Database;

        await database.query(`INSERT INTO merge_request (request_id, user_id, ip) VALUE (?, ?, ?);`,
            [request_id, tokenData.user_id, crntIP]
        )
       
        await emailQueue.add("mail-job",{
            mail:tokenData.email,
            subject:`Verify Merge request with ${tokenData.provider}`,
            tempLate:"merge",
            infoObj:{
                provider:tokenData.provider,
                username:tokenData.username,
                browser:`${uAresult.browser.name} ${uAresult.os.name}`,
                city:geo?.city,
                regione:geo?.region,
                country:geo?.country,
                verify_url:`${process.env.BACKEND_URL}auth/verify/mergeToken?token=${encodeURIComponent(request_id)}`
            }
        }, {
            attempts: 3,
            backoff: {
            type: "exponential",
            delay: 5000
            },
            removeOnComplete: 100,
            removeOnFail: 50
        })
        
        // let send = await sendTheMail(
            
            
        // );

        // if (send.rejected.length === 0) {
            let authToken = jwt.sign({...tokenData, request_id},process.env.jwt_sec);
            let encryptedToken = await Encrypt(authToken);

             rspo.cookie("myMergeData",encryptedToken,{
                httpOnly:true,
                secure:true,
                sameSite:"lax",
                maxAge:6 * 60 * 1000 // 6m
            });
            return rspo.json({ pass: "Verification email queued" });
       

        
    } catch (error) {
        console.log(error.message)
        return rspo.status(400).json({err:"Unable to send verification email"})
    } finally {
        completeRequest(crntIP, crntAPI);
    }
}