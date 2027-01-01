import { request } from "node:http";
import { createHmac } from "node:crypto";

export function exchange(path, body, uid, scope, ip) {
    const socketPath = process.env.SAFETY_SOCKET,
        key = process.env.SAFETY_SERVICE_KEY;
    if (!socketPath?.startsWith("/") || !/^[a-f0-9]{64}$/.test(key || ""))
        throw new Error("Service unavailable");
    return new Promise((resolve, reject) => {
        const call = request(
            {
                socketPath,
                path,
                method: "POST",
                signal: AbortSignal.timeout(5000),
                headers: {
                    authorization: "Bearer " + key,
                    "content-type": "application/json",
                    "x-subject": uid,
                    "x-session-scope": scope,
                    "x-network-digest": createHmac("sha256", key)
                        .update(String(ip))
                        .digest("hex"),
                },
            },
            (res) => {
                let data = "";
                res.on("error", reject);
                res.on("data", (chunk) => {
                    data += chunk;
                    if (data.length > 160000)
                        res.destroy(new Error("Response too large"));
                });
                res.setEncoding("utf8");
                res.on("end", () => {
                    if (res.statusCode !== 200)
                        return reject(
                            Object.assign(new Error("Request not accepted"), {
                                status: res.statusCode,
                            }),
                        );
                    try {
                        resolve(JSON.parse(data));
                    } catch (error) {
                        reject(error);
                    }
                });
            },
        );
        call.on("error", reject);
        call.end(JSON.stringify(body));
    });
}
