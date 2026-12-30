import { useEffect, useRef, useState } from "react";
import { chat } from "./chatApi";
import { b64 } from "./vault";
import { display, prepare } from "./content";

async function wire(room, local, kind, content, poll) {
    await display(kind, content);
    const { header, frame, digest } = await local.exclusive(() => local.encrypt(room, kind, content, poll));
    const { uid, room: rid, ...fields } = header;
    const body = { ...fields, digest };
    if (frame.length <= 2450) return { ...body, frame: b64(frame) };
    const count = Math.ceil(frame.length / 4500);
    for (let index = 0; index < count; index++) {
        const start = index * 4500;
        await chat("rooms/" + rid + "/parts", {
            ...body,
            index,
            data: b64(frame.slice(start, start + 4500)),
        });
    }
    return { ...body, count };
}
export default function useMessages(room) {
    const { identity: local, tick, revision } = room.channel;
    const [received, markReceived] = useState(false);
    const [messages, set] = useState([]),
        [more, page] = useState(false),
        [busy, pending] = useState(false);
    const [error, fail] = useState(""),
        [typing, show] = useState(false),
        [receipts, update] = useState([]);
    const cursor = useRef(0),
        last = useRef(0),
        oldest = useRef(),
        timeout = useRef(),
        sent = useRef(""),
        lock = useRef(false);
    const path = "rooms/" + room.id + "/";
    const active =
        local && room.me.uid === local.uid && room.me.state === "active" && !room.channel.devices.waiting;
    const enabled =
        active &&
        room.channel.devices.ready &&
        (!room.me.muted_until || Date.parse(room.me.muted_until) <= Date.now());
    const visible = () =>
        room.visible !== false && !document.hidden && document.querySelector(".ch-composer")?.getClientRects().length > 0;
    async function sync(older = false) {
        if (!active) return;
        try {
            await local.exclusive(async () => {
                let again;
                do {
                    const after = older ? 0 : cursor.current;
                    const result = await chat(
                        path + "messages?" + (older ? "before=" + oldest.current : "after=" + after),
                    );
                    update(result.receipts);
                    clearTimeout(timeout.current);
                    show(result.typing);
                    timeout.current = setTimeout(() => show(false), 4000);
                    const rows = result.items.sort((a, b) => a.seq - b.seq);
                    const batch = [];
                    for (const row of rows) {
                        const record = result.groups.find((g) => g._id === row.gid);
                        try {
                            const content = await local.decrypt(row, record);
                            const rendered = await display(row.kind, content);
                            batch.push({
                                ...rendered,
                                id: row.seq,
                                uid: row.uid,
                                who: row.uid === local.uid ? "me" : row.uid,
                                kind: row.kind,
                                poll: row.poll,
                                epoch: row.epoch,
                                closed: row.closed,
                                expiry: Date.parse(row.expires_at),
                                at: row.accepted_at,
                                time: new Date(row.accepted_at).toLocaleTimeString(),
                            });
                        } catch (e) {
                            fail(
                                e.message?.includes("fingerprint mismatch")
                                    ? e.message
                                    : "A message could not be verified on this device.",
                            );
                        }
                    }
                    if (!after) {
                        oldest.current = result.cursor;
                        page(result.more);
                    }
                    if (!older)
                        cursor.current = Math.max(
                            cursor.current,
                            ...rows.map((x) => x.seq),
                            result.cursor || 0,
                        );
                    markReceived(true);
                    if (batch.length) set((prev) => (older ? [...batch, ...prev] : [...prev, ...batch]));
                    again = !older && after && result.more;
                } while (again);
            });
        } catch (e) {
            fail(e.message);
        }
    }
    useEffect(() => {
        if (!active) return;
        // Coalesce adjacent socket and policy notifications into one cursor read.
        const timer = setTimeout(() => sync(), 60);
        return () => clearTimeout(timer);
    }, [active, tick, revision]);
    useEffect(() => {
        const timer = setInterval(
            () =>
                set((old) =>
                    old.some((x) => x.expiry <= Date.now())
                        ? old.filter((x) => !(x.expiry <= Date.now()))
                        : old,
                ),
            750,
        );
        return () => {
            clearInterval(timer);
            clearTimeout(timeout.current);
        };
    }, []);
    useEffect(() => {
        const incoming = messages.findLast((m) => m.who !== "me");
        function notify() {
            if (!incoming || !active) return;
            const receipt = { seq: incoming.id, read: visible() };
            const key = JSON.stringify(receipt);
            if (sent.current === key) return;
            sent.current = key;
            chat(path + "receipts", receipt).catch(() => {
                sent.current = "";
            });
        }
        notify();
        document.addEventListener("visibilitychange", notify);
        return () => document.removeEventListener("visibilitychange", notify);
    }, [messages, active, tick, room.visible]);
    async function send(kind, content, poll = null) {
        if (!enabled || lock.current) return false;
        lock.current = true;
        pending(true);
        fail("");
        try {
            if (kind === "attachment") ({ kind, content } = await prepare(content, room));
            const body = await wire(room, local, kind, content, poll);
            await room.channel.send(body);
            await sync();
            return true;
        } catch (e) {
            fail(e.message || "Unable to send securely");
            return false;
        } finally {
            pending(false);
            lock.current = false;
        }
    }
    function indicate() {
        if (!enabled || Date.now() - last.current < 4100) return;
        last.current = Date.now();
        chat(path + "typing", {}).catch(() => {});
    }
    return {
        enabled,
        loading: Boolean(active && !received && !error),
        messages,
        more,
        older: () => sync(true),
        busy,
        error,
        send,
        typing,
        indicate,
        receipts,
    };
}
