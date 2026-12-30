import { Shape, Wait } from "../../components/loading/Shapes";
import ReadyImage from "../../components/loading/ReadyImage";
import { GroupPicture } from "./GroupPhoto";
import useMessages from "./useMessages";
import { Poll, PollForm } from "./Poll";
import { avatarSrc } from "../../utils/avatar";
import { useEffect, useRef, useState } from "react";
import {
    ArrowLeft,
    LockKeyhole, CodeXml, Paperclip, Search, X,
    ChevronRight,
    Download,
    FileText,
    Hash,
    Image as ImageIcon,
    Columns2,
    Pin,
    Send,
    Smile,
} from "lucide-react";

export function Avatar({ item, online = false }) {
    const [failed, setFailed] = useState(null);
    const image = item.avatar !== failed && avatarSrc(item.avatar);
    return (
        <span className={"ch-avatar" + (item.group ? " ch-group-avatar" : "")}>
            {item.group && /^[A-Za-z0-9+/]{7744}$/.test(item.avatar_pixels) ? (
                <GroupPicture pixels={item.avatar_pixels}/>
            ) : image ? (
                <ReadyImage src={image} onError={() => setFailed(item.avatar)} alt="" />
            ) : item.group ? (
                <Hash />
            ) : (
                item.name.slice(0, 1)
            )}
            {online && <i />}
        </span>
    );
}

export function fileHref(file) {
    return file.url || "data:text/plain;charset=utf-8," + encodeURIComponent(file.text);
}

function FileCard({ file }) {
    return (
        <a className={"ch-file" + (file.url ? " ch-picture" : "")} href={fileHref(file)} download={file.name}>
            {file.url && <ReadyImage src={file.url} alt="Shared PNG" />}
            <span className="ch-file-line">
                <span className="ch-doc">{file.url ? <ImageIcon /> : <FileText />}</span>
                <span>
                    <strong>{file.name}</strong>
                    <small>{file.type}</small>
                </span>
                <Download size={15} />
            </span>
        </a>
    );
}

export default function ChatRow({
    room,
    people,
    draft,
    setDraft,
    onBack,
    onDetails,
    onBackground,
    onMessages, details, reactions,
    toggleReaction,
}) {
    const chat = useMessages(room);
    const { messages } = chat;
    const [search,find]=useState(null);
    const [keysChanged,warn]=useState(false);
    useEffect(()=>{
        function changed(e){if(e.detail===room.id) warn(true);}
        window.addEventListener("chat-keys-changed", changed);
        return ()=>window.removeEventListener("chat-keys-changed", changed);
    },[room.id]);
    useEffect(()=>onMessages(room.id,messages),[room.id,messages,onMessages]);
    const rows=messages.filter(m=> !m.poll && (!search ||
        (m.text || m.file?.name || "").toLowerCase().includes(search.toLowerCase())));
    const day=at=>new Date(at).toDateString();
    const dateLabel=at=>day(at)===day(Date.now())?"Today":new Date(at).toLocaleDateString();
    const [polling, poll] = useState(false);
    const canPoll =
        room.group &&
        room.polls &&
        (room.me.role === "owner" ||
            room.me.powers.includes("poll") ||
            (room.me.role === "member" && room.member_polls));
    const picker = useRef(null);
    const attach = (file) => file && chat.send("attachment", file);
    people = { ...people, me: { ...people[room.me.uid], name: "You" } };
    for (const m of messages) people[m.who] ??= { name: m.uid };
    const feed = useRef(null);
    const anchor = useRef(null);
    const bottom = useRef(true);
    const input = useRef(null);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [highlight, setHighlight] = useState(false);
    useEffect(() => {
        const log = feed.current;
        if (!log) return;
        if (anchor.current) {
            log.scrollTop = anchor.current.top + log.scrollHeight - anchor.current.height;
            anchor.current = null;
        } else if (bottom.current || messages.at(-1)?.who === "me") log.scrollTop = log.scrollHeight;
    }, [room.id, messages.length]);
    function jumpToPin() {
        feed.current?.querySelector("[data-pinned]")?.scrollIntoView({ block: "nearest" });
        setHighlight(true);
    }
    return (
        <section className="ch-row ch-glass" aria-label={room.name + " conversation"}>
            <header className="ch-thread-head">
                <button className="ch-icon ch-back" aria-label="Back to conversations" onClick={onBack}>
                    <ArrowLeft />
                </button>
                <Avatar item={room} />
                <div className="ch-room-title">
                    <h2>
                        {room.name}
                    </h2>
                    <small>
                        {room.group && room.members.length + " members · "}
                        {chat.typing ? "Typing…" : "@"+room.handle+(room.online?" · Online":"")}
                    </small>
                </div>
                <button className="ch-icon" aria-label="Search this conversation" onClick={()=>find(search===null?"":null)}><Search/></button>
                <button className="ch-icon" onClick={onBackground} aria-label="Change chat background"><ImageIcon/></button>
                <button className="ch-icon ch-panel-button" data-open={details} aria-label="Toggle conversation details" onClick={onDetails}>
                    <Columns2/>
                </button>
            </header>
            {search!==null && <label className="ch-search ch-local-search">
                <Search/><input autoFocus aria-label="Find in loaded messages" value={search}
                    placeholder="Search loaded messages" onChange={e=>find(e.target.value)}
                    onKeyDown={e=>{if(e.key==="Escape")find(null);}}/>
                <small>{rows.length}</small><button aria-label="Close message search" onClick={()=>find(null)}><X/></button>
            </label>}
            {room.pin && (
                <button className="ch-pin" onClick={jumpToPin}>
                    <Pin size={15} />
                    <span>
                        <b>Pinned</b> {room.pin}
                    </span>
                    <ChevronRight size={15} />
                </button>
            )}
            <div className="ch-thread-stage">
                <div
                    className="ch-history my-scroll-visible"
                    ref={feed}
                    onScroll={(e) => {
                        const log = e.currentTarget;
                        bottom.current = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
                    }}
                    role="log"
                    aria-label="Messages"
                    aria-live="polite"
                >
                    {chat.loading && <Wait label="Loading messages" className="wait-thread">
                        <Shape w="42%" h={40}/><Shape w="57%" h={54} className="self-end"/>
                    </Wait>}
                    {chat.more && (
                        <button
                            onClick={() => {
                                const log = feed.current;
                                anchor.current = { height: log.scrollHeight, top: log.scrollTop };
                                chat.older();
                            }}
                        >
                            Earlier messages
                        </button>
                    )}
                    <div className="ch-date"><span/>{dateLabel(rows[0]?.at || Date.now())}<span/></div>
                    {chat.enabled && <div className="ch-privacy"><LockKeyhole size={12}/>End-to-end encrypted</div>}
                    {keysChanged && <div role="status" className="ch-privacy">New device keys detected and checked against the room roster.</div>}
                    {!chat.enabled && (
                        <p className="ch-empty" role="status">
                            {room.me.state === "pending"
                                ? "Accept the request in conversation details to start chatting."
                                : room.channel.devices.notice ||
                                  "Draft only. Check encryption, membership and restrictions. AI collection is off."}
                            {room.channel.retryDevice && (
                                <button type="button" className="block mx-auto mt-2 underline"
                                    onClick={room.channel.retryDevice}>Retry device registration</button>
                            )}
                        </p>
                    )}
                    {room.timerEvent && <small>{room.timerEvent}</small>}
                    {rows.map((m,index) => {
                        const prev=rows[index-1];
                        const newDay=prev && day(prev.at)!==day(m.at);
                        const follow=prev && !newDay && prev.uid===m.uid && Date.parse(m.at)-Date.parse(prev.at)<300000;
                        return <div key={m.id}>
                            {newDay && <div className="ch-date"><span/>{dateLabel(m.at)}<span/></div>}
                            <article data-follow={!!follow} title={m.time}
                                data-pinned={m.id === "plan" ? "" : undefined}
                                onAnimationEnd={() => setHighlight(false)}
                                className={
                                    "ch-message" +
                                    (m.who === "me" ? " ch-out" : "") +
                                    (m.id === "plan" && highlight ? " ch-highlight" : "")
                                }
                            >
                                <Avatar item={people[m.who]} />
                                <div className="ch-message-stack">
                                    <div className="ch-byline">
                                        <strong style={{ color: people[m.who].color }}>
                                            {people[m.who].display || people[m.who].name}
                                        </strong>
                                        <time>{m.time}</time>
                                        {m.who === "me" && (
                                            <small>
                                                {chat.receipts.some((r) => r.read >= m.id)
                                                    ? "Read"
                                                    : chat.receipts.some((r) => r.delivered >= m.id)
                                                      ? "Delivered"
                                                      : "Accepted"}
                                            </small>
                                        )}
                                    </div>
                                    {m.text && (
                                        <div
                                            className="ch-bubble"
                                            style={
                                                people[m.who].bubble
                                                    ? { background: people[m.who].bubble, color: "#fff" }
                                                    : undefined
                                            }
                                        >
                                            {m.text}
                                        </div>
                                    )}
                                    {m.options && <Poll room={room} m={m} chat={chat} />}
                                    {m.file && <FileCard file={m.file} />}
                                    {m.reactions && (
                                        <div className="ch-reactions">
                                            {m.reactions.map(([emoji, count]) => {
                                                const key = room.id + "/" + m.id + "/" + emoji;
                                                return (
                                                    <button
                                                        key={emoji}
                                                        aria-label={`React ${emoji}`}
                                                        aria-pressed={Boolean(reactions[key])}
                                                        onClick={() => toggleReaction(key)}
                                                    >
                                                        {emoji} {count + Number(Boolean(reactions[key]))}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </article>
                        </div>;})}
                </div>
            </div>
            {chat.error && <small role="alert">{chat.error}</small>}
            {chat.busy && <small role="status">Sending…</small>}
            {polling && canPoll && <PollForm send={chat.send} close={() => poll(false)} />}
            <form
                className="ch-composer"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                    e.preventDefault();
                    attach(e.dataTransfer.files[0]);
                }}
                onPaste={(e) => {
                    if (e.clipboardData.files.length) {
                        e.preventDefault();
                        attach(e.clipboardData.files[0]);
                    }
                }}
                onSubmit={async (event) => {
                    event.preventDefault();
                    if (chat.enabled && draft.trim() && (await chat.send("text", draft))) {
                        setDraft("");
                        setEmojiOpen(false);
                        input.current.focus();
                    }
                }}
            >
                {emojiOpen && (
                    <div className="ch-emojis" aria-label="Emoji picker">
                        {["💜", "🚀", "👍", "🔥", "👀", "✨"].map((emoji) => (
                            <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                    setDraft(draft + emoji);
                                    setEmojiOpen(false);
                                    input.current.focus();
                                }}
                            >
                                {emoji}
                            </button>
                        ))}
                    </div>
                )}
                <button
                    className="ch-icon"
                    type="button"
                    aria-label="Choose an emoji"
                    aria-expanded={emojiOpen}
                    onClick={() => setEmojiOpen(!emojiOpen)}
                >
                    <Smile />
                </button>
                {canPoll && (
                    <button type="button" aria-label="Create poll" onClick={() => poll(!polling)}>
                        Poll
                    </button>
                )}
                {(room.files || room.images) && (
                    <button
                        className="ch-icon"
                        type="button"
                        disabled={!chat.enabled || chat.busy}
                        aria-label="Attach PNG or text"
                        onClick={() => picker.current.click()}
                    >
                        <Paperclip />
                    </button>
                )}
                <button className="ch-icon ch-code" type="button" aria-label="Insert code fence"
                    onClick={()=>{
                        const field=input.current;
                        const start=field.selectionStart, end=field.selectionEnd;
                        if(draft.length>3994) return;
                        setDraft(draft.slice(0,start)+"```"+draft.slice(start,end)+"```"+draft.slice(end));
                        requestAnimationFrame(()=>{field.focus();field.setSelectionRange(start+3,end+3);});
                    }}><CodeXml/></button>
                <input
                    hidden
                    style={{ display: "none" }}
                    ref={picker}
                    type="file"
                    aria-label="Choose attachment"
                    accept={[room.images && "image/png", room.files && ".txt"].filter(Boolean).join(",")}
                    onChange={(e) => {
                        attach(e.target.files[0]);
                        e.target.value = "";
                    }}
                />
                <input
                    readOnly={chat.busy}
                    ref={input}
                    maxLength={4000}
                    spellCheck={false}
                    type="text"
                    aria-label="Message"
                    autoComplete="off"
                    value={draft}
                    placeholder={
                        !chat.enabled ? "Draft only · Sending unavailable" : "Message " + room.name + "…"
                    }
                    onChange={(e) => {
                        setDraft(e.target.value);
                        chat.indicate();
                    }}
                />
                <button
                    className="ch-send"
                    type="submit"
                    disabled={!chat.enabled || chat.busy || !draft.trim()}
                    aria-label="Send message"
                >
                    <Send size={18} />
                </button>
            </form>
        </section>
    );
}
