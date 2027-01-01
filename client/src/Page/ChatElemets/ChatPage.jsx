import { ThreadWait, chatHint } from "../../components/loading/PageWait";
import { Rows } from "../../components/loading/Shapes";
import { useCallback } from "react";
import { Virtuoso } from "react-virtuoso";
import { chat, directory, useRoom } from "./chatApi";
import { session } from "../../lib/session";
import { forgetRoom, lastRoom, rememberRoom } from "./lastRoom";
import { Results } from "./Directory";
import { GroupForm } from "./Manage";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, SquarePen, Search, X, UserPlus, SlidersHorizontal } from "lucide-react";
import ChatRow, { Avatar } from "./ChatRow";
import Devices from "./Devices";
import useInbox from "./useInbox";
import BlockUser from "./BlockUser";
import RoomDetails from "./RoomDetails";

import { readWallpaper } from "./wallpaper";
import WallpaperDialog, { WallpaperLayer } from "./WallpaperDialog";
import { useSearchParams } from "react-router-dom";
import "./chat.css";
import "./conversation.css";

export default function ChatPage({viewer,visible=true}) {
    const [params] = useSearchParams();
    const to = visible && params.get("to");
    const group = visible && params.get("group");
    return <Conversations visible={visible} viewer={viewer} to={to} group={group} />;
}

function Conversations({ to, group, visible, viewer }) {
    const inbox=useInbox(viewer);
    const {rooms,account,error:inboxError}=inbox;
    const [scope,showScope]=useState(false);
    const [previews,preview]=useState({});
    const [shared,share]=useState([]);
    const [clock,tick]=useState(Date.now);
    useEffect(()=>{
        const deadlines=[...rooms.map(r=>Date.parse(r.expires)),...Object.values(previews).map(p=>p.expiry)]
            .filter(t=>t>clock);
        if(!deadlines.length) return;
        const timer=setTimeout(()=>{
            const now=Date.now();
            tick(now);
            preview(prev=>Object.fromEntries(Object.entries(prev).filter(([,p])=>!(p.expiry<=now))));
            share(prev=>prev.filter(f=>!(f.expiry<=now)));
        },Math.max(0,Math.min(...deadlines)-Date.now()+5));
        return ()=>clearTimeout(timer);
    },[rooms,clock,previews]);
    const received=useCallback((id,messages)=>{
        const latest=messages.at(-1);
        share(messages.filter(m=>m.file).map(m=>({...m.file,expiry:m.expiry,id:m.id,room:id})));
        if(latest)preview(prev=>({...prev,[id]:{seq:latest.id,expiry:latest.expiry,
            text:latest.text || latest.file?.name || "Encrypted message"}}));
    },[]);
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

    const [tab, setTab] = useState("General");
    const [creating, create] = useState(false);
    const blocked=rooms.find(r=>r.id===selected && r.blocked);
    const listed = useRef("");
    useEffect(()=>{
        // A peer may have blocked us or removed our membership in another tab.
        const present = rooms.some(r=>r.id===selected);
        if (selected && listed.current===selected && !present) refresh();
        listed.current = present ? selected : "";
    },[rooms,selected,refresh]);
    const restored = useRef(false);
    const [data, problem, page, channel] = useRoom(blocked ? "" : selected, revision, refresh, account);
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
            .then(result => { if (!controller.signal.aborted) show(result?.userInfo); })
            .catch(() => { if (!controller.signal.aborted) show(null); });
        return () => controller.abort();
    }, [peer]);
    const current = peer && presence?.username === peer ? presence : null;
    const room = !blocked && data?.room._id===selected && {
        visible,
        sharedFiles:shared.filter(f=>f.room===selected && !(f.expiry<=clock)),
        ...data.room,
        id: selected,
        channel,
        names: Object.fromEntries(data.members.map((m) => [m.uid, m.name])),
        me: data.me,
        next: data.next,
        members: data.members.map((m) => m.uid),
        name: data.room.title || peerProfile?.display || peer || data.me.handle,
        handle: data.room.handle || peer,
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
    const people = {...data?.profiles};
    for (const member of data?.members || []) {
        people[member.uid] = {...member, ...people[member.uid]};
    }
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
        if (!selected || blocked) return;
        let pending;
        const sync = () => {
            if (document.hidden || (session.viewerId() && session.remaining() <= 0)) return;
            clearTimeout(pending);
            pending = setTimeout(refresh, 100);
        };
        const unsubscribe = session.subscribe((user) => {
            if (user?.user_id === account) sync();
        });
        const timer = setInterval(sync, 90000);
        window.addEventListener("online", sync);
        document.addEventListener("visibilitychange", sync);
        return () => {
            unsubscribe();
            clearInterval(timer);
            clearTimeout(pending);
            window.removeEventListener("online", sync);
            document.removeEventListener("visibilitychange", sync);
        };
    }, [refresh, account, selected, blocked]);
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
                setTab(value || "General");
            }
            if (["leave", "reject"].includes(action)) closeRoom();
        });
    }
    useEffect(() => {
        if (!visible) return;
        function shortcut(e) {
            if (
                (e.ctrlKey || e.metaKey) &&
                e.key.toLowerCase() === "k" &&
                !document.querySelector("dialog[open]")
            ) {
                e.preventDefault();
                setMobileThread(false);
                showScope(true);
                setDetails(null);
                requestAnimationFrame(() => search.current?.focus());
            }
        }
        window.addEventListener("keydown", shortcut);
        return () => window.removeEventListener("keydown", shortcut);
    }, [visible]);
    return (
        <main className="ch-shell text-skin-text">
            <WallpaperLayer value={wallpaper} />
            <div
                className={
                    "ch-layout" +
                    (mobileThread ? " ch-show-thread" : "") +
                    ((!room && (blocked || !selected || problem)) || details === false ? " ch-hide-info" : details === true ? " ch-show-info" : "")
                }
            >
                <section className="ch-inbox ch-glass my-scroll-visible" aria-label="Conversations">
                    <div className="ch-inbox-top">
                        <h1>Messages</h1>
                        <button className="ch-icon" aria-label="New message" onClick={()=>{
                            create(false);filterBy("Users");showScope(true);search.current.focus();
                        }}><SquarePen/></button>
                        <button className="ch-icon" aria-label={creating?"Cancel group":"New group"} aria-expanded={creating}
                            onClick={()=>create(!creating)}>{creating?<X/>:<UserPlus/>}</button>
                    </div>
                    <div className="ch-search-line">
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
                                      : "Search conversations"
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
                    <button className="ch-icon" aria-expanded={scope} aria-label="Search filters" onClick={()=>showScope(!scope)}><SlidersHorizontal/></button>
                    </div>
                    {(scope || query) && <div className="ch-filters ch-search-scope" role="group" aria-label="Search by username">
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
                    </div>}
                    {!query && (
                        <div className="ch-filters ch-folders" role="group" aria-label="Inbox folders">
                            {["General", "Primary", "Requests"].map((label) => (
                                <button
                                    key={label}
                                    aria-pressed={label === tab}
                                    onClick={()=>setTab(label)}
                                >
                                    {label}
                                    {label==="Requests" && rooms.some(r=>r.tab===label && !r.blocked) &&
                                        <b aria-hidden="true">{rooms.filter(r=>r.tab===label && !r.blocked).length}{inbox.cursors.Requests?"+":""}</b>}
                                </button>
                            ))}
                        </div>
                    )}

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
                            <button type="button" onClick={inbox.retry}>
                                Retry inbox
                            </button>
                        </p>
                    )}
                    {!query && !inboxError && channel.deviceError && (
                        <p role="status">{channel.deviceError}</p>
                    )}
                    {query ? (
                        <div className="ch-room-list my-scroll-visible">
                            <Results Avatar={Avatar} key={query + filter} query={query} filter={filter} choose={choose} />
                        </div>
                    ) : (
                        <>
                            <Virtuoso
                                className="ch-room-list my-scroll-visible"
                                style={{ flex: 1 }}
                                data={filtered}
                                initialItemCount={Math.min(filtered.length, 8)}
                                components={{
                                    EmptyPlaceholder: () =>
                                        inboxError ? null : inbox.loading ? <Rows label="Loading conversations" count={7}/> : (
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
                                            <small>{r.blocked ? "Blocked" : drafts[r.id] ? "Local draft" :
                                                previews[r.id]?.seq && previews[r.id].seq===r.seq && !(previews[r.id].expiry<=Date.now())
                                                    ? previews[r.id].text : r.seq && !(Date.parse(r.expires)<=Date.now()) ? "Encrypted message" : "@"+r.handle}</small>
                                        </span>
                                        <span className="ch-room-meta">
                                            {r.at && <time>{stamp(r.at)}</time>}
                                            {r.unread && !(Date.parse(r.expires)<=Date.now()) && <i aria-label="Unread messages"/>}
                                        </span>
                                    </button>
                                )}
                            />
                            {inbox.cursors[tab] && <button disabled={inbox.loading} onClick={()=>inbox.more(tab)}>More conversations</button>}
                        </>
                    )}
                    {channel.device && <div className="ch-device-list my-scroll-visible"><Devices channel={channel}/></div>}
                </section>
                {blocked ? <section className="ch-row ch-glass ch-blocked">
                    <button className="ch-back" onClick={closeRoom}>Back to conversations</button>
                    <h2>You blocked @{blocked.handle}</h2>
                    <BlockUser handle={blocked.handle} blocked refresh={()=>{inbox.reload();refresh();}}/>
                </section> : room ? (
                    <>
                        <ChatRow
                            key={selected}
                            room={room}
                            people={people}
                            draft={drafts[selected] || ""}
                            onMessages={received}
                            details={details}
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
                                onBackground={()=>setEditing(true)}
                                onBlock={()=>{setDetails(null);inbox.reload();}}
                                page={page}
                                onClose={() => setDetails(false)}
                            />
                        </div>
                    </>
                ) : selected && !problem ? <ThreadWait onBack={closeRoom}/> : (
                    <section className="ch-row ch-glass">
                        <button className={selected && problem ? "self-start p-3 underline" : "ch-back"} onClick={closeRoom}>
                            Back to conversations
                        </button>
                        <p className="ch-empty" role={problem ? "alert" : "status"}>
                            {selected ? problem : chatHint}
                            {selected && problem && (
                                <button type="button" onClick={refresh}>
                                    Retry conversation
                                </button>
                            )}
                        </p>
                    </section>
                )}
                {editing && visible && (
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


function stamp(value) {
    const date = new Date(value), today = new Date();
    if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
    today.setDate(today.getDate()-1);
    return date.toDateString() === today.toDateString() ? "Yesterday" : date.toLocaleDateString([], {month:"short", day:"numeric"});
}
