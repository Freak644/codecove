import { createClient } from "redis";
import {REDIS_CONFIG} from './redisConfig.js';
import chalk from 'chalk';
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

redis.on("error", (err) => {
  console.error("Redis connection error", err.code ?? err.name);
});

export async function connectRedis() {
  if (!redis.isOpen) {
    await redis.connect();
    console.log(chalk.bgBlack.greenBright("✅ Redis connected"));
  }
}

export default redis;