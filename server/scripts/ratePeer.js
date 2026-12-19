// Second isolated Express process. Inherited credentials are limited to the fixture.
import assert from "node:assert/strict";
import { once } from "node:events";
import { loadApp } from "./sessionChecks.js";

assert(process.send && /^feed_test_[a-f0-9]{32}$/.test(process.env.mySQL_DB));
assert.equal(process.env.REDIS_HOST, "127.0.0.1");
assert(["localhost", "127.0.0.1", "::1"].includes(process.env.mySQL_host));
const { REDIS_CONFIG } = await import("../nodeServer/Controllers/src/config/redisConfig.js");
REDIS_CONFIG.password = undefined;
const { connectRedis, default: redis } = await import("../nodeServer/Controllers/src/config/redis.js");
await connectRedis();
const app = await loadApp();
const { blocks } = await import("../nodeServer/Controllers/src/limits/runtime.js");
const { database } = await import("../nodeServer/Controllers/myConnectionFile.js");
await blocks.start();
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
process.send(server.address().port);
process.once("disconnect", async () => {
    server.closeAllConnections();
    server.close();
    await redis.close();
    await database.end();
});
