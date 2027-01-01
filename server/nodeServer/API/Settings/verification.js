import { matchesPassword } from "../Secure/passwords.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { engine } from "../../Controllers/src/limits/runtime.js";
import { reject, unavailable } from "../../Controllers/src/limits/responses.js";
import { registrationKeys, issueEmailCode, verifyCode } from "../../Controllers/src/limits/verification.js";
import { emailQueue } from "../../Controllers/src/queue/myQue.js";
import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";

function keys({ session_id, user_id }, role, address) {
    return registrationKeys(`settings:${session_id}:${user_id}:${role}`, address);
}

async function account(req) {
    const [[user]] = await database.execute("SELECT email,password FROM users WHERE user_id=? AND acStatus=1", [req.authData.user_id]);
    return user;
}

export async function sendCode(req, res) {
    if(req.authData.limited && req.body.newEmail) return res.sendStatus(403);
    const user = await account(req);
    if (!user) return res.status(403).json({err:"Account unavailable."});
    const replacement = req.body.newEmail !== undefined;
    const mail = replacement ? req.body.newEmail : user.email;
    if (replacement && !isSignupEmail(mail)) return res.status(400).json({err:signupEmailError});
    if (replacement && mail.toLowerCase() === user.email.toLowerCase()) return res.status(400).json({err:"Enter a different email address."});
    const limit = await engine.destination("registration", mail.toLowerCase());
    if (limit.kind !== "allowed") return reject(res, limit);
    const purpose = replacement ? "Confirm this new email address." : "Confirm a change to your account settings.";
    try {
        await issueEmailCode(keys(req.authData, replacement ? "new" : "current", mail),
            {mail, subject:purpose, tempLate:"settings", infoObj:{purpose}},emailQueue);
    } catch {
        return unavailable(res);
    }
    res.json({sent:true});
}

export async function checkCode(req, role, address, code) {
    if (!/^\d{6}$/.test(code || "")) return false;
    const [status] = await verifyCode(keys(req.authData, role, address), code, "settings");
    return status === "verified";
}

export async function verifiedAccount(req, res) {
    const { password, otp } = req.body;
    const user = await account(req);
    const valid = user && (password && password.length <= 256 && user.password
        ? await matchesPassword(password, user.password)
        : await checkCode(req, "current", user.email, otp));
    if (!valid) {
        res.status(403).json({err:"Check your password or request a fresh verification code."});
        return false;
    }
    return user;
}

export async function authorized(req,res) {
    return Boolean(await verifiedAccount(req,res));
}
