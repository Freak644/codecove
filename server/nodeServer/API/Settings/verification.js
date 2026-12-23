import { randomInt, createHash } from "node:crypto";
import bcrypt from "bcrypt";
import { database } from "../../Controllers/myConnectionFile.js";
import { engine } from "../../Controllers/src/limits/runtime.js";
import { reject } from "../../Controllers/src/limits/responses.js";
import { registrationKeys, issueCode, verifyCode } from "../../Controllers/src/limits/verification.js";
import { emailQueue } from "../../Controllers/src/queue/myQue.js";
import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";

const hash = code => createHash("sha256").update(code).digest("hex");
function keys({ session_id, user_id }, role, address) {
    return registrationKeys(`settings:${session_id}:${user_id}:${role}`, address);
}

async function account(req) {
    const [[user]] = await database.execute("SELECT email,password FROM users WHERE user_id=? AND acStatus=1", [req.authData.user_id]);
    return user;
}

export async function sendCode(req, res) {
    const user = await account(req);
    if (!user) return res.status(403).json({err:"Account unavailable."});
    const replacement = req.body.newEmail !== undefined;
    const mail = replacement ? req.body.newEmail : user.email;
    if (replacement && !isSignupEmail(mail)) return res.status(400).json({err:signupEmailError});
    if (replacement && mail.toLowerCase() === user.email.toLowerCase()) return res.status(400).json({err:"Enter a different email address."});
    const limit = await engine.destination("registration", mail.toLowerCase());
    if (limit.kind !== "allowed") return reject(res, limit);
    const otp = String(randomInt(100000, 1000000));
    const purpose = replacement ? "Confirm this new email address." : "Confirm a change to your account settings.";
    await issueCode(keys(req.authData, replacement ? "new" : "current", mail), hash(otp));
    await emailQueue.add("mail-job", {mail, subject:purpose, tempLate:"settings", infoObj:{otp, purpose}},
        {removeOnComplete:true, removeOnFail:true});
    res.json({sent:true});
}

export async function checkCode(req, role, address, code) {
    if (!/^\d{6}$/.test(code || "")) return false;
    const [status] = await verifyCode(keys(req.authData, role, address), hash(code));
    return status === "verified";
}

export async function authorized(req, res) {
    const { password, otp } = req.body;
    const user = await account(req);
    const valid = user && (password && password.length <= 256 && user.password
        ? await bcrypt.compare(password + process.env.pepper_sec, user.password)
        : await checkCode(req, "current", user.email, otp));
    if (!valid) {
        res.status(403).json({err:"Check your password or request a fresh verification code."});
        return false;
    }
    return true;
}
