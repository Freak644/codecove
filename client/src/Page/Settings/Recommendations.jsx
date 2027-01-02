import { useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { request, save } from "../userProfile/profileData";

export default function Recommendations() {
    const [choice, setChoice] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const load = () =>
            request("readUser/recommendations", { signal: controller.signal })
                .then((data) => {
                    if (!controller.signal.aborted) setChoice(data);
                })
                .catch((err) => {
                    if (!controller.signal.aborted) setError(err.message);
                });
        load();
        return () => controller.abort();
    }, []);

    async function toggle() {
        setBusy(true);
        setError("");
        try {
            setChoice(await save("recommendations", "PATCH", { enabled: !choice.enabled }));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="cc-card">
            <h2>
                <Compass />
                Recommendations
            </h2>
            <p>Choose topics in Explore and Articles at any time.</p>
            {choice?.eligible && (
                <div className="cc-line">
                    <span>
                        Personalise articles with activity
                        <small>
                            Record likes, saves, comments, follows and profile visits to prioritise relevant
                            topics. Turning this off stops recording and using these signals. This does not
                            enable AI training.
                        </small>
                    </span>
                    <button
                        role="switch"
                        aria-label="Personalise articles with activity"
                        aria-checked={choice.enabled}
                        disabled={busy}
                        onClick={toggle}
                    >
                        <i />
                    </button>
                </div>
            )}
            {choice?.eligible === false && (
                <small>
                    Activity-based recommendations and training are off. Only adult accounts can opt in.
                </small>
            )}
            {error && <p role="alert">{error}</p>}
        </section>
    );
}
