import { useEffect, useState } from "react";
import { UnivuUserInfo, univPostStore } from "../lib/basicUserinfo";
import { session, retryDelay } from "../lib/session";
import socket from "../utils/socket";

export default function useAuthCheck(toggleTheme, currentTheme) {
    const [status, setStatus] = useState("checking");
    const [notice, setNotice] = useState("");
    const [attempt, setAttempt] = useState(0);
    useEffect(() => { toggleTheme(currentTheme); }, [toggleTheme, currentTheme]);

    useEffect(() => {
        let timer;
        let stopped = false;
        let failures = 0;
        let paused = false;
        let checking = false;

        function schedule(delay) {
            clearTimeout(timer);
            if (!stopped && Number.isFinite(delay)) timer = setTimeout(check, Math.max(0, delay));
        }

        async function check() {
            if (checking || stopped || paused) return;
            checking = true;
            try {
                await session.sync();
            } catch (error) {
                if (stopped) return;
                // Keep the open page and any unsaved work during a temporary outage.
                if (!UnivuUserInfo.getState().userInfo?.user_id) setStatus("unavailable");
                const delay = retryDelay(error, ++failures);
                paused = !Number.isFinite(delay);
                const reason = error.status === 403 ? "Session check denied."
                    : error.code === "ACCOUNT_TEMPORARILY_BLOCKED" ? "Account temporarily restricted."
                    : error.status === 429 ? "Too many session checks." : "Session service unavailable.";
                setNotice(reason + (paused ? "" : " Checking again in " + Math.ceil(delay / 1000) + "s."));
                schedule(delay);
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
            failures = 0;
            paused = false;
            setNotice("");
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
            if (reason === "io server disconnect") resume();
        }
        socket.on("disconnect", disconnected);
        document.addEventListener("visibilitychange", resume);
        window.addEventListener("pageshow", resume);
        window.addEventListener("focus", resume);
        window.addEventListener("online", resume);
        void check();
        return () => {
            stopped = true;
            clearTimeout(timer);
            unsubscribe();
            socket.off("disconnect", disconnected);
            document.removeEventListener("visibilitychange", resume);
            window.removeEventListener("pageshow", resume);
            window.removeEventListener("focus", resume);
            window.removeEventListener("online", resume);
        };
    }, [attempt]);

    return { isLogin: status !== "signedIn", isAuth: status !== "signedOut", unavailable: status === "unavailable", notice, retryAuth: () => setAttempt(n => n + 1) };
}
