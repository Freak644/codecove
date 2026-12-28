import { useEffect, useId, useState } from "react";
import { alertsEnabled, browserPermission, setBrowserAlerts } from "../../../utils/notificationSender";

function status(uid) {
    return { permission: browserPermission(), enabled: alertsEnabled(uid) };
}

export default function BrowserNotifications({ uid, id }) {
    const description = useId();
    const [{ permission, enabled }, setStatus] = useState(() => status(uid));
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => {
        const sync = () => {
            setError("");
            setStatus(status(uid));
        };
        window.addEventListener("storage", sync);
        window.addEventListener("focus", sync);
        document.addEventListener("visibilitychange", sync);
        return () => {
            window.removeEventListener("storage", sync);
            window.removeEventListener("focus", sync);
            document.removeEventListener("visibilitychange", sync);
        };
    }, [uid]);

    async function toggle() {
        setPending(true);
        setError("");
        try {
            await setBrowserAlerts(uid, !enabled);
            if (!enabled && browserPermission() === "default") setError("Permission dismissed. Alerts are off.");
        } catch {
            setError("Couldn’t save this setting. Check site permissions and browser storage.");
        } finally {
            setStatus(status(uid));
            setPending(false);
        }
    }

    const blocked = permission === "denied" || permission === "unsupported";
    const help = permission === "denied"
        ? "Blocked by your browser. Allow notifications in site settings, then turn this on."
        : permission === "unsupported" ? "Browser alerts are unavailable here. Your in-app inbox still works."
        : "Get alerts on this browser while EchoNexy is open in the background.";

    return <div id={id} className="mt-2 rounded-lg border border-gray-500/30 bg-violet-500/5 p-3">
        <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Browser notifications</span>
            <button type="button" role="switch" aria-label="Browser notifications" aria-describedby={description}
                aria-checked={enabled} disabled={!uid || pending || blocked} onClick={toggle}
                className="group flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full bg-slate-600 p-1 transition-colors aria-checked:bg-violet-600 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-violet-400">
                <span className="size-5 rounded-full bg-white transition-transform group-aria-checked:translate-x-5" />
            </button>
        </div>
        <p id={description} role="status" className="mt-1 text-xs text-skin-ptext">
            {pending ? "Waiting for your browser…" : error || help}
        </p>
    </div>;
}
