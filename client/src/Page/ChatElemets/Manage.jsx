import { GroupPhoto } from "./GroupPhoto";
import { useState } from "react";
import { explanation } from "./Consent";
import "./manage.css";

export function GroupForm({ room, submit }) {
    return (
        <form
            className="ch-controls"
            onSubmit={(e) => {
                e.preventDefault();
                submit(Object.fromEntries(new FormData(e.currentTarget)));
            }}
        >
            <input
                aria-label="Group title"
                name="title"
                maxLength={60}
                required
                defaultValue={room?.title}
                placeholder="Group title"
            />
            <input
                aria-label="Group handle"
                name="handle"
                pattern="@?[a-zA-Z0-9_]{6,50}"
                required
                defaultValue={room?.handle}
                placeholder="@handle (6–50 characters)"
            />
            <select
                aria-label="Group visibility"
                name="visibility"
                defaultValue={room?.visibility || "private"}
            >
                <option value="private">Private · hidden</option>
                <option value="public">Public · anyone can join</option>
            </select>
            <button>{room ? "Update group" : "Create group"}</button>
        </form>
    );
}

const powers = ["pin", "mute", "ban", "tag", "poll"];
const options = {
    images: "Allow images",
    files: "Allow files",
    polls: "Allow polls",
    member_polls: "Members can create polls",
    training: "Allow training contributions in this group",
};

export function Member({ item, me, run }) {
    const owner = me.role === "owner",
        same = item.uid === me.uid;
    const can = (p) => owner || (me.role === "admin" && me.powers.includes(p) && item.role === "member");
    const change = (action, value) => run(action, value, item.uid);
    const [minutes, duration] = useState(60);
    const muted = Date.parse(item.muted_until) > Date.now();
    return (
        <div className="ch-controls">
            <strong>@{item.name}</strong>
            <span className={"ch-badge ch-" + item.role}>
                {item.role} {item.tag_name}
            </span>
            {muted && <small>Muted until {new Date(item.muted_until).toLocaleString()}</small>}
            {item.state === "banned" ? (
                <>
                    <small>Ban ends {new Date(item.banned_until).toLocaleString()}</small>
                    <button onClick={() => change("unban")}>Unban</button>
                </>
            ) : (
                <>
                    {(can("tag") || (same && me.powers.includes("tag"))) && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                change("tag", e.currentTarget.elements.tag.value);
                            }}
                        >
                            <input
                                key={item.tag_name}
                                aria-label="Member tag"
                                name="tag"
                                maxLength={24}
                                defaultValue={item.tag_name}
                            />
                            <button>Save tag</button>
                        </form>
                    )}
                    {owner &&
                        !same &&
                        (item.role === "admin" ? (
                            <>
                                {powers.map((p) => (
                                    <label key={p}>
                                        <input
                                            type="checkbox"
                                            checked={item.powers.includes(p)}
                                            onChange={(e) =>
                                                change(
                                                    "admin",
                                                    e.target.checked
                                                        ? [...item.powers, p]
                                                        : item.powers.filter((x) => x !== p),
                                                )
                                            }
                                        />{" "}
                                        {p}
                                    </label>
                                ))}
                                <button onClick={() => change("demote")}>Demote</button>
                            </>
                        ) : (
                            <button onClick={() => change("admin", [])}>Make admin</button>
                        ))}
                    {!same && (can("mute") || can("ban")) && (
                        <>
                            <label>
                                Minutes{" "}
                                <input
                                    type="number"
                                    min="1"
                                    max="10080"
                                    value={minutes}
                                    onChange={(e) => duration(Number(e.target.value))}
                                />
                            </label>
                            {can("mute") && (
                                <button
                                    onClick={() =>
                                        change(muted ? "unmute" : "mute", muted ? undefined : minutes)
                                    }
                                >
                                    {muted ? "Unmute" : "Mute"}
                                </button>
                            )}
                            {can("ban") && <button onClick={() => change("ban", minutes)}>Ban</button>}
                        </>
                    )}
                    {owner && !same && <button onClick={() => change("remove")}>Remove</button>}
                </>
            )}
        </div>
    );
}

export function Manage({ room, me, run }) {
    const owner = me.role === "owner";
    if (me.state === "pending")
        return (
            <div className="ch-controls">
                <button onClick={() => run("accept")}>Accept request</button>
                <button onClick={() => run("reject")}>Reject request</button>
            </div>
        );
    return (
        <div className="ch-controls">
            {!room.group && <a href="/Settings?tab=privacy">Manage blocked users</a>}
            <button onClick={() => run("tab", me.tab === "Primary" ? "General" : "Primary")}>
                Move to {me.tab === "Primary" ? "General" : "Primary"}
            </button>
            {(owner || !room.group) && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        run("timer", Number(e.currentTarget.elements.hours.value));
                    }}
                >
                    <label>
                        Disappear after hours (0 = Off)
                        <input
                            key={room.timer}
                            name="hours"
                            type="number"
                            required
                            min="0"
                            max="168"
                            defaultValue={room.timer}
                        />
                    </label>
                    <button>Set timer</button>
                </form>
            )}
            {owner && room.group && (
                <>
                    <GroupPhoto room={room} run={run}/>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            run("invite", e.currentTarget.elements.username.value);
                        }}
                    >
                        <input
                            name="username"
                            aria-label="Invite by username"
                            placeholder="@username"
                            required
                        />
                        <button>Invite to group</button>
                    </form>
                    <GroupForm
                        key={room.handle + room.title + room.visibility}
                        room={room}
                        submit={(v) => run("settings", v)}
                    />
                    {Object.entries(options).map(([id, label]) => (
                        <label key={id}>
                            <input
                                type="checkbox"
                                checked={room[id]}
                                onChange={(e) => {
                                    if (id !== "training" || !e.target.checked || window.confirm(explanation))
                                        run(id, e.target.checked);
                                }}
                            />{" "}
                            {label}
                        </label>
                    ))}
                </>
            )}
            {room.group && !owner && <button onClick={() => run("leave")}>Leave group</button>}
        </div>
    );
}
