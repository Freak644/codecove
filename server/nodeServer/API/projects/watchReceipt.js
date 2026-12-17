import { createHmac, timingSafeEqual } from "node:crypto";

function signature(session, postId, openedAt) {
    return createHmac("sha256", process.env.jwt_sec)
        .update(JSON.stringify(["project-watch", session.user_id, session.session_id, postId, openedAt]))
        .digest("base64url");
}

export function issueWatchReceipt(session, postId, openedAt = Date.now()) {
    return String(openedAt) + "." + signature(session, postId, openedAt);
}

export function eligibleProjectWatch(receipt, session, postId, now = Date.now()) {
    if (typeof receipt !== "string" || !/^\d{13}\.[\w-]{43}$/.test(receipt)) return false;
    const [timestamp, proof] = receipt.split(".");
    const openedAt = Number(timestamp);
    return now - openedAt >= 10000 &&
        timingSafeEqual(Buffer.from(proof), Buffer.from(signature(session, postId, openedAt)));
}
