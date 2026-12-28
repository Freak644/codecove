import { mentions, mentionLimit, mentionError } from "../../../../server/shared/mentions";

export default function MentionHint({ text }) {
    const names = mentions(text);
    return names.length > mentionLimit
        ? <span role="alert" className="text-sm text-red-400">{mentionError}</span>
        : <span className="text-xs text-skin-ptext">Markdown &amp; @mentions supported · {names.length}/2 people</span>;
}
