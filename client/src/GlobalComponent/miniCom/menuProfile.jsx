import ReadyImage from "../../components/loading/ReadyImage";
import { avatarSrc } from "../../utils/avatar";
import { sessionFetch } from "../../lib/session.js";
import socket from "../../utils/socket";
import { onFollowChange } from "../../lib/follow";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const countFormat = new Intl.NumberFormat(undefined, { notation: "compact" });

export default function MenuProfile({ userInfo }) {
    const { username, name, bio } = userInfo;
    const avatar = avatarSrc(userInfo.avatar);
    const [stats, setStats] = useState(() => userInfo.follower_count != null &&
        userInfo.following_count != null ? userInfo : null);

    useEffect(() => {
        const controller = new AbortController();

        async function loadStats() {
            try {
                const response = await sessionFetch(
                    `/myServer/readUser/getUserInfo?username=${encodeURIComponent(username)}`,
                    { signal: controller.signal }
                );
                if (!response.ok) throw new Error("Profile unavailable");
                const { userInfo: profile } = await response.json();
                if (!controller.signal.aborted) setStats(current => ({ ...profile, ...current }));
            } catch {
                if (!controller.signal.aborted) setStats(current => current ?? {});
            }
        }

        const handleCount = data => {
            if (data.user_id !== userInfo.user_id) return;
            setStats(current => ({ ...current, follower_count: data.follower_count }));
        };
        const unsubscribe = onFollowChange(data => {
            setStats(current => ({ ...current, following_count: data.viewerFollowingCount }));
        });
        socket.on("profileFollowers", handleCount);
        if (userInfo.follower_count == null || userInfo.following_count == null) loadStats();
        return () => {
            controller.abort();
            socket.off("profileFollowers", handleCount);
            unsubscribe();
        };
    }, [username, userInfo.user_id]);

    return (
        <Link to={`/Lab/${encodeURIComponent(username)}`} aria-label={`View profile for @${username}`}
            className="block rounded-lg border border-cyan-500/10 bg-indigo-600/10 p-2 text-skin-text hover:bg-indigo-600/20 max-[1025px]:p-1">
            <div className="flex items-center gap-2 max-[1025px]:justify-center">
                {avatar ?
                    <ReadyImage src={avatar} alt="" className="size-8 shrink-0 rounded-full object-cover" /> :
                    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-indigo-600 text-white">
                        {(name || username || "?").slice(0,1)}
                    </span>}
                <div className="min-w-0 max-[1025px]:hidden">
                    <p className="truncate text-xs font-semibold">{name || username}</p>
                    <p className="truncate text-[11px] text-skin-ptext">@{username}</p>
                    {bio && <p className="truncate text-[11px] text-skin-ptext" title={bio}>{bio}</p>}
                </div>
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-x-2 text-[11px] max-[1025px]:hidden" aria-busy={stats === null}>
                {[["Followers", stats?.follower_count], ["Following", stats?.following_count]].map(([label, count]) => (
                    <span key={label}>
                        {stats === null
                            ? <span className="inline-block h-2 w-5 rounded bg-gray-500/30 motion-safe:animate-pulse" />
                            : count == null ? "—" : countFormat.format(count)} {label}
                    </span>
                ))}
            </div>
            <span className="mt-1 block text-center text-xs font-semibold max-[1025px]:hidden">View Profile</span>
        </Link>
    );
}
