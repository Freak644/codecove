import {ReportButton} from "../../components/safety/Reports";
import BlockUser from "./BlockUser";
import Consent from "./Consent";
import Devices from "./Devices";
import { Manage, Member } from "./Manage";
import { useState } from "react";
import {
    Folder, Clock3,
    ChevronDown,
    ChevronRight,
    Download,
    FileText,
    Image as ImageIcon,
    CodeXml,
    Users,
} from "lucide-react";
import { Avatar, fileHref } from "./ChatRow";

export default function RoomDetails({ room, people, onClose, run, page, onBackground, onBlock }) {
    const [expanded, setExpanded] = useState("files");
    const files = room.sharedFiles || [];
    const destination=room.me.tab==="Primary"?"General":"Primary";
    const active=room.me.state==="active";
    return (
        <aside className="ch-details ch-glass my-scroll-visible" aria-label="Conversation details">
            <div className="ch-cover">
                <button className="ch-icon" onClick={onClose} aria-label="Hide conversation details">
                    <ChevronRight />
                </button>
            </div>
            <div className="ch-details-body">
                <Avatar item={room} />
                <h2>{room.name}</h2>
                <p className="ch-detail-type">@{room.handle}</p>
                {active && <>
                    <section className="ch-detail-section">
                        <h3>Conversation</h3>
                        <button className="ch-action" onClick={()=>run("tab",destination)}>
                            <Folder/> Move to {destination}<ChevronRight/>
                        </button>
                        <button className="ch-action" onClick={onBackground}>
                            <ImageIcon/> Background <span className="ch-swatch"/><ChevronRight/>
                        </button>
                    </section>
                    <section className="ch-detail-section">
                        <h3>Privacy</h3>
                        <label className="ch-action"><Clock3/>Disappearing messages
                            <select aria-label="Disappearing messages" value={room.timer || 0}
                                disabled={room.group && room.me.role!=="owner"}
                                onChange={e=>run("timer", Number(e.target.value))}>
                                {Array.from({length:169},(_,h)=><option key={h} value={h}>{h?h+"h":"Off"}</option>)}
                            </select>
                        </label>
                        <Consent compact/>
                        <Devices room={room}/>
                    </section>
                </>}
                {room.group&&room.visibility==="public"&&<ReportButton kind="group" target={room._id}/>}<Manage room={room} me={room.me} run={run} />
                {room.tags && (
                    <div className="ch-tags">
                        {room.tags.map((tag) => (
                            <span key={tag}>#{tag}</span>
                        ))}
                    </div>
                )}
                {[
                    ...(room.group ? [["members", "Members", Users, room.members.length]] : []),
                    ["files", "Shared files", FileText, files.length],
                ].map(([key, label, Icon, count]) => (
                    <section className="ch-detail-section" key={key}>
                        <button
                            onClick={() => setExpanded(expanded === key ? "" : key)}
                            aria-expanded={expanded === key}
                        >
                            <Icon size={16} />
                            {label}
                            <small>{count}</small>
                            {expanded === key ? <ChevronDown /> : <ChevronRight />}
                        </button>
                        {expanded === key &&
                            (key === "members" ? (
                                <ul>
                                    {room.members.map((id) => (
                                        <li key={id}>
                                            <Member item={people[id]} me={room.me} run={run} />
                                        </li>
                                    ))}
                                    {room.next && (
                                        <li>
                                            <button onClick={() => page(room.next)}>More members</button>
                                        </li>
                                    )}
                                    <li>
                                        <button onClick={() => page("")}>First page</button>
                                    </li>
                                </ul>
                            ) : files.length ? (
                                files.map((file) => (
                                    <a
                                        className="ch-detail-file"
                                        href={fileHref(file)}
                                        download={file.name}
                                        key={file.id}
                                    >
                                        <span className="ch-doc">{file.url ? <ImageIcon /> : <CodeXml />}</span>
                                        <span>{file.name}<small>{file.type}</small></span>
                                        <Download />
                                    </a>
                                ))
                            ) : (
                                <p>No shared files yet.</p>
                            ))}
                    </section>
                ))}
                {!room.group && room.handle && <section className="ch-detail-section">
                    <BlockUser handle={room.handle} refresh={onBlock}/>
                </section>}
            </div>
        </aside>
    );
}
