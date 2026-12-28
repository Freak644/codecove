import { useEffect, useState } from "react";
import { chat } from "./chatApi";

export default function Devices({ room }) {
    const [local, set] = useState(),
        [mine, list] = useState([]),
        [error, fail] = useState("");
    const { members, ready, notice } = room.channel.devices;
    const { device, deviceError } = room.channel;
    async function refresh() {
        if (!device) return;
        try {
            const { devices } = await chat("devices");
            const state = devices.find((m) => m.device === device.device)?.state;
            set({ ...device, state });
            list(devices);
            fail("");
        } catch (e) {
            fail(e.message || "Device unavailable");
        }
    }
    useEffect(() => {
        refresh();
    }, [room.id, room.epoch, device]);
    if (deviceError) return <p role="status">{deviceError}</p>;
    async function control({ device, thumb }, action) {
        if (
            !confirm(
                action === "approve"
                    ? "Have you compared this exact fingerprint on your other device?"
                    : "Revoke this device and rotate room keys?",
            )
        )
            return;
        try {
            await chat("devices/control", { device, thumb, action });
            await refresh();
        } catch (e) {
            fail(e.message);
        }
    }
    return (
        <details
            className="ch-detail-section"
            style={{ overflowWrap: "anywhere" }}
            onToggle={(e) => {
                if (e.currentTarget.open) refresh();
            }}
        >
            <summary>Encryption devices · {local?.state || "Connecting"}</summary>
            <p>
                Compare these fingerprints in person or over a trusted call. Clearing site data loses keys.
                Reload after approval.
            </p>
            {error && <p role="alert">{error}</p>}
            {notice && <p>{notice}</p>}
            {mine.map((m) => (
                <p key={m.device}>
                    {m.device === local?.device ? "This browser" : m.state} · {m.thumb}
                    {m.device !== local?.device && m.state !== "revoked" && local?.state === "active" && (
                        <>
                            {m.state === "pending" && (
                                <button onClick={() => control(m, "approve")}>Approve</button>
                            )}
                            <button onClick={() => control(m, "revoke")}>Revoke</button>
                        </>
                    )}
                </p>
            ))}
            {ready && local?.state === "active" && (!room.group || room.me.role === "owner") && (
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
            {members.map((m) => (
                <p key={m.thumb}>
                    {room.names[m.uid] || m.uid} · {m.thumb}
                </p>
            ))}
            {ready && local?.state === "active" && (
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
