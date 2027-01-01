import { Link } from "react-router-dom";
import { CodeXml, UsersRound } from "lucide-react";
import { avatarSrc } from "../../utils/avatar";
import Badges from "../../components/safety/Badges";
import ReadyImage from "../../components/loading/ReadyImage";

export function EventType({ kind }) {
    return kind === "meetup" ? (
        <>
            <UsersRound />
            Meetup
        </>
    ) : (
        <>
            <CodeXml />
            Hackathon
        </>
    );
}

export function Host({ host, profile = false }) {
    const src = avatarSrc(host.avatar);
    return (
        <div className="ev-host">
            {src ? (
                <ReadyImage src={src} alt="" className="ev-avatar" />
            ) : (
                <span className="ev-avatar">{host.name[0]}</span>
            )}
            <div>
                {profile && <small>Hosted by</small>}
                <strong>
                    {host.name} <Badges username={host.username} verified={host.verified} />
                </strong>
                <small>@{host.username}</small>
            </div>
            {profile && (
                <Link className="ev-btn" to={"/Lab/" + host.username}>
                    View profile
                </Link>
            )}
        </div>
    );
}

export function Loading({ state }) {
    return state.error ? (
        <div role="alert">
            {state.error}{" "}
            <button className="ev-btn" onClick={state.retry}>
                Retry
            </button>
        </div>
    ) : (
        <p role="status">Loading events…</p>
    );
}
