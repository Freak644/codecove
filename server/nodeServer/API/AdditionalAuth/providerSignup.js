import { randomUUID } from "node:crypto";
import { Encrypt, Decrypt } from "../../utils/Encryption.js";
import redis from "../../Controllers/src/config/redis.js";
import { NewOAuthAc, OAuthLogin } from "./handleOAuth.js";
import { eligibility, enrollment, signupKeys } from "../CreateUser/eligibility.js";
import { ageError } from "../../../shared/age.js";
import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";

const restart = "Registration expired. Sign in with your provider again.";

export async function beginProvider(req, res, data) {
    if (!isSignupEmail(data.email))
        return res.redirect(
            new URL("/?err=" + encodeURIComponent(signupEmailError), process.env.FRONTEND_URL).href,
        );
    const id = randomUUID();
    const username = data.username || data.email.split("@")[0];
    await redis.set(
        "enx:signup:" + id,
        await Encrypt(JSON.stringify({ ...data, username }), "signup:" + req.sessionID),
        { EX: 900 },
    );
    req.session.providerSignup = { id, email: data.email, username };
    delete req.session.enrollment;
    return res.redirect(new URL("/complete-signup", process.env.FRONTEND_URL).href);
}

export async function providerAge(req, res) {
    const data = req.session.providerSignup;
    if (!data) return res.status(410).json({ err: restart });
    const record = enrollment(data.email, data.username, req.body.age, true);
    if (!record) return res.status(400).json({ err: ageError });
    const started = await redis.set("enx:signup-band:" + data.id, record.band, { NX: true, EX: 900 });
    if (!started) return res.status(409).json({ err: restart });
    const ttl = await redis.ttl("enx:signup:" + data.id);
    if (ttl <= 0) return res.status(410).json({ err: restart });
    record.id = data.id;
    await redis.set(signupKeys(req, record)[1], "1", { EX: ttl });
    req.session.enrollment = record;
    res.json({ guardianRequired: record.band === "teen" });
}

export async function finishProvider(req, res) {
    const data = req.session.providerSignup;
    if (!data || data.id !== req.session.enrollment?.id) return res.status(410).json({ err: restart });
    const approval = await eligibility(req, data.email, data.username, true);
    if (!approval || !(await redis.getDel(approval.proof)))
        return res.status(403).json({ err: "Complete age and guardian verification." });
    const token = await redis.getDel("enx:signup:" + data.id);
    if (!token) return res.status(410).json({ err: restart });
    const profile = JSON.parse(await Decrypt(token, "signup:" + req.sessionID));
    delete req.session.providerSignup;
    delete req.session.enrollment;
    const account = await NewOAuthAc(profile, undefined, approval);
    if (account.err) return res.status(account.code || 409).json({ err: account.err });
    const pending = await OAuthLogin(req, res, account);
    if (pending?.twoFactorRequired) return res.status(202).json(pending);
    res.json({ pass: true });
}
