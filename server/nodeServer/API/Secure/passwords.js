import bcrypt from "bcrypt";
import { createHmac } from "node:crypto";
import { dictionary } from "@zxcvbn-ts/language-common";
import { passwordError } from "../../../shared/passwordPolicy.js";

const common = new Set(dictionary.passwords.map(word => word.normalize("NFKC").toLowerCase()));
const format = "hmac384:";

export function newPasswordError(value, { username, email } = {}) {
    const error = passwordError(value);
    if (error) return error;
    // Compare whole passwords locally. Never send a password or prefix to a third party.
    const folded = value.normalize("NFKC").trim().toLowerCase();
    const names = [username, email, email?.split("@")[0], "echonexy", "codecove"];
    if (common.has(folded) || /^(\S{1,8})\1+$/u.test(folded) ||
        names.some(name => name && folded === name.normalize("NFKC").toLowerCase()))
        return "This password is common or easy to guess. Choose a different passphrase.";
    return null;
}

function pepper() {
    if (!process.env.pepper_sec) throw new Error("Missing password pepper");
    return process.env.pepper_sec;
}

// OWASP bcrypt pre-hashing guidance. The encoded MAC fits bcrypt's 72-byte input limit.
function credential(value) {
    return createHmac("sha384", pepper()).update(value.normalize("NFC"), "utf8").digest("base64");
}

export async function hashPassword(value) {
    return format + await bcrypt.hash(credential(value), 12);
}

export async function matchesPassword(value, stored) {
    if (typeof value !== "string" || !value || typeof stored !== "string" || !stored) return false;
    if (stored.startsWith(format))
        return bcrypt.compare(credential(value), stored.slice(format.length));
    // Preserve the exact bytes used for pre-upgrade credentials.
    return bcrypt.compare(value + pepper(), stored);
}
