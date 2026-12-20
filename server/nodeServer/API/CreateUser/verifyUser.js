import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";
import {database} from '../../Controllers/myConnectionFile.js';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { destinations, verification } from "../../Controllers/src/limits/config.js";
import { engine } from "../../Controllers/src/limits/runtime.js";
import { reject, unavailable } from "../../Controllers/src/limits/responses.js";
import { registrationKeys, issueCode, verifyCode } from "../../Controllers/src/limits/verification.js";
import crypto from 'crypto';
import { emailQueue } from '../../Controllers/src/queue/myQue.js';
export const SendEmailVerify = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {username,email} = rkv.body || {};
    try {
        if (!username?.trim() || username.length > 50) {
            return rspo.status(400).json({ err: "Enter a valid username." });
        }
        if (!isSignupEmail(email)) {
            return rspo.status(400).json({ err: signupEmailError });
        }

        const decision = await engine.destination("registration", email);
        if (decision.kind !== "allowed") return reject(rspo, decision);
        let [row] = await database.query("SELECT username, email FROM users WHERE username=? OR email=?",[username,email])

        if(row.some(crntRow=>crntRow.username === username)) return rspo.status(406).send({err:`${username} is Already taken`});
        if (row.some(crntRow=>crntRow.email === email)) return rspo.status(406).send({err:`Account Exists on ${email}`});
        const otp = crypto.randomInt(100000, 1000000);
        
        await emailQueue.add("mail-job",{
            mail:email,
            subject:"Welcome To EchoNexy🎉",
            tempLate:"Wellcome",
            infoObj:{username,otp}
        },{
            attempts: 3,
            backoff: {
            type: "exponential",
            delay: 5000
            },
            removeOnComplete: 100,
            removeOnFail: 50
        })
        const hash = crypto.createHash("sha256").update(String(otp)).digest("hex");
        await issueCode(registrationKeys(rkv.sessionID, email), hash);
        rkv.session.registrationEmail = email;
        const { cost, refillPerMinute } = destinations.registration;
        rspo.status(200).send({
            pass: "Email sent",
            expiresIn: verification.seconds,
            resendAfter: Math.ceil(60 * cost / refillPerMinute),
        });
    } catch {
        return unavailable(rspo);
    } finally {
        completeRequest(crntIP, crntAPI);
    }
};

export async function verifyEmail(req, res) {
    const { username, email, inOTP } = req.body || {};
    if (!username?.trim() || !isSignupEmail(email) || !/^\d{6}$/.test(inOTP ?? "")) {
        return res.status(401).json({ err: "Unauthorized request" });
    }
    if (req.session.registrationEmail !== email) {
        return res.status(401).json({ err: "Request a verification code first" });
    }
    try {
        const hash = crypto.createHash("sha256").update(inOTP).digest("hex");
        const [status, ms] = await verifyCode(registrationKeys(req.sessionID, email), hash);
        if (status === "limited") return reject(res, { kind: status, ms });
        if (status === "expired") return res.status(400).json({ err: "OTP expired" });
        if (status !== "verified") return res.status(401).json({ err: "Invalid OTP" });
        return res.status(201).json({ pass: "OTP verified" });
    } catch {
        return unavailable(res);
    }
}
