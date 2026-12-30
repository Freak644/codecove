import ReadyImage from "../../components/loading/ReadyImage";
import { AchievementWait } from "../../components/loading/PageWait";
import { debounceClick } from "../../utils/debounceFun.js";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, CircleCheck, ChevronLeft, ChevronRight, LockKeyhole, Sparkles, Trophy } from "lucide-react";
import { useCollection } from "./useCollection";
import { designs, goals } from "./catalog";
import BadgeViewer from "./BadgeViewer";
import "./achievements.css";

function Milestones({ badge, progress }) {
    if (badge.achieved_at) {
        const date = new Date(badge.achieved_at);
        return <p className="ach-earned"><CircleCheck size={18} /> Unlocked {date.toLocaleDateString(undefined,
            { month:"long", day:"numeric", year:"numeric" })}</p>;
    }
    if (!progress) return <p className="ach-state"><LockKeyhole size={15} /> Locked</p>;
    return <div className="ach-goals">
        {Object.entries(badge.conditions).map(([key, target]) => {
            const value = Math.min(progress[key] ?? 0, target);
            return <label key={key}>
                <span>{goals[key]}</span>
                <b>{value === target && <Check size={15} />} {value} <i>/ {target}</i></b>
                <progress value={value} max={target} />
            </label>;
        })}
    </div>;
}

export default function Achievements() {
    const { username } = useParams();
    const { data, error, retry } = useCollection(username);
    const [selected, select] = useState(null);
    const stage = useRef(null);
    if (!data && !error) return <AchievementWait/>;
    if (!data) return <main className="ach-page ach-wait text-skin-text" role="status">
        <><p>{error}</p><button onClick={debounceClick("achievements:retry:" + username, retry)}>Try again</button></>
    </main>;

    const { badges, progress, own } = data;
    const earned = badges.filter(b => b.achieved_at);
    const active = badges.find(b => b.code === selected) ?? earned.at(-1) ?? badges.at(-1);
    const design = designs[active.code];
    const position = badges.indexOf(active);
    const step = delta => select(badges[(position + delta + badges.length) % badges.length].code);

    return <main className="ach-page my-scroll text-skin-text">
        <div className="ach-wrap">
            <header className="ach-heading">
                <span className="ach-trophy"><Trophy size={26} /></span>
                <div>
                    <h1>Achievements</h1>
                    <Link to={"/Lab/" + encodeURIComponent(data.username)}>@{data.username}</Link>
                </div>
                <div className="ach-total">
                    <span><b>{earned.length}</b> / {badges.length} unlocked</span>
                    <progress aria-label="Badges unlocked" value={earned.length} max={badges.length} />
                </div>
            </header>
            <section ref={stage} className="ach-stage" style={{ "--shine":design.accent }} aria-label="Selected achievement">
                <BadgeViewer badge={active} />
                <div className="ach-detail" aria-live="polite">
                    <div className="ach-tags">
                        <span><Sparkles size={15} /> {active.difficulty}</span>
                        {!active.achieved_at && own && <span><LockKeyhole size={13} /> Locked</span>}
                    </div>
                    <h2>{design.name}</h2>
                    <p>{active.description}</p>
                    <Milestones badge={active} progress={progress} />
                </div>
                <div className="ach-switch">
                    <button aria-label="Previous badge" onClick={() => step(-1)}><ChevronLeft size={19} /></button>
                    <button aria-label="Next badge" onClick={() => step(1)}><ChevronRight size={19} /></button>
                </div>
            </section>
            <div className="ach-label">
                <h2>{own ? "Your collection" : "Badge collection"}</h2>
                {!own && <Link to="/Achievements">My achievements</Link>}
            </div>
            <div className="ach-grid">
                {badges.map(badge => {
                    const { accent, name } = designs[badge.code];
                    const unlocked = Boolean(badge.achieved_at);
                    const StateIcon = unlocked ? CircleCheck : LockKeyhole;
                    return <button type="button" key={badge.code} aria-pressed={badge === active}
                        aria-label={name + (unlocked ? ", unlocked" : ", locked")} style={{ "--shine":accent }}
                        onClick={() => {
                            select(badge.code);
                            if (stage.current.getBoundingClientRect().top < stage.current.closest(".ach-page").getBoundingClientRect().top) stage.current.scrollIntoView({ block:"start" });
                        }}>
                        <StateIcon className={unlocked ? "ach-done" : ""} size={15} />
                        <ReadyImage src={badge.badge_url} alt="" />
                        <strong>{name}</strong>
                        <span>{badge.difficulty}</span>
                    </button>;
                })}
            </div>
        </div>
    </main>;
}
