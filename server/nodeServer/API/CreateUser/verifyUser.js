import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";
import {database} from '../../Controllers/myConnectionFile.js';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { destinations, verification } from "../../Controllers/src/limits/config.js";
import { engine } from "../../Controllers/src/limits/runtime.js";
import { reject, unavailable } from "../../Controllers/src/limits/responses.js";
import { enrollment, signupKeys } from "./eligibility.js";
import { ageError } from "../../../shared/age.js";
import { issueEmailCode, verifyCode } from "../../Controllers/src/limits/verification.js";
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

        const record = rkv.body.age === undefined ? rkv.session.enrollment : enrollment(email, username, rkv.body.age);
        if (!record || record.provider || record.username !== username || record.email !== email ||
            (rkv.body.age === undefined && record.guardian)) return rspo.status(400).json({err:ageError});
        const decision = await engine.destination("registration", email);
        if (decision.kind !== "allowed") return reject(rspo, decision);
        let [row] = await database.query("SELECT username, email FROM users WHERE username=? OR email=?",[username,email])

        if(row.some(crntRow=>crntRow.username === username)) return rspo.status(406).send({err:`${username} is Already taken`});
        if (row.some(crntRow=>crntRow.email === email)) return rspo.status(406).send({err:`Account Exists on ${email}`});
        await issueEmailCode(signupKeys(rkv,record), {
            mail:email, subject:"Welcome To EchoNexy🎉", tempLate:"Wellcome", infoObj:{username}
        }, emailQueue);
        rkv.session.enrollment = record;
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
    const record = req.session.enrollment;
    if (!record || record.provider || record.email !== email || record.username !== username) {
        return res.status(401).json({ err: "Request a verification code first" });
    }
    try {
        const [status, ms] = await verifyCode(signupKeys(req,record), inOTP);
        if (status === "limited") return reject(res, { kind: status, ms });
        if (status === "expired") return res.status(400).json({ err: "OTP expired" });
        if (status !== "verified") return res.status(401).json({ err: "Invalid OTP" });
        return res.status(201).json({ pass: "OTP verified", guardianRequired:record.band==="teen" });
    } catch {
        return unavailable(res);
    }
}
