import assert from "node:assert/strict";
import { api, signAccess, verifyAccess } from "../nodeServer/API/Login/accessTokens.js";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const timeout = () => ({ signal: AbortSignal.timeout(10000) });

export function pythonBridge(jar) {
    const child = spawn(process.env.TEST_PYTHON || ".venv/bin/python", ["-m", "tests.rate_bridge"], {
        cwd: new URL("../pythonServer/", import.meta.url), stdio: ["pipe", "pipe", "inherit"],
        env: { ...process.env, AUTH_REDIS_URL: "redis://127.0.0.1:" + process.env.REDIS_PORT,
            CHAT_ALLOWED_ORIGINS: "https://client.test", MONGO_HOST: "127.0.0.1", MONGO_PORT: "1",
            MONGO_USERNAME: "test", MONGO_PASSWORD: "test", MONGO_DATABASE: "test" }
    });
    const output = createInterface({ input: child.stdout });

    return {
        async ready() {
            const { claims } = await verifyAccess(decodeURIComponent(jar.myAuthToken), api);
            const invalid = [];
            for (const key of ["device_id", "user_id", "session_id"]) {
                const row = { ...claims, expires_at: claims.exp, [key]: "mismatch" };
                invalid.push(encodeURIComponent((await signAccess(row)).cookie));
            }
            child.stdin.write(JSON.stringify({ token: jar.myAuthToken, invalid }) + "\n");
            assert.equal((await once(output, "line", timeout()))[0], "READY");
        },
        async check(action) {
            child.stdin.end(action + "\n");
            assert.equal((await once(output, "line", timeout()))[0], "PASS");
        },
        stop() { child.kill(); },
    };
}
