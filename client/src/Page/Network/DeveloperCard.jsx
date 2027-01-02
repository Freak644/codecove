import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Folder } from "lucide-react";
import ReadyImage from "../../components/loading/ReadyImage";
import { avatarSrc } from "../../utils/avatar";
import { Language } from "./Languages";

const hues = [267, 179, 211, 6, 245, 153, 312, 32, 190, 226];

function Cover({ username }) {
    let seed = 0;
    for (const char of username) seed = (Math.imul(seed, 31) + char.codePointAt(0)) >>> 0;
    const offset = seed % 105;
    const flip = seed % 2 ? "scale(-1 1)" : "";
    return (
        <svg
            aria-hidden="true"
            className="net-cover"
            viewBox="0 0 360 60"
            preserveAspectRatio="none"
            style={{ "--hue": hues[(seed >>> 4) % hues.length] }}
        >
            <g transform={flip} style={{ transformOrigin: "center" }}>
                {Array.from({ length: 21 }, (_, i) => {
                    const x = offset - 150 + i * 3;
                    const y = i * 8 - 84;
                    return (
                        <path
                            key={i}
                            d={`M${x - 100} ${y + 42} c65 25 80 4 133 -13 s84 -46 133 2 s80 39 104 -10 s83 -28 124 -19 s70 3 113 -23`}
                        />
                    );
                })}
            </g>
        </svg>
    );
}

export default function DeveloperCard({ developer, selected }) {
    const { username, avatar, bio, name, projects, languages } = developer;
    const src = avatarSrc(avatar, 178);
    const [failed, setFailed] = useState("");
    const [expanded, setExpanded] = useState(false);
    const ordered = [...selected, ...languages.filter((name) => !selected.includes(name))];
    const shown = expanded ? ordered : ordered.slice(0, 3);
    return (
        <article className="net-card">
            <Cover username={username} />
            <div className="net-identity">
                {src && failed !== src ? (
                    <ReadyImage
                        className="net-avatar"
                        alt=""
                        loading="lazy"
                        src={src}
                        onError={() => setFailed(src)}
                    />
                ) : (
                    <span className="net-avatar" aria-hidden="true">
                        {(name || username).slice(0, 1).toUpperCase()}
                    </span>
                )}
                <div>
                    <h2 title={name}>{name || username}</h2>
                    <p title={"@" + username}>@{username}</p>
                </div>
            </div>
            <p className="net-bio">{bio}</p>
            <div className="net-badges">
                {shown.map((language) => (
                    <span key={language}>
                        <Language name={language} />
                    </span>
                ))}
                {ordered.length > 3 && (
                    <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                        {expanded ? "Show less" : "+" + (ordered.length - 3) + " more"}
                    </button>
                )}
            </div>
            <footer>
                <span>
                    <Folder size={18} />
                    {projects.toLocaleString()} public {projects === 1 ? "project" : "projects"}
                </span>
                <Link to={"/Lab/" + encodeURIComponent(username)} aria-label={"View profile of @" + username}>
                    View profile <ArrowUpRight size={17} />
                </Link>
            </footer>
        </article>
    );
}
