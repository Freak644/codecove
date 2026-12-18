import { sessionFetch } from "../../lib/session.js";
import { useEffect, useState } from "react";
import { designs } from "./catalog";

export function useCollection(username) {
    const [state, setState] = useState({});
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (username === null) return;
        const controller = new AbortController();
        async function load() {
            const url = "/myServer/readAchievement/collection" + (username ? "?username=" + encodeURIComponent(username) : "");
            try {
                const response = await sessionFetch(url, { signal:controller.signal });
                const data = await response.json();
                if (!response.ok) throw new Error(data.err || "Could not load achievements.");
                const badges = Object.keys(designs).map(code => data.badges.find(row => row.code === code)).filter(Boolean);
                if (!badges.length) throw new Error("Achievements are unavailable.");
                if (!controller.signal.aborted) setState({ username, data: { ...data, badges } });
            } catch (error) {
                if (!controller.signal.aborted) setState({ username, error:error.message });
            }
        }
        load();
        return () => controller.abort();
    }, [username, attempt]);
    return {
        ...(username === state.username ? state : {}),
        retry() { setState({}); setAttempt(n => n + 1); },
    };
}
