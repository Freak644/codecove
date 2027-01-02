import {Sparkles} from "lucide-react";
import { useEffect, useState } from "react";
import { chat } from "./chatApi";

export const explanation =
    "Collection is disabled. When available, only new, non-disappearing text you author could be shared separately after redaction, with everyone’s consent and group permission. Switching off cancels pending contributions. It cannot undo completed model training. History stays unchanged.";

export default function Consent({compact=false}) {
    const [attempt, retry] = useState(0);
    const [choice, set] = useState();
    const [error, fail] = useState("");
    const [busy, wait] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        chat("consent", undefined, controller.signal)
            .then(result => { if (!controller.signal.aborted) set(result); })
            .catch((e) => {
                if (!controller.signal.aborted) fail(e.message);
            });
        return () => controller.abort();
    }, [attempt]);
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
    if (!choice) return error ? <p role="alert">{error} <button onClick={() => {
        fail("");
        retry(n => n+1);
    }}>Retry</button></p> : <div role="status" aria-busy="true" className="flex gap-2 items-center">
        {compact ? "AI collection" : "Share future messages for EchoNexy AI training"}
        <span className="wait-shape" style={{width:36,height:18}} aria-hidden="true"/>
    </div>;
    if (choice.eligible === false) return <div>
        <small>AI collection is off. Only adult accounts can opt in.</small>
        {choice.can_withdraw && <button type="button" disabled={busy} onClick={()=>update(false)}>Withdraw old preference</button>}
        {error && <p role="alert">{error}</p>}
    </div>;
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
