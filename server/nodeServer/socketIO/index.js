import cookieParser from "cookie-parser";
import { activeSession } from "../API/Login/activeSession.js";
import { changeBioSocket } from "./userProfileSocket.js";

export default function initSockets(io) {
    io.engine.use(cookieParser());
    io.use(async (socket, next) => {
        try {
            const session = await activeSession(socket.request.cookies?.myAuthToken);
            if (!session) return next(new Error("Unauthorized"));
            socket.data.session = session;
            next();
        } catch {
            next(new Error("Session unavailable"));
        }
    });

    io.on("connection", socket => {
        const { user_id, session_id, exp } = socket.data.session;
        socket.join(`user_${user_id}`);
        socket.join(`session_${session_id}`);
        const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
        socket.once("disconnect", () => clearTimeout(expiry));
        changeBioSocket(socket);
    });
}
