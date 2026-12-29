import { useState } from "react";
import { chat } from "./chatApi";

export default function Devices({ room, channel = room.channel }) {
    const [error, fail] = useState("");
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState("");
    const { members, ready, notice } = channel.devices;
    const { device:local, deviceError, mine, reviewDevices } = channel;
    if (deviceError) return <p role="status">{deviceError}</p>;
    async function revoke({ device, thumb }) {
        if (busy || !confirm("Revoke this device and rotate room keys?")) return;
        setBusy(true);
        fail("");
        setStatus("");
        try {
            const result = await chat("devices/control", { device, thumb, action: "revoke" });
            if (result.device !== device || result.thumb !== thumb || result.state !== "revoked")
                throw Error("Couldn't confirm revocation. Check the device list below.");
            setStatus("Device revoked.");
        } catch (e) {
            fail(e.message);
        } finally {
            setBusy(false);
            reviewDevices();
        }
    }
    return (
        <details
            className="ch-detail-section"
            style={{ overflowWrap: "anywhere" }}
            onToggle={(e) => {
                if (e.currentTarget.open) reviewDevices();
            }}
        >
            <summary>{room ? "Encryption devices" : "My encryption devices"} · {local?.state || "Connecting"}</summary>
            <p>
                Compare these fingerprints in person or over a trusted call. Clearing site data loses keys.
                Each site address has separate keys.
            </p>
            {error && <p role="alert">{error}</p>}
            {status && <p role="status">{status}</p>}
            {notice && <p>{notice}</p>}
            {mine?.error && mine.error !== notice && <p role="alert">{mine.error}</p>}
            <button type="button" disabled={busy} onClick={reviewDevices}>Check devices now</button>
            {(mine?.items || []).map((m) => (
                <p key={m.device}>
                    <strong>{m.device === local?.device ? "This browser" : m.state === "pending" ? "Hasn’t reopened chat" : m.state}</strong>
                    {m.origin && <> · {m.origin}</>}
                    <br/><code>{m.thumb}</code>
                    {m.device !== local?.device && m.state !== "revoked" && local?.state === "active" && (
                        <button type="button" disabled={busy} onClick={() => revoke(m)}>Revoke</button>
                    )}
                </p>
            ))}
            {room && ready && local?.state === "active" && (!room.group || room.me.role === "owner") && (
                <button
                    onClick={async () => {
                        if (!confirm("Start a fresh encryption epoch? Open polls will close.")) return;
                        try {
                            await chat("rooms/" + room.id + "/rotate", { epoch: room.epoch });
                        } catch (e) {
                            fail(e.message);
                        }
                    }}
                >
                    Refresh encryption keys
                </button>
            )}
            {room && members.map((m) => (
                <p key={m.thumb}>
                    {room.names[m.uid] || m.uid} · {m.thumb}
                </p>
            ))}
            {room && ready && local?.state === "active" && (
                <button
                    onClick={async () => {
                        try {
                            await local.trust(room.id, members, true);
                            location.reload();
                        } catch {
                            fail("Couldn’t save verified devices. Try again.");
                        }
                    }}
                >
                    I compared these fingerprints
                </button>
            )}
        </details>
    );
}
