// Non-exportable browser keys wrap the Wire database secret and local history.
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
export const enc = new TextEncoder(),
    dec = new TextDecoder("utf-8", { fatal: true });
export function b64(data) {
    let str = "";
    for (let i = 0; i < data.length; i += 8192) str += String.fromCharCode(...data.subarray(i, i + 8192));
    return btoa(str);
}
export const un64 = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
export const hash = async (bytes) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
const request = (r) =>
    new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
export async function vault(uid, replace = false) {
    const open = indexedDB.open("echo-mls-" + uid, 1);
    open.onupgradeneeded = () => {
        open.result.createObjectStore("device");
        open.result.createObjectStore("cache").createIndex("expiry", "expiry");
    };
    const db = await request(open);
    const store = (name = "device") => db.transaction(name, "readwrite").objectStore(name);
    const get = (key) => request(store().get(key)),
        put = (key, value) => request(store().put(value, key));
    const aes = (iv, key) => ({ name: "AES-GCM", iv, additionalData: enc.encode(key) });
    let identity = await get("identity");
    // A partial site-data reset can leave the record without its signing
    // key or wrapped database key. Never replace keys on transient I/O errors.
    if (replace || !identity?.pair?.privateKey || !identity.pair.publicKey ||
        !identity.wrapping || !identity.iv || !identity.wrapped || !identity.device) {
        const wrapping = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
            "encrypt",
            "decrypt",
        ]);
        const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
            "sign",
            "verify",
        ]);
        const device = BigInt.asUintN(64, BigInt("0x" + crypto.randomUUID().replaceAll("-", ""))).toString(
            16,
        );
        const iv = bytes(12);
        const wrapped = await crypto.subtle.encrypt(aes(iv, uid), wrapping, bytes(32));
        identity = { pair, device, wrapping, iv, wrapped, separate: true };
        await request(store().put(identity, "identity"));
    }
    const { pair, device, wrapping, iv, wrapped } = identity;
    const clean = () => {
        const cursor = store("cache").index("expiry").openCursor(IDBKeyRange.upperBound(Date.now()));
        cursor.onsuccess = () => {
            const row = cursor.result;
            if (row) {
                row.delete();
                row.continue();
            }
        };
    };
    clean();
    const interval = setInterval(clean, 60000);
    return {
        device,
        dbName: "echo_" + uid.replaceAll("-", "") + (identity.separate ? "_" + device : ""),
        close() { clearInterval(interval); db.close(); },
        pair,
        get,
        put,
        secret: new Uint8Array(await crypto.subtle.decrypt(aes(iv, uid), wrapping, wrapped)),
        async remember(key, plain, expiry, seq, accepted) {
            const iv = bytes(12);
            const data = await crypto.subtle.encrypt(
                aes(iv, JSON.stringify([key, seq, accepted, expiry])),
                wrapping,
                plain,
            );
            await request(store("cache").put({ data, iv, expiry, seq, accepted }, key));
        },
        async read(key) {
            const row = await request(store("cache").get(key));
            if (!row || row.expiry <= Date.now()) return null;
            const { seq, accepted, expiry } = row;
            return {
                seq,
                accepted,
                plain: new Uint8Array(
                    await crypto.subtle.decrypt(
                        aes(row.iv, JSON.stringify([key, seq, accepted, expiry])),
                        wrapping,
                        row.data,
                    ),
                ),
            };
        },
    };
}
