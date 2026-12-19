import { createClient } from "redis";
import {REDIS_CONFIG} from './redisConfig.js';
import chalk from 'chalk';
import { count } from '../limits/metrics.js';
const redis = createClient({
    socket: {
        host: REDIS_CONFIG.host,
        port: REDIS_CONFIG.port,
        connectTimeout: 5000,
    },
    // Bound queued work and fail disconnected requests instead of replaying them later.
    disableOfflineQueue: true,
    commandsQueueMaxLength: 4096,
    commandOptions: { timeout: 2000 },
    password: REDIS_CONFIG.password,
});

let lastWarning = 0;
redis.on("error", () => {
    count("redis_connection_errors");
    if (redis.isOpen && Date.now() - lastWarning > 30000) {
        lastWarning = Date.now();
        console.warn(JSON.stringify({ event: "redis_connection_error" }));
    }
});

export async function connectRedis() {
  if (!redis.isOpen) {
    await redis.connect();
    console.log(chalk.bgBlack.greenBright("✅ Redis connected"));
  }
}

export default redis;