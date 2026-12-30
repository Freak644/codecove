import { UnivuUserInfo } from "../../lib/basicUserinfo";
import { sessionFetch } from "../../lib/session.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { onFollowChange } from "../../lib/follow";
import { interactionRequestId } from "../../utils/interactionRequestId";
import socket from "../../utils/socket";
import { request } from "./profileData";

async function recordVisit(body) {
    try {
        await sessionFetch("/myServer/writeUser/profileOpen", {
            method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
    } catch { /* Optional visit telemetry must not block the profile. */ }
}

export function useProfile(username, viewer) {
    const [user, setUser] = useState(null);
    const [overview, setOverview] = useState(null);
    const [error, setError] = useState("");
    const [attempt, refresh] = useState(0);
    const { state } = useLocation();
    const { sourcePostId, sourceCommentId, surface } = state || {};
    const visited = useRef(false);
    const reload = useCallback(() => refresh(n => n+1), []);
    const id = user?.user_id;
    const patch = useCallback(changes => {
        setUser(prev => prev && ({ ...prev, ...changes }));
        if (changes.avatar && id === viewer) {
            const { userInfo, setInfo } = UnivuUserInfo.getState();
            if (userInfo.user_id === id && userInfo.avatar !== changes.avatar) {
                setInfo({ ...userInfo, avatar: changes.avatar });
            }
        }
    }, [id, viewer]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const query = "?username=" + encodeURIComponent(username);
        setError("");
        function failed(err) {
            if (signal.aborted) return;
            if ([401,403,404].includes(err.status)) {
                controller.abort();
                setOverview(null);
                setUser(null);
                setError(err.status === 404 ? "Profile not found." : "This profile is unavailable.");
            } else {
                setError(err.message);
            }
        }
        request("readUser/getUserInfo" + query, { signal })
            .then(({userInfo:profile}) => {
                if (signal.aborted) return;
                if (!profile?.user_id) throw new Error("Profile unavailable.");
                setUser(profile);
                const own = profile.user_id === viewer;
                if (!own && !visited.current) {
                    visited.current = true;
                    void recordVisit({ user_id: profile.user_id, visitId: interactionRequestId(), sourcePostId, sourceCommentId, surface });
                }
            }).catch(failed);
        request("readUser/profileOverview" + query, { signal })
            .then(result => { if (!signal.aborted) setOverview(result); })
            .catch(failed);
        return () => controller.abort();
    }, [username, viewer, attempt, sourcePostId, sourceCommentId, surface]);

    useEffect(() => {
        if (!id) return;
        const join = () => socket.emit("joinProfile", id);
        const reconnect = () => { join(); reload(); };
        const counts = data => { if (id === data.user_id) patch({ follower_count: data.follower_count }); };
        const avatar = data => { if (id === data.user_id) patch({ avatar: data.newAvtar }); };
        const unsubscribe = onFollowChange(data => {
            if (id === viewer) patch({ following_count: data.viewerFollowingCount });
            if (data.user_id === id) {
                patch({ isFollowing: data.isFollowing, follower_count: data.follower_count });
            }
        });
        if (socket.connected) join();
        const handlers = { connect: reconnect, profileFollowers: counts, DPchange: avatar, bioChanged: reload };
        for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler);
        window.addEventListener("focus", reload);
        return () => {
            unsubscribe();
            if (socket.connected) socket.emit("leaveProfile", id);
            for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler);
            window.removeEventListener("focus", reload);
        };
    }, [id, viewer, reload, patch]);

    return { user, overview, error, reload, patch, source: { sourcePostId, sourceCommentId, surface } };
}
