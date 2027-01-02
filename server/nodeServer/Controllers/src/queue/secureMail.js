import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { mailKeys } from "../config/mailKeys.js";
import { verification } from "../limits/config.js";

export const otpTemplates = new Set(["Wellcome","settings"]);
// Delivery deadlines do not change a security link's own validation rules.
const linkLifetime = new Map([["guardian",900],["forgot",600],["merge",300],["Login",600],["password",600]]);
const slotPattern = /^enx:registration:\{[0-9a-f]{64}\}:delivery$/;
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function aad({ref,slot,tempLate,expires}) {
    return Buffer.from(JSON.stringify(["echonexy-mail-v1",ref,slot,tempLate,expires]));
}

export function validTicket(ticket) {
    if (!ticket || Object.keys(ticket).length !== 4 || typeof ticket.ref !== "string" || !idPattern.test(ticket.ref) ||
        !Number.isSafeInteger(ticket.expires) || typeof ticket.slot !== "string") return false;
    return otpTemplates.has(ticket.tempLate) ? slotPattern.test(ticket.slot) :
        linkLifetime.has(ticket.tempLate) && ticket.slot === "enx:mail:" + ticket.ref;
}

// BullMQ only receives the ticket. A separate Redis key expires even when
// every worker is offline. The ticket cannot be substituted across deliveries.
export function sealMail(message, deliverySlot) {
    const {tempLate} = message;
    const ref = randomUUID();
    const seconds = otpTemplates.has(tempLate) ? verification.seconds : linkLifetime.get(tempLate);
    if (!seconds) throw new Error("Unsupported mail template");
    const ticket = {ref,slot:deliverySlot || "enx:mail:"+ref,tempLate,expires:Date.now()+seconds*1000};
    if (!validTicket(ticket)) throw new Error("Invalid mail scope");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm",mailKeys().mail,iv);
    cipher.setAAD(aad(ticket));
    const payload = Buffer.concat([iv,cipher.update(JSON.stringify(message),"utf8"),cipher.final(),cipher.getAuthTag()]);
    return {ticket, sealed:ref+"."+payload.toString("base64")};
}

export function openMail(ticket, stored) {
    if (!validTicket(ticket)) throw new Error("Invalid mail ticket");
    const prefix = ticket.ref + ".";
    if (!stored || !stored.startsWith(prefix) || ticket.expires <= Date.now()) return null;
    const data = Buffer.from(stored.slice(prefix.length),"base64");
    const decipher = createDecipheriv("aes-256-gcm",mailKeys().mail,data.subarray(0,12),{authTagLength:16});
    decipher.setAAD(aad(ticket));
    decipher.setAuthTag(data.subarray(-16));
    const message = JSON.parse(Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]).toString("utf8"));
    if (message.tempLate !== ticket.tempLate) throw new Error("Invalid mail template");
    return message;
}

// A late retry, enqueue error or SMTP acknowledgment must never delete a resend.
export const releaseDelivery = `
local value = redis.call('GET',KEYS[1])
if value and string.sub(value,1,string.len(ARGV[1])) == ARGV[1] then
    redis.call('DEL',KEYS[1])
    if KEYS[2] then redis.call('DEL',KEYS[2]) end
    return 1
end
return 0`;

export function releaseMail(connection, ticket, failed=false) {
    const keys = [ticket.slot];
    if (failed && otpTemplates.has(ticket.tempLate)) keys.push(ticket.slot.replace(/delivery$/, "code"));
    return connection.eval(releaseDelivery,keys.length,...keys,ticket.ref+".");
}
