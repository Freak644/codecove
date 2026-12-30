import { sessionFetch } from "../../lib/session.js";
export const reputation = { legendary: 4, hard: 3, medium: 2, easy: 1 };

export function rankedBadges(badges) {
    return badges.filter(badge => badge.achieved_at).sort((a,b) =>
        reputation[b.difficulty] - reputation[a.difficulty] ||
        Date.parse(b.achieved_at) - Date.parse(a.achieved_at) || a.code.localeCompare(b.code));
}

export const dateAt = day => new Date(day * 86400000);
export function calendarCells({ start, today, days }) {
    const offset = (dateAt(start).getUTCDay() + 6) % 7;
    return Array.from({ length: today - start + 1 }, (_, index) => {
        const day = start + index;
        const activity = days[day] || {};
        const count = Object.values(activity).reduce((a,b) => a+b, 0);
        return { day, count, activity, column: Math.floor((index + offset) / 7) + 1, row: (index + offset) % 7 + 1 };
    });
}

export function languagesByShare(languages) {
    const total = languages.reduce((sum, item) => sum + item.bytes, 0);
    if (!total) return [];
    const top = languages.slice(0,3);
    if (languages.length > 3) top.push({ name:"Other", bytes: languages.slice(3).reduce((sum,l) => sum + l.bytes, 0) });
    let cumulative = 0;
    return top.map(language => {
        const previous = Math.round(cumulative * 100 / total);
        cumulative += language.bytes;
        return { ...language, percent: Math.round(cumulative * 100 / total) - previous };
    });
}

export async function request(path, options = {}) {
    const response = await sessionFetch("/myServer/" + path, options);
    const data = await response.json().catch(() => null);
    if (!data) throw Object.assign(new Error("Unexpected server response."), {status:response.status});
    if (!response.ok || data.err) {
        const error = new Error(data.err || data.message || "Could not complete the request.");
        error.status = response.status;
        throw error;
    }
    return data;
}

export function save(path, method, body) {
    return request("writeUser/" + path, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
}
