import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BadgeCheck, CheckCheck, ChevronRight, Download, FileText, Hash, Image as ImageIcon, Info, Pin, Send, Smile, Wallpaper } from "lucide-react";

export function Avatar({ item, online = false }) {
    return <span className={'ch-avatar' + (item.group ? " ch-group-avatar" : "")}>
        {item.avatar ? <img src={item.avatar} alt=""/> : item.group ? <Hash/> : item.name.slice(0, 1)}
        {online && <i/>}
    </span>;
}

export function fileHref(file) {
    return file.url || "data:text/markdown;charset=utf-8," + encodeURIComponent(file.text);
}

function FileCard({ file }) {
    return <a className={'ch-file' + (file.url ? " ch-picture" : "")} href={fileHref(file)} download={file.name}>
        {file.url && <img src={file.url} alt="Developer dashboard design preview"/>}
        <span className="ch-file-line"><span className="ch-doc">{file.url ? <ImageIcon/> : <FileText/>}</span>
            <span><strong>{file.name}</strong><small>{file.type}</small></span><Download size={15}/></span>
    </a>;
}

export default function ChatRow({ room, people, messages, draft, setDraft, onSend, onBack, onDetails, onBackground, reactions, toggleReaction }) {
    const feed = useRef(null);
    const input = useRef(null);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [highlight, setHighlight] = useState(false);
    useEffect(() => {
        if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
    }, [room.id, messages.length]);
    function jumpToPin() {
        feed.current?.querySelector("[data-pinned]")?.scrollIntoView({ block: "nearest" });
        setHighlight(true);
    }
    return <section className="ch-row ch-glass" aria-label={room.name + " conversation"}>
        <header className="ch-thread-head">
            <button className="ch-icon ch-back" aria-label="Back to conversations" onClick={onBack}><ArrowLeft/></button>
            <Avatar item={room}/><div className="ch-room-title"><h2>{room.name} {room.id === "squad" && <BadgeCheck/>}</h2>
                <small>{room.group && room.members.length + " members · "}{room.draftOnly ? room.summary : room.online ? <><b className="ch-dot"/>{room.group ? room.online + " online" : "Online"}</> : "Offline"}</small></div>
            <button className="ch-background-btn" onClick={onBackground} aria-label="Change chat background"><Wallpaper/><span>Background</span></button>
            <button className="ch-icon" aria-label="Toggle conversation details" onClick={onDetails}><Info/></button>
        </header>
        {room.pin && <button className="ch-pin" onClick={jumpToPin}><Pin size={15}/><span><b>Pinned</b> {room.pin}</span><ChevronRight size={15}/></button>}
        <div className="ch-thread-stage">
            <div className="ch-history my-scroll-visible" ref={feed} role="log" aria-label="Messages" aria-live="polite">
                {room.draftOnly ? <p className="ch-empty">Draft only. Message delivery is unavailable.</p> :
                    <div className="ch-date"><span/>Today<span/></div>}
                {messages.map(m => <article key={m.id} data-pinned={m.id === "plan" ? "" : undefined}
                    onAnimationEnd={() => setHighlight(false)}
                    className={'ch-message' + (m.who === "me" ? " ch-out" : "") + (m.id === "plan" && highlight ? " ch-highlight" : "")}>
                    {m.who !== "me" && <Avatar item={people[m.who]}/>}
                    <div className="ch-message-stack"><div className="ch-byline"><strong style={{color:people[m.who].color}}>{people[m.who].name}</strong><time>{m.time}</time>{m.who === "me" && <CheckCheck size={13}/>}</div>
                        <div className="ch-bubble" style={people[m.who].bubble ? {background:people[m.who].bubble,color:"#fff"} : undefined}>{m.text}</div>
                        {m.file && <FileCard file={m.file}/>}
                        {m.reactions && <div className="ch-reactions">{m.reactions.map(([emoji, count]) => {
                            const key = room.id + "/" + m.id + "/" + emoji;
                            return <button key={emoji} aria-label={`React ${emoji}`} aria-pressed={Boolean(reactions[key])}
                                onClick={() => toggleReaction(key)}>{emoji} {count + Number(Boolean(reactions[key]))}</button>;
                        })}</div>}
                    </div>
                </article>)}
            </div>
        </div>
        <form className="ch-composer" onSubmit={event => { event.preventDefault(); if (draft.trim()) { onSend(); setEmojiOpen(false); input.current.focus(); } }}>
            {emojiOpen && <div className="ch-emojis" aria-label="Emoji picker">{["💜", "🚀", "👍", "🔥", "👀", "✨"].map(emoji =>
                <button key={emoji} type="button" onClick={() => { setDraft(draft + emoji); setEmojiOpen(false); input.current.focus(); }}>{emoji}</button>)}</div>}
            <button className="ch-icon" type="button" aria-label="Choose an emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(!emojiOpen)}><Smile/></button>
            <input ref={input} type="text" aria-label="Message" autoComplete="off" value={draft} placeholder={room.draftOnly ? "Draft only · Sending unavailable" : "Message " + room.name + "…"} onChange={e => setDraft(e.target.value)}/>
            <button className="ch-send" type="submit" disabled={room.draftOnly || !draft.trim()} aria-label="Send message"><Send size={18}/></button>
        </form>
    </section>;
}
