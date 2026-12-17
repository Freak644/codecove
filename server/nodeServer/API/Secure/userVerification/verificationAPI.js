import { tokenDigest } from "../recoveryTokens.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { changePassword } from "../changePassword.js";

export async function verification(req, res) {
    const { Username, Email, token } = req.body || {};
    if (typeof token !== "string" || !/^[\w-]{32}$/.test(token) || typeof Username !== "string" || typeof Email !== "string") {
        return res.status(400).json({ err: "Invalid recovery request" });
    }
    try {
        const [rows] = await database.execute(
            `SELECT username, email FROM validationToken WHERE token_hash = ?
             AND session_id = '' AND isUsed = 0 AND expires_at > CURRENT_TIMESTAMP`,
            [tokenDigest(token)]
        );
        if (rows[0]?.username !== Username || rows[0]?.email !== Email) {
            return res.status(401).json({ err: "Invalid or expired recovery request" });
        }
        req.session.verifiedResetHash = tokenDigest(token);
        return res.json({ pass: "User verified!" });
    } catch {
        return res.status(500).json({ err: "Server side error" });
    }
}

export function resetPassword(req, res) {
    const { pass, conPass, token } = req.body || {};
    if (pass !== conPass) return res.status(400).json({ err: "Passwords do not match" });
    return changePassword(req, res, "recovery", pass, token);
}
