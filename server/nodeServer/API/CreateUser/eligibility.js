import { randomBytes, createHash } from "node:crypto";
import { ageBand } from "../../../shared/age.js";
import redis from "../../Controllers/src/config/redis.js";
import { registrationKeys } from "../../Controllers/src/limits/verification.js";
import { emailQueue } from "../../Controllers/src/queue/myQue.js";
import { engine } from "../../Controllers/src/limits/runtime.js";
import { reject } from "../../Controllers/src/limits/responses.js";

const lifetime = 900;
const tokenKey = (secret) => "enx:guardian:" + createHash("sha256").update(secret).digest("hex");
const expired = "Registration expired. Please start again.";
export function enrollment(email, username, age, provider = false) {
    const band = ageBand(age);
    if (!["teen", "adult"].includes(band)) return null;
    return { email, username, band, provider, nonce: randomBytes(24).toString("hex") };
}

export function signupKeys(req, record) {
    return registrationKeys(req.sessionID + ":" + record.nonce, record.email);
}

export function validApproval(record) {
    return (
        record?.band === "adult" ||
        (record?.band === "teen" && Number.isSafeInteger(record.approvedAt) && record.approvedAt > 0)
    );
}

export async function saveEligibility(connection, uid, record) {
    if (!validApproval(record)) throw Error("Missing eligibility");
    await connection.execute(
        "INSERT INTO account_eligibility(user_id,age_band,guardian_approved_at,policy_version) VALUES(?,?,?,1)",
        [uid, record.band, record.band === "teen" ? new Date(record.approvedAt) : null],
    );
}

function mailbox(value) {
    const [name, host] = value.toLowerCase().split("@");
    const local = name.split("+")[0];
    return ["googlemail.com", "gmail.com"].includes(host)
        ? local.replaceAll(".", "") + "@gmail.com"
        : local + "@" + host;
}

export async function sendGuardian(req, res) {
    const record = req.session.enrollment;
    const email = req.body.guardian.trim();
    if (record?.band !== "teen") return res.status(403).json({ err: expired });
    if (
        email.length > 254 ||
        !/^[a-z\d][\w.%+-]{0,63}@[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}$/i.test(email) ||
        mailbox(email) === mailbox(record.email)
    )
        return res.status(400).json({ err: "Use a separate parent or guardian email." });
    const [, proof] = signupKeys(req, record);
    if (!(await redis.exists(proof))) return res.status(403).json({ err: expired });
    if (record.guardian)
        return res.status(409).json({ err: "Approval was already requested. Check the original email." });
    const decision = await engine.destination("registration", mailbox(email));
    if (decision.kind !== "allowed") return reject(res, decision);
    const secret = randomBytes(32).toString("base64url");
    const key = tokenKey(secret);
    // Only one recipient per verified signup, including across concurrent requests.
    const lock = "enx:guardian-send:" + record.nonce;
    if (!(await redis.set(lock, "1", { NX: true, EX: lifetime })))
        return res.status(409).json({ err: "Approval already requested." });
    const ttl = record.provider ? await redis.ttl(proof) : lifetime;
    if (ttl <= 0) return res.status(403).json({ err: expired });
    if (!record.provider && !(await redis.expire(proof, ttl))) return res.status(403).json({ err: expired });
    await redis.set(key, "pending", { EX: ttl });
    try {
        const url = new URL("/guardian", process.env.FRONTEND_URL);
        url.hash = secret;
        await emailQueue.add("mail-job", {
            mail: email,
            subject: "Review an EchoNexy registration",
            tempLate: "guardian",
            infoObj: { url: url.href, username: record.username },
        });
    } catch (error) {
        await redis.del([key, lock]);
        throw error;
    }
    record.guardian = key;
    res.json({ pass: true });
}

export async function decideGuardian(req, res) {
    const { token, decision } = req.body;
    if (!/^[\w-]{43}$/.test(token) || !["approve", "decline"].includes(decision))
        return res.status(400).json({ err: "Invalid decision." });
    const value = decision === "approve" ? String(Date.now()) : "declined";
    const saved = await redis.eval(
        `if redis.call('GET',KEYS[1])~='pending' then return 0 end
        redis.call('SET',KEYS[1],ARGV[1],'KEEPTTL')
        return 1`,
        { keys: [tokenKey(token)], arguments: [value] },
    );
    if (!saved) return res.status(410).json({ err: "This request expired or has already been answered." });
    res.json({ pass: true });
}

export async function guardianStatus(req, res) {
    const key = req.session.enrollment?.guardian;
    const value = key && (await redis.get(key));
    if (!value) return res.status(410).json({ err: expired });
    if (value === "declined")
        return res.status(403).json({ err: "Your parent or guardian declined this request." });
    res.set("Cache-Control", "private, no-store").json({
        approved: Number.isSafeInteger(Number(value)) && Number(value) > 0,
    });
}

export async function eligibility(req, email, username, provider = false) {
    const record = req.session.enrollment;
    if (!record || record.provider !== provider || record.email !== email || record.username !== username)
        return null;
    const [, proof] = signupKeys(req, record);
    if (!(await redis.exists(proof))) return null;
    const approvedAt = record.guardian ? Number(await redis.get(record.guardian)) : null;
    return validApproval({ ...record, approvedAt }) ? { band: record.band, approvedAt, proof } : null;
}
