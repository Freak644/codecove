import { StartupError } from "../../../lib/startupError.js";
const port = Number(process.env.REDIS_PORT ?? 3224);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new StartupError("Invalid Redis port");
export const REDIS_CONFIG = {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port,
    password: process.env.redis_sec
};