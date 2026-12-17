import { useEffect, useRef, useState } from "react";
import { MessageCircle, MessagesSquare, Search, X } from "lucide-react";
import ChatRow, { Avatar } from "./ChatRow";
import RoomDetails from "./RoomDetails";
import { people, rooms } from "./demo/conversations";
import { readWallpaper } from "./wallpaper";
import WallpaperDialog, { WallpaperLayer } from "./WallpaperDialog";
import "./chat.css";

export default function ChatPage() {
    const [selected, select] = useState(rooms[0].id);
    const [query, setQuery] = useState("");
    const [tab, setTab] = useState("All");
    const [details, setDetails] = useState(null);
    const [mobileThread, setMobileThread] = useState(false);
    const [wallpaper, setWallpaper] = useState(readWallpaper);
    const [editing, setEditing] = useState(false);
    const [messages, setMessages] = useState(() => Object.fromEntries(rooms.map(r => [r.id, r.messages])));
    const [drafts, setDrafts] = useState({});
    const [reactions, setReactions] = useState({});
    const [seen, setSeen] = useState({ squad: true });
    const search = useRef(null);
    const serial = useRef(0);
    const asideContainer = useRef(null);
    const room = rooms.find(r => r.id === selected);
    const draft = drafts[selected] || "";
    const filtered = rooms.filter(r => (tab === "All" || (tab === "Groups" ? r.group : r.tab === "Requests")) && r.name.toLowerCase().includes(query.trim().toLowerCase()));
    useEffect(() => {
        function shortcut(e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
                e.preventDefault(); setMobileThread(false); setDetails(null); requestAnimationFrame(() => search.current?.focus());
            }
        }
        window.addEventListener("keydown", shortcut);
        return () => window.removeEventListener("keydown", shortcut);
    }, []);
    function openRoom(id) {
        select(id); setSeen(prev => ({ ...prev, [id]: true })); setMobileThread(true); setDetails(null);
    }
    function send() {
        const message = { id: "sent-" + (++serial.current), who: "me", text: draft.trim(),
            time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) };
        setMessages(prev => ({ ...prev, [selected]: [...prev[selected], message] }));
        setDrafts(prev => ({ ...prev, [selected]: "" }));
    }
    return <main className="ch-shell bg-skin-bg text-skin-text">
        <WallpaperLayer value={wallpaper}/>
        <div className={'ch-layout' + (mobileThread ? " ch-show-thread" : "") + (details === true ? " ch-show-info" : details === false ? " ch-hide-info" : "")}>
        <section className="ch-inbox ch-glass" aria-label="Conversations">
            <div className="ch-inbox-top"><span className="ch-brand-icon"><MessagesSquare size={22}/></span><h1>Messages</h1></div>
            <label className="ch-search"><Search size={16}/><input ref={search} aria-label="Search conversations" placeholder="Search conversations" value={query} onChange={e => setQuery(e.target.value)}/>
                {query ? <button aria-label="Clear search" onClick={() => setQuery("")}><X size={14}/></button> : <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>}</label>
            <div className="ch-filters">{["All", "Groups", "Requests"].map(label => <button key={label} aria-pressed={label === tab} onClick={() => setTab(label)}>{label}</button>)}</div>
            <div className="ch-room-list my-scroll-visible">{filtered.map(r => {
                const last = messages[r.id].at(-1);
                return <button key={r.id} onClick={() => openRoom(r.id)} aria-current={r.id === selected ? "true" : undefined} className="ch-room">
                    <Avatar item={r} online={Boolean(r.online)}/><span className="ch-room-content"><strong>{r.name}</strong><small>{last.who === "me" ? "You: " : ""}{last.text}</small></span>
                    <span className="ch-room-meta"><time>{last.time.split(" ")[0]}</time>{r.unread && !seen[r.id] ? <b>{r.unread}</b> : null}</span>
                </button>;
            })}{!filtered.length && <p className="ch-empty"><MessageCircle/>No matching conversations.</p>}</div>
        </section>
        <ChatRow key={selected} room={room} people={people} draft={draft} reactions={reactions} messages={messages[selected]} onBack={() => { setMobileThread(false); setDetails(null); }}
            setDraft={value => setDrafts(prev => ({ ...prev, [selected]: value }))} onSend={send} onBackground={() => setEditing(true)}
            onDetails={() => setDetails(!asideContainer.current?.getClientRects().length)}
            toggleReaction={key => setReactions(prev => ({ ...prev, [key]: !prev[key] }))}/>
        <div className="ch-details-slot" ref={asideContainer}><RoomDetails key={selected} room={room} people={people} onClose={() => setDetails(false)}/></div>
        {editing && <WallpaperDialog current={wallpaper} onClose={() => setEditing(false)} onSave={value => { setWallpaper(value); setEditing(false); }}/>}
    </div></main>;
}
