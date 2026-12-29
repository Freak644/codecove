import { useCallback } from "react";
import { Virtuoso } from "react-virtuoso";
import { chat, directory, useRoom } from "./chatApi";
import { session } from "../../lib/session";
import { forgetRoom, lastRoom, rememberRoom } from "./lastRoom";
import { Results } from "./Directory";
import { GroupForm } from "./Manage";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, MessagesSquare, Search, X } from "lucide-react";
import ChatRow, { Avatar } from "./ChatRow";
import Devices from "./Devices";
import RoomDetails from "./RoomDetails";

import { readWallpaper } from "./wallpaper";
import WallpaperDialog, { WallpaperLayer } from "./WallpaperDialog";
import { useSearchParams } from "react-router-dom";
import "./chat.css";

export default function ChatPage() {
    const [params] = useSearchParams();
    const to = params.get("to");
    const group = params.get("group");
    return <Conversations key={JSON.stringify([to, group])} to={to} group={group} />;
}

function Conversations({ to, group }) {
    const [rooms, list] = useState([]);
    const [error, fail] = useState("");
    const [revision, bump] = useState(0);
    // A mutation and its live invalidation often arrive together.
    const queued = useRef(null);
    const refresh = useCallback(() => {
        if (queued.current !== null) return;
        queued.current = setTimeout(() => {
            queued.current = null;
            bump(n => n + 1);
        }, 60);
    }, []);
    useEffect(() => () => {
        clearTimeout(queued.current);
        queued.current = null;
    }, []);
    const [selected, select] = useState("");
    const [query, setQuery] = useState(group || to || "");
    const [filter, filterBy] = useState(group ? "Groups" : to ? "Users" : "All");
    const [inboxError, setInboxError] = useState("");
    const [tab, setTab] = useState("General");
    const [creating, create] = useState(false);
    const [after, cursor] = useState("");
    const [next, more] = useState(null);
    const [account, setAccount] = useState(null);
    const restored = useRef(false);
    const [data, problem, page, channel] = useRoom(selected, revision, refresh, account);
    const [drafts, setDrafts] = useState({});
    const [details, setDetails] = useState(null);
    const [mobileThread, setMobileThread] = useState(false);
    const [wallpaper, setWallpaper] = useState(readWallpaper);
    const [editing, setEditing] = useState(false);
    const search = useRef(null);
    const asideContainer = useRef(null);
    const [presence, show] = useState(null);
    const peerProfile = data?.profiles?.[data.me.peer];
    const peer = peerProfile?.handle || data?.me.handle;
    useEffect(() => {
        if (!peer) return;
        const controller = new AbortController();
        fetch("/myServer/readUser/chatRecipient?username=" + encodeURIComponent(peer), {
            signal: controller.signal,
            cache: "no-store",
        })
            .then((r) => (r.ok ? r.json() : null))
            .then((result) => show(result?.userInfo))
            .catch(() => show(null));
        return () => controller.abort();
    }, [peer, revision]);
    const current = peer && presence?.username === peer ? presence : null;
    const room = data && {
        ...data.room,
        id: selected,
        channel,
        names: Object.fromEntries(data.members.map((m) => [m.uid, m.name])),
        me: data.me,
        next: data.next,
        members: data.members.map((m) => m.uid),
        name: data.room.title || peer || data.me.handle,
        timerEvent: data.timer_event
            ? " Timer updated " + new Date(data.timer_event.at).toLocaleString()
            : "",
        online: current?.online,
        avatar: peerProfile?.avatar || (/^\/myServer\/(avatar|Images)\//.test(current?.avatar) ? current.avatar : null),
        summary:
            (current?.online
                ? "Online · "
                : current?.seen
                  ? "Last seen " + new Date(current.seen).toLocaleString() + " · "
                  : "") +
            "Timer: " +
            (data.room.timer ? data.room.timer + "h" : "Off") +
            " · AI collection off" +
            (data.room.group
                ? data.room.training
                    ? " · Group permits contributions"
                    : " · Group sharing off"
                : ""),
    };
    const people = Object.fromEntries((data?.members || []).map((m) => [m.uid, {...m, ...data.profiles?.[m.uid]}]));
    const filtered = rooms.filter((r) => r.tab === tab);
    useEffect(() => {
        if (!account || restored.current) return;
        restored.current = true;
        if (selected || to || group || query || creating) return;
        const saved = lastRoom(account);
        if (!saved) return;
        setTab(saved.tab);
        select(saved.id);
        setMobileThread(true);
    }, [account, selected, to, group, query, creating]);
    useEffect(() => {
        if (data && data.me.uid === account && mobileThread) rememberRoom(data);
    }, [account, data, mobileThread]);
    function closeRoom() {
        forgetRoom(account, selected);
        select("");
        setMobileThread(false);
        setDetails(null);
    }
    useEffect(() => {
        const controller = new AbortController();
        chat("inbox?tab=" + tab + "&after=" + after, undefined, controller.signal)
            .then((result) => {
                if (controller.signal.aborted) return;
                setInboxError("");
                list(result.items.map(r => {
                    const profile = result.profiles?.[r.peer];
                    return profile ? {...r, avatar:profile.avatar, handle:profile.handle, name:profile.display} : r;
                }));
                setAccount(result.uid);
                more(result.next);
            })
            .catch((e) => {
                if (!controller.signal.aborted) setInboxError(e.message);
            });
        return () => controller.abort();
    }, [revision, after, tab]);
    useEffect(() => {
        let pending;
        const sync = () => {
            if (document.hidden || (session.viewerId() && session.remaining() <= 0)) return;
            clearTimeout(pending);
            pending = setTimeout(refresh, 100);
        };
        const unsubscribe = session.subscribe((user) => {
            if (user?.user_id === account) sync();
        });
        const timer = setInterval(sync, 45000);
        window.addEventListener("focus", sync);
        window.addEventListener("pageshow", sync);
        window.addEventListener("online", sync);
        document.addEventListener("visibilitychange", sync);
        return () => {
            unsubscribe();
            clearInterval(timer);
            clearTimeout(pending);
            window.removeEventListener("focus", sync);
            window.removeEventListener("pageshow", sync);
            window.removeEventListener("online", sync);
            document.removeEventListener("visibilitychange", sync);
        };
    }, [refresh, account]);
    function openRoom(id) {
        select(id);
        setQuery("");
        setDetails(null);
        setMobileThread(true);
        fail("");
    }
    async function act(fn) {
        fail("");
        try {
            await fn();
            refresh();
        } catch (e) {
            fail(e.message);
            refresh();
        }
    }
    function choose(r) {
        if (r.group && !window.confirm("Join " + r.name + " (@" + r.handle + ")?")) return;
        act(async () => {
            if (r.group) {
                await chat("rooms/" + r.id, { action: "join", version: r.version });
                openRoom(r.id);
            } else {
                const grant = await directory({ recipient: r.handle });
                if (grant.users[0]?.user_id !== r.id) throw new Error("Directory changed. Search again.");
                setTab("Primary");
                openRoom((await chat("direct", {}, undefined, grant)).id);
            }
        });
    }
    useEffect(() => {
        if (to || group) {
            setQuery(to || group);
            filterBy(group ? "Groups" : "Users");
        }
    }, [to, group]);
    function run(action, value, target) {
        return act(async () => {
            const invite = action === "invite";
            const grant = invite
                ? await directory({ recipient: value.trim().replace(/^@/, "").toLowerCase() })
                : undefined;
            await chat(
                "rooms/" + selected,
                { action, value: invite ? undefined : value, target, version: room.version },
                undefined,
                grant,
            );
            if (action === "tab" || action === "accept") {
                cursor("");
                setTab(value || "General");
            }
            if (["leave", "reject"].includes(action)) closeRoom();
        });
    }
    useEffect(() => {
        function shortcut(e) {
            if (
                (e.ctrlKey || e.metaKey) &&
                e.key.toLowerCase() === "k" &&
                !document.querySelector("dialog[open]")
            ) {
                e.preventDefault();
                setMobileThread(false);
                setDetails(null);
                requestAnimationFrame(() => search.current?.focus());
            }
        }
        window.addEventListener("keydown", shortcut);
        return () => window.removeEventListener("keydown", shortcut);
    }, []);
    return (
        <main className="ch-shell text-skin-text">
            <WallpaperLayer value={wallpaper} />
            <div
                className={
                    "ch-layout" +
                    (mobileThread ? " ch-show-thread" : "") +
                    (details === true ? " ch-show-info" : details === false ? " ch-hide-info" : "")
                }
            >
                <section className="ch-inbox ch-glass" aria-label="Conversations">
                    <div className="ch-inbox-top">
                        <span className="ch-brand-icon">
                            <MessagesSquare size={22} />
                        </span>
                        <h1>Messages</h1>
                    </div>
                    {channel.device && (
                        <div className="ch-device-list my-scroll-visible">
                            <Devices channel={channel}/>
                        </div>
                    )}
                    <label className="ch-search">
                        <Search size={16} />
                        <input
                            ref={search}
                            aria-label="Search conversations"
                            placeholder={
                                filter === "Users"
                                    ? "Search @username"
                                    : filter === "Groups"
                                      ? "Search @group"
                                      : "Search users and groups"
                            }
                            maxLength={51}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                        {query ? (
                            <button aria-label="Clear search" onClick={() => setQuery("")}>
                                <X size={14} />
                            </button>
                        ) : (
                            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
                        )}
                    </label>
                    <div className="ch-filters ch-search-scope" role="group" aria-label="Search by username">
                        <button aria-pressed={filter === "All"} onClick={() => filterBy("All")}>
                            All
                        </button>
                        {["Users", "Groups"].map((label) => {
                            const other = label === "Users" ? "Groups" : "Users";
                            return (
                                <label key={label}>
                                    <input
                                        type="checkbox"
                                        checked={filter === "All" || filter === label}
                                        onChange={(e) =>
                                            filterBy(
                                                e.target.checked
                                                    ? filter === other
                                                        ? "All"
                                                        : label
                                                    : filter === "All"
                                                      ? other
                                                      : "None",
                                            )
                                        }
                                    />
                                    {label}
                                </label>
                            );
                        })}
                    </div>
                    {!query && (
                        <div className="ch-filters" role="group" aria-label="Inbox folders">
                            {["General", "Primary", "Requests"].map((label) => (
                                <button
                                    key={label}
                                    aria-pressed={label === tab}
                                    onClick={() => {
                                        cursor("");
                                        setTab(label);
                                    }}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    )}
                    <button onClick={() => create(!creating)}>{creating ? "Cancel" : "+ New group"}</button>
                    {creating && (
                        <GroupForm
                            submit={(body) =>
                                act(async () => {
                                    openRoom((await chat("groups", body)).id);
                                    create(false);
                                })
                            }
                        />
                    )}
                    {error && <p role="alert">{error}</p>}
                    {!query && inboxError && (
                        <p role="alert">
                            {inboxError}{" "}
                            <button type="button" onClick={refresh}>
                                Retry inbox
                            </button>
                        </p>
                    )}
                    {!query && !inboxError && channel.deviceError && (
                        <p role="status">{channel.deviceError}</p>
                    )}
                    {query ? (
                        <div className="ch-room-list my-scroll-visible">
                            <Results key={query + filter} query={query} filter={filter} choose={choose} />
                        </div>
                    ) : (
                        <>
                            <Virtuoso
                                className="ch-room-list my-scroll-visible"
                                style={{ flex: 1 }}
                                data={filtered}
                                components={{
                                    EmptyPlaceholder: () =>
                                        inboxError ? null : (
                                            <p className="ch-empty">
                                                <MessageCircle />
                                                No conversations here.
                                            </p>
                                        ),
                                }}
                                itemContent={(_, r) => (
                                    <button
                                        className="ch-room"
                                        onClick={() => openRoom(r.id)}
                                        aria-current={selected === r.id}
                                    >
                                        <Avatar item={r} />
                                        <span className="ch-room-content">
                                            <strong>{r.name}</strong>
                                            <small>{drafts[r.id] ? "Local draft" : "@" + r.handle}</small>
                                        </span>
                                    </button>
                                )}
                            />
                            {next && <button onClick={() => cursor(next)}>Next page</button>}
                            {after && <button onClick={() => cursor("")}>First page</button>}
                        </>
                    )}
                </section>
                {room ? (
                    <>
                        <ChatRow
                            key={selected}
                            room={room}
                            people={people}
                            draft={drafts[selected] || ""}
                            reactions={{}}
                            onBack={closeRoom}
                            setDraft={(value) => setDrafts((prev) => ({ ...prev, [selected]: value }))}
                            onBackground={() => setEditing(true)}
                            onDetails={() => setDetails(!asideContainer.current?.getClientRects().length)}
                        />
                        <div className="ch-details-slot" ref={asideContainer}>
                            {error && <p role="alert">{error}</p>}
                            <RoomDetails
                                key={selected}
                                room={room}
                                people={people}
                                run={run}
                                page={page}
                                onClose={() => setDetails(false)}
                            />
                        </div>
                    </>
                ) : (
                    <section className="ch-row ch-glass">
                        <button onClick={closeRoom}>
                            Back to conversations
                        </button>
                        <p className="ch-empty" role={problem ? "alert" : "status"}>
                            {selected
                                ? problem || "Opening conversation…"
                                : "Choose a conversation or search for a user or group."}
                            {selected && problem && (
                                <button type="button" onClick={refresh}>
                                    Retry conversation
                                </button>
                            )}
                        </p>
                    </section>
                )}
                {editing && (
                    <WallpaperDialog
                        current={wallpaper}
                        onClose={() => setEditing(false)}
                        onSave={(value) => {
                            setWallpaper(value);
                            setEditing(false);
                        }}
                    />
                )}
            </div>
        </main>
    );
}
