import { database } from "../Controllers/myConnectionFile.js";
import cookieParser from "cookie-parser";
import { activeSession } from "../API/Login/activeSession.js";
import { recentlyCached } from "../API/Login/sessionStore.js";
import { nowSeconds } from "../API/Login/accessTokens.js";
import { resolveIP } from "../lib/ipReader.js";
import { engine } from "../Controllers/src/limits/runtime.js";
import { rejection } from "../Controllers/src/limits/responses.js";
import { changeBioSocket } from "./userProfileSocket.js";

function failure(decision) {
    const error = new Error("Connection restricted");
    error.data = decision ? rejection(decision) : { code: "AUTH_SERVICE_UNAVAILABLE", retryAfter: 2 };
    return error;
}

export default function initSockets(io) {
    io.engine.use(cookieParser());
    io.use(async (socket, next) => {
        try {
            const ip = resolveIP(socket.request);
            const network = await engine.network(ip, "network");
            if (network.kind !== "allowed") return next(failure(network));
            const session = await activeSession(socket.request.cookies?.myAuthToken);
            if (!session) {
                const anon = await engine.network(ip, "anonymous");
                return next(anon.kind === "allowed" ? new Error("Unauthorized") : failure(anon));
            }
            const decision = await engine.account(session, "socket");
            if (decision.kind !== "allowed") return next(failure(decision));
            socket.data.session = session;
            next();
        } catch {
            next(failure());
        }
    });

    io.on("connection", socket => {
        const identity = socket.data.session;
        const { user_id, session_id, exp } = identity;
        socket.join(`user_${user_id}`);
        socket.join(`session_${session_id}`);
        const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
        socket.once("disconnect", () => {
            clearTimeout(expiry);
            database.execute("UPDATE user_sessions SET last_seen_at=CURRENT_TIMESTAMP WHERE session_id=?", [session_id])
                .catch(() => console.warn("Unable to update last seen time"));
        });
        // Recheck every inbound action even if a disconnect notification was missed.
        socket.use(async (_packet, next) => {
            try {
                if (exp <= nowSeconds() || !await recentlyCached(identity)) return socket.disconnect(true);
                const decision = await engine.account(identity, "event");
                if (decision.kind !== "allowed") {
                    socket.emit("restricted", rejection(decision));
                    return socket.disconnect(true);
                }
                if (socket.connected) next();
            } catch {
                socket.disconnect(true);
            }
        });
        changeBioSocket(socket);
    });
}

export async function subscribeRevocations(io, redis) {
    const subscriber = redis.duplicate();
    subscriber.on("error", () => console.warn("Session revocation subscription interrupted"));
    await subscriber.connect();
    await subscriber.subscribe("auth:revoked", sid => {
        io.local.in("session_" + sid).disconnectSockets(true);
    });
    await subscriber.subscribe("content:changed", id => {
        if (/^[a-z0-9_-]{1,64}$/i.test(id)) io.local.emit("invalidateContent", id);
    });
    return subscriber;
}
