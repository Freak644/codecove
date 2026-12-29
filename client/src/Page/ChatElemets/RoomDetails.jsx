import Devices from "./Devices";
import { Manage, Member } from "./Manage";
import { useState } from "react";
import {
    BadgeCheck,
    ChevronDown,
    ChevronRight,
    Download,
    FileText,
    Image as ImageIcon,
    PanelRightClose,
    Users,
} from "lucide-react";
import { Avatar, fileHref } from "./ChatRow";

export default function RoomDetails({ room, people, onClose, run, page }) {
    const [expanded, setExpanded] = useState("files");
    const files = room.sharedFiles || [];
    return (
        <aside className="ch-details ch-glass my-scroll-visible" aria-label="Conversation details">
            <div className="ch-cover">
                <button className="ch-icon" onClick={onClose} aria-label="Hide conversation details">
                    <PanelRightClose />
                </button>
            </div>
            <div className="ch-details-body">
                <Avatar item={room} />
                <h2>
                    {room.name} {room.id === "squad" && <BadgeCheck size={18} />}
                </h2>
                <p className="ch-detail-type">{room.group ? "Group conversation" : "Direct message"}</p>
                <p className="ch-summary">{room.summary}</p>
                <Manage room={room} me={room.me} run={run} />
                {room.me.state === "active" && <Devices room={room} />}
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
                                        key={file.name}
                                    >
                                        {file.url ? <ImageIcon /> : <FileText />}
                                        {file.name}
                                        <Download />
                                    </a>
                                ))
                            ) : (
                                <p>No shared files yet.</p>
                            ))}
                    </section>
                ))}
            </div>
        </aside>
    );
}
