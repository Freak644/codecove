
import "dotenv/config";
import http from "node:http";
import chalk from "chalk";
import { Server } from "socket.io";

import { once } from "node:events";
import { startupFailure, StartupError } from "./lib/startupError.js";

// Keep this accessible to your other modules.
let io;

export function getIO() {
    if (!io) {
        throw new Error("Socket.io not initialized!");
    }

    return io;
}

async function startServer() {
    let stage = "configuration";
    try {
        const port = Number(process.env.SERVER_PORT);
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new StartupError("Set SERVER_PORT to an integer between 1 and 65535.");
        }
        // Validate credentials and trusted addresses before opening listeners or workers.
        await import("./Controllers/src/limits/identity.js");
        await import("./lib/ipReader.js");
        const { mailKeys } = await import("./Controllers/src/config/mailKeys.js");
        mailKeys();
        const { factorKey } = await import("./API/TwoFactor/crypto.js");
        factorKey();
        stage = "Redis connection";
        const { default: redis, connectRedis } = await import("./Controllers/src/config/redis.js");
        await connectRedis();

        stage = "application and MySQL initialization";
        const [
            { default: myApp },
            { default: initSockets, subscribeRevocations }
        ] = await Promise.all([
            import("./Controllers/src/myApp.js"),
            import("./socketIO/index.js")
        ]);

        const { blocks } = await import("./Controllers/src/limits/runtime.js");
        const { startMetrics } = await import("./Controllers/src/limits/metrics.js");
        stage = "account block recovery";
        await blocks.start();
        startMetrics();

        stage = "background worker initialization";
        await import("./Controllers/src/workers/workerStarter.js");

        stage = "HTTP and Socket.IO configuration";
        const myServer = http.createServer(myApp);

        // 5. Initialize Socket.IO
        const allowedOrigins = new Set(
            (process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "").split(",")
                .map(value => value.trim()).filter(Boolean).map(value => new URL(value).origin)
        );
        io = new Server(myServer, {
            path: "/socket.io",
            allowRequest(req, callback) {
                const origin = req.headers.origin;
                callback(null, !origin || allowedOrigins.has(origin));
            }
        });

        initSockets(io);
        stage = "session revocation subscription";
        await subscribeRevocations(io, redis);
        stage = "notification delivery";
        const { startNotifications } = await import("./Controllers/src/workers/notificationWorker.js");
        await startNotifications(io, redis);

        stage = "HTTP listener startup";
        myServer.listen(port, "127.0.0.1");
        await once(myServer, "listening");
        console.log(chalk.bgGreenBright.yellow.bold(`Server running on ${port}`));
    } catch (error) {
        console.error(chalk.red(startupFailure(stage, error)));
        process.exit(1);
    }
}

startServer();
