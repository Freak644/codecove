import {Sparkles} from "lucide-react";
import { useEffect, useState } from "react";
import { chat } from "./chatApi";

export const explanation =
    "Collection is disabled. When available, only new, non-disappearing text you author could be shared separately after redaction, with everyone’s consent and group permission. Switching off cancels pending contributions. It cannot undo completed model training. History stays unchanged.";

export default function Consent({compact=false}) {
    const [choice, set] = useState();
    const [error, fail] = useState("");
    const [busy, wait] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        chat("consent", undefined, controller.signal)
            .then(set)
            .catch((e) => {
                if (!controller.signal.aborted) fail(e.message);
            });
        return () => controller.abort();
    }, []);
    async function update(enabled) {
        if (enabled && !window.confirm(explanation)) return;
        wait(true);
        try {
            set(await chat("consent", { enabled, version: choice.version }));
            fail("");
        } catch (e) {
            fail(e.message);
        } finally {
            wait(false);
        }
    }
    if (compact) return <>
        <label className="ch-action" title={explanation}>
            <Sparkles/> AI collection
            <input aria-label="Share future messages for EchoNexy AI training" role="switch"
                type="checkbox" disabled={!choice || busy} checked={choice?.enabled ?? false}
                onChange={e=>update(e.target.checked)}/>
        </label>
        {choice?.enabled && <small>Preference saved. Collection is disabled.</small>}
        {error && <p role="alert">{error}</p>}
    </>;
    return (
        <div>
            <label>
                <input
                    type="checkbox"
                    checked={choice?.enabled ?? false}
                    disabled={!choice || busy}
                    onChange={(e) => update(e.target.checked)}
                />{" "}
                Share future messages for EchoNexy AI training
            </label>
            <small>{explanation}</small>
            {error && <p role="alert">{error}</p>}
        </div>
    );
}
