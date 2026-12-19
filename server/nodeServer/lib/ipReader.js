import { StartupError } from "./startupError.js";
import { isIP } from "node:net";

export function normalizeIP(value) {
    if (isIP(value) === 4) return value;
    if (isIP(value) !== 6 || value.includes("%")) return null;
    const canonical = new URL("http://[" + value + "]/").hostname.slice(1, -1);
    if (canonical.startsWith("::ffff:")) {
        return canonical.slice(7).split(":").flatMap(part => {
            const word = parseInt(part, 16);
            return [word >> 8, word & 255];
        }).join(".");
    }
    return canonical;
}

const proxies = (process.env.TRUSTED_PROXY_IPS || "").split(",").map(x => x.trim()).filter(Boolean);
if (proxies.some(ip => !normalizeIP(ip)) || (process.env.NODE_ENV === "production" && !proxies.length)) {
    throw new StartupError("Configure TRUSTED_PROXY_IPS with exact reverse proxy addresses");
}
const trusted = new Set(proxies.map(normalizeIP));
export function trustProxy(address, index) {
    return index === 0 && trusted.has(normalizeIP(address));
}

export function resolveIP(req) {
    const peer = req.socket.remoteAddress;
    const forwarded = req.headers["x-forwarded-for"];
    if (trustProxy(peer, 0) && typeof forwarded === "string") return normalizeIP(forwarded);
    if (process.env.NODE_ENV === "production") return null;
    return normalizeIP(peer);
}

export function attachIP(req, res, next) {
    req.userIp = resolveIP(req);
    if (!req.userIp) return res.status(400).json({ err: "Invalid client address." });
    next();
}
