import { useState } from "react";
export function PollForm({ send, close }) {
    const [question, set] = useState(""),
        [lines, edit] = useState("");
    return (
        <form
            className="ch-composer"
            onSubmit={async (e) => {
                e.preventDefault();
                if (
                    await send("poll", {
                        question,
                        options: lines
                            .split("\n")
                            .map((x) => x.trim())
                            .filter(Boolean),
                    })
                )
                    close();
            }}
        >
            <input
                aria-label="Poll question"
                placeholder="Question"
                value={question}
                maxLength={180}
                onChange={(e) => set(e.target.value)}
            />
            <textarea className="my-scroll-visible"
                aria-label="Poll options"
                placeholder="2–8 options, one per line"
                value={lines}
                maxLength={1448}
                onChange={(e) => edit(e.target.value)}
            />
            <button>Post poll</button>
            <button type="button" onClick={close}>
                Cancel
            </button>
        </form>
    );
}
export function Poll({ m, room, chat }) {
    const related = chat.messages.filter((x) => x.poll === m.id);
    const closed =
        !room.polls || room.epoch !== m.epoch || m.closed || related.some((x) => x.kind === "close");
    const voted = related.some((x) => x.kind === "vote" && x.who === "me");
    return (
        <div className="ch-bubble" aria-label="Poll">
            {m.options.map((option, i) => (
                <div key={option}>
                    <button
                        disabled={!chat.enabled || chat.busy || closed || voted}
                        onClick={() => chat.send("vote", i, m.id)}
                    >
                        {option} · {related.filter((x) => x.choice === i).length}
                    </button>
                </div>
            ))}
            <small>{closed ? "Closed" : "One vote · counts from loaded messages"}</small>
            {!closed && (room.me.role === "owner" || m.who === "me") && (
                <button onClick={() => chat.send("close", true, m.id)}>Close poll</button>
            )}
        </div>
    );
}
