import { useEffect, useState } from "react";
import { UnivuUserInfo, univPostStore } from "../lib/basicUserinfo";
import { session } from "../lib/session";
import socket from "../utils/socket";

export default function useAuthCheck(toggleTheme, currentTheme) {
    const [status, setStatus] = useState("checking");
    useEffect(() => { toggleTheme(currentTheme); }, [toggleTheme, currentTheme]);

    useEffect(() => {
        let timer;
        let stopped = false;
        let retry = 5;
        let checking = false;

        function schedule(delay) {
            clearTimeout(timer);
            if (!stopped && Number.isFinite(delay)) timer = setTimeout(check, Math.max(0, delay));
        }

        async function check() {
            if (checking || stopped) return;
            checking = true;
            try {
                await session.sync();
            } catch (error) {
                if (stopped) return;
                // Keep the open page and any unsaved work during a temporary outage.
                if (!UnivuUserInfo.getState().userInfo?.user_id) setStatus("unavailable");
                schedule(Math.max(retry, error.retryAfter || 0) * 1000);
                retry = Math.min(retry * 2, 60);
            } finally {
                checking = false;
            }
        }

        const unsubscribe = session.subscribe(user => {
            const { userInfo, setInfo } = UnivuUserInfo.getState();
            if (userInfo?.user_id && user && userInfo.user_id !== user.user_id) {
                window.location.reload();
                return;
            }
            retry = 5;
            setInfo(user || {});
            if (!user) univPostStore.getState().clearPosts();
            setStatus(user ? "signedIn" : "signedOut");
            schedule(session.remaining());
            // The server binds each socket to the expiry of its handshake cookie.
            if (user && userInfo?.user_id) socket.disconnect().connect();
        });
        function resume() {
            if (!document.hidden && session.remaining() <= 0) void check();
        }
        function disconnected(reason) {
            if (reason === "io server disconnect") void check();
        }
        socket.on("disconnect", disconnected);
        document.addEventListener("visibilitychange", resume);
        window.addEventListener("online", resume);
        void check();
        return () => {
            stopped = true;
            clearTimeout(timer);
            unsubscribe();
            socket.off("disconnect", disconnected);
            document.removeEventListener("visibilitychange", resume);
            window.removeEventListener("online", resume);
        };
    }, []);

    return { isLogin: status !== "signedIn", isAuth: status !== "signedOut", unavailable: status === "unavailable" };
}
