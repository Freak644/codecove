import { SignJWT, exportJWK } from "jose";
import { vault, enc, dec, b64, un64, hash } from "./vault";
import { chat } from "./chatApi";

export const randomId = () => crypto.randomUUID().replaceAll("-", "");
const workerLifetime = new AbortController();
export const workerStopped = workerLifetime.signal;
let runtime,
    startup,
    enrollment,
    account,
    queue = Promise.resolve();
export function exclusive(fn) {
    const work = queue.then(fn);
    queue = work.catch(() => {});
    return work;
}
const requireValid = (test) => {
    if (!test) throw Error("Device verification failed");
};
const wireName = (m) => m.uid + ":" + m.device + "@echonexy.local";
const label = async (id) => dec.decode(await id.copyBytes());
async function init(uid) {
    runtime ??= import("@wireapp/core-crypto").then(async (W) => {
        await W.initWasmModule({ onFatal: async () => workerLifetime.abort() });
        return W;
    });
    const W = await runtime;
    const local = await vault(uid);
    const { device, pair, secret } = local;
    const db = await W.Database.open("echo_" + uid.replaceAll("-", ""), await W.DatabaseKey.create(secret));
    secret.fill(0);
    const cc = await W.CoreCrypto.new(db);
    const tx = (fn) => cc.transaction(fn);
    const id = await W.ClientId.create(
        await W.Uuid.create(uid),
        await W.DeviceId.create(BigInt("0x" + device)),
        "echonexy.local",
    );
    let bundle;
    await tx((ctx) =>
        ctx.mlsInit(id, {
            sendCommitBundle: async (b) => {
                bundle = b;
            },
            prepareForTransport: async () => {
                throw Error("History sharing disabled");
            },
        }),
    );
    let [ref] = await cc.findCredentials({ clientId: id });
    if (!ref) {
        const cred = await W.Credential.basic(1, id);
        ref = await tx((ctx) => ctx.addCredential(cred));
    }
    const group = (gid) => W.ConversationId.create(enc.encode(gid));
    const self = await group("identity-" + device);
    if (!(await cc.conversationExists(self))) await tx((ctx) => ctx.createConversation(self, ref));
    const [{ thumbprint: thumb }] = await cc.getDeviceIdentities(self, [id]);
    async function replenish() {
        const { count } = await chat("devices/packages", { items: [] });
        if (count >= 6) return;
        const items = [];
        for (let i = 0; i < 4; i++)
            items.push(b64(await (await tx((c) => c.generateKeyPackage(ref))).serialize()));
        await chat("devices/packages", { items });
    }
    async function verify(cid, members) {
        const ids = await cc.getClientIds(cid);
        const identities = await cc.getDeviceIdentities(cid, ids);
        requireValid(ids.length === members.length && identities.length === members.length);
        for (const item of identities) {
            const name = await label(item.clientId);
            requireValid(members.some((m) => wireName(m) === name && m.thumb === item.thumbprint));
        }
    }
    async function join(record) {
        const cid = await group(record._id);
        if (!(await cc.conversationExists(cid))) {
            const welcome = await W.Welcome.create(un64(record.welcome));
            await tx(async (ctx) => {
                const joined = await ctx.processWelcomeMessage(welcome);
                requireValid((await label(joined)) === record._id);
            });
            await replenish();
        }
        await verify(cid, record.members);
        return cid;
    }
    async function establish(room) {
        const path = "rooms/" + room.id + "/keys";
        const { epoch } = room;
        const record = await chat(path, { epoch });
        await trust(room.id, record.members);
        if (record._id) return { cid: await join(record), gid: record._id };
        const gid = randomId(),
            cid = await group(gid);
        const packages = await Promise.all(record.packages.map((x) => W.KeyPackage.create(un64(x))));
        await tx((c) => c.createConversation(cid, ref));
        bundle = null;
        if (packages.length) await tx((c) => c.addClientsToConversation(cid, packages));
        const welcome = packages.length ? await bundle.welcome.serialize() : null;
        await verify(cid, record.members);
        if (welcome?.length > 5000) {
            const parts = Math.ceil(welcome.length / 4500);
            for (let index = 0; index < parts; index++) {
                await chat("rooms/" + room.id + "/welcome", {
                    epoch,
                    gid,
                    index,
                    data: b64(welcome.slice(index * 4500, (index + 1) * 4500)),
                });
            }
            await chat(path, { epoch, gid, parts });
        } else await chat(path, { epoch, gid, welcome: welcome ? b64(welcome) : null });
        return { cid, gid };
    }
    async function trust(rid, members, confirm = false) {
        const key = "pins:" + rid;
        const pins = await local.get(key);
        if (!confirm && pins && members.some((m) => !pins.includes(wireName(m) + ":" + m.thumb)))
            throw Error("New device. Compare fingerprints in conversation details before continuing.");
        if (confirm || !pins)
            await local.put(
                key,
                members.map((m) => wireName(m) + ":" + m.thumb),
            );
    }
    // Keep only the last open room. The server still validates epoch and policy
    // in the same transaction as each append.
    let current;
    async function encrypt(room, kind, content, poll = null) {
        if (current?.room !== room.id || current.epoch !== room.epoch)
            current = { room: room.id, epoch: room.epoch, ...(await establish(room)) };
        const { cid, gid } = current;
        const { epoch, version, timer } = room;
        const header = {
            v: 1,
            client_id: randomId(),
            uid,
            device,
            room: room.id,
            gid,
            kind,
            epoch,
            version,
            timer,
            poll,
        };
        const plain = enc.encode(JSON.stringify({ header, content }));
        const frame = await tx((c) => c.encryptMessage(cid, plain));
        const digest = await hash(frame);
        await local.remember(digest, plain, Date.now() + 300000);
        return { header, frame, digest };
    }
    async function decrypt(row, record) {
        requireValid(record.room === row.room && record.epoch === row.epoch && row.gid === record._id);
        const frame = un64(row.frame),
            key = await hash(frame);
        const cached = await local.read(key);
        if (cached?.seq) requireValid(cached.seq === row.seq && cached.accepted === row.accepted_at);
        let plain = cached?.plain;
        if (!plain) {
            await trust(row.room, record.members);
            const cid = await join(record);
            const result = await tx((c) => c.decryptMessage(cid, frame));
            requireValid(result.tag === "ApplicationMessage");
            const sender = record.members.find((m) => m.uid === row.uid && m.device === row.device);
            requireValid(
                sender &&
                    sender.thumb === result.inner.identity.thumbprint &&
                    (await label(result.inner.senderClientId)) === wireName(sender),
            );
            plain = result.inner.plaintext;
        }
        const { header, content } = JSON.parse(dec.decode(plain));
        requireValid(
            header.v === 1 &&
                [
                    "uid",
                    "device",
                    "client_id",
                    "room",
                    "gid",
                    "kind",
                    "epoch",
                    "version",
                    "timer",
                    "poll",
                ].every((k) => header[k] === row[k]),
        );
        const expiry = row.expires_at ? Date.parse(row.expires_at) : undefined;
        requireValid(
            (!expiry || expiry > Date.now()) &&
                (!row.timer || expiry <= Date.parse(row.accepted_at) + row.timer * 3600000),
        );
        if (!cached?.seq) await local.remember(key, plain, expiry, row.seq, row.accepted_at);
        return content;
    }
    let refreshTimer;
    async function activate() {
        if (refreshTimer) return;
        await replenish();
        refreshTimer = setInterval(() => {
            if (!document.hidden) exclusive(replenish).catch(() => {});
        }, 3600000);
    }
    // Keep one local keystore and tab lock. Each registration retry needs a fresh proof.
    return async function register() {
        const { nonce, uid: subject } = await chat("devices/challenge");
        requireValid(subject === uid);
        const { x, y, kty, crv } = await exportJWK(pair.publicKey);
        const token = await new SignJWT({ device, thumb })
            .setSubject(uid)
            .setAudience("echonexy-device")
            .setJti(nonce)
            .setIssuedAt()
            .setExpirationTime("45s")
            .setProtectedHeader({ alg: "ES256", jwk: { x, y, kty, crv } })
            .sign(pair.privateKey);
        const registration = await chat("devices", { token });
        if (registration.state === "active") await activate();
        return { uid, device, thumb, state: registration.state, encrypt, decrypt, trust, replenish, activate };
    };
}
export function boot(uid) {
    if (account && account !== uid) throw Error("Reload chat after changing accounts");
    account = uid;
    if (!navigator.locks || !navigator.storage?.getDirectory || !WebAssembly.Suspending)
        throw Error("This browser lacks required secure storage or WebAssembly support.");
    startup ??= new Promise((resolve, reject) => {
        navigator.locks
            .request("echo-mls-" + uid, { ifAvailable: true }, async (lock) => {
                if (!lock) throw Error("Chat keys are in use in another tab. Close it and reload.");
                resolve(await init(uid));
                await new Promise(() => {});
            })
            .catch(reject);
    });
    // Only coalesce concurrent callers. A later mount may have a different
    // login session, a restored keystore, or a revoked device.
    enrollment ??= startup.then(register => exclusive(register)).finally(() => {
        enrollment = undefined;
    });
    return enrollment;
}
