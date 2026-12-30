import { Rows } from "../../../components/loading/Shapes";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, LockKeyhole, RefreshCw, UserRoundPlus, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import socket from "../../../utils/socket";

async function write(path, method, body) {
    const response = await fetch("/myServer/writeUser/" + path, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok || result.err) throw new Error(result.err || "Could not save your decision.");
    return result;
}

export default function FollowRequests({ privateAccount, updateProfile }) {
    const [rows, setRows] = useState([]);
    const [next, setNext] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(null);
    const current = useRef(null);
    const section = useRef(null);
    const { hash, key } = useLocation();
    useEffect(() => {
        if (hash === "#follow-requests") {
            section.current.focus({ preventScroll: true });
            section.current.scrollIntoView({ block: "start" });
        }
    }, [hash, key]);

    const load = useCallback(async before => {
        current.current?.abort();
        const controller = new AbortController();
        current.current = controller;
        setLoading(true);
        setError("");
        try {
            const url = "/myServer/readUser/followRequests" + (before ? "?before=" + before : "");
            const response = await fetch(url, { signal: controller.signal });
            const result = await response.json();
            if (controller.signal.aborted) return;
            if (!response.ok) throw new Error(result.err || "Could not load requests.");
            setRows(previous => before ? [...previous, ...result.requests] : result.requests);
            setNext(result.next);
        } catch (err) {
            if (!controller.signal.aborted) setError(err.message);
        } finally {
            if (!controller.signal.aborted) setLoading(false);
        }
    }, []);

    useEffect(() => {
        const refresh = () => load();
        refresh();
        socket.on("followRequestsChanged", refresh);
        socket.on("connect", refresh);
        window.addEventListener("focus", refresh);
        return () => {
            current.current?.abort();
            socket.off("followRequestsChanged", refresh);
            socket.off("connect", refresh);
            window.removeEventListener("focus", refresh);
        };
    }, [load]);

    async function changePrivacy() {
        if (busy) return;
        setBusy("privacy");
        try {
            const result = await write("privacy", "PATCH", { private_ac: !privateAccount });
            updateProfile({ private_ac: result.private_ac });
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusy(null);
        }
    }

    async function decide({ requestId, username }, approve) {
        if (busy) return;
        setBusy(requestId);
        try {
            const result = await write("followRequest", "POST", { requestId, approve });
            setRows(previous => previous.filter(row => row.requestId !== requestId));
            if (result.approved) updateProfile({ follower_count: result.follower_count });
            toast.success((result.approved ? "Approved" : "Rejected") + " @" + username + "’s request.");
        } catch (err) {
            toast.error(err.message);
            void load();
        } finally {
            setBusy(null);
        }
    }

    return <section id="follow-requests" tabIndex={-1} ref={section} className="lab-requests bg-skin-surface text-skin-text" aria-label="Follow settings">
        <div className="lab-privacy">
            <LockKeyhole size={21} />
            <div><h2>Private account</h2>
                <p>Approve new followers before they can see your bio and badges. Public posts stay public.</p>
            </div>
            <button role="switch" aria-label="Private account" aria-checked={privateAccount}
                disabled={Boolean(busy)} onClick={changePrivacy}><span /></button>
        </div>
        <header>
            <UserRoundPlus size={21} /><h2>Follow requests</h2>
            {rows.length > 0 && <span>{rows.length}{next ? "+" : ""}</span>}
            <button onClick={() => load()} aria-label="Refresh requests" disabled={loading}><RefreshCw size={16} /></button>
        </header>
        {!privateAccount && rows.length > 0 && <p>Earlier requests still need your decision. New followers can follow directly.</p>}
        {error && <p role="alert">{error}</p>}
        {!rows.length && !loading && !error && <p className="lab-empty">No pending requests</p>}
        <ul aria-busy={loading}>
            {rows.map(row => <li key={row.requestId}>
                <Link to={"/Lab/" + encodeURIComponent(row.username)}>
                    <img src={row.avatar} alt="" />
                    <div><strong>{row.name || row.username}</strong><span>@{row.username}</span></div>
                </Link>
                <div className="lab-actions">
                    <button disabled={Boolean(busy)} onClick={() => decide(row,true)} aria-label={"Approve @" + row.username}>
                        <Check size={16} /> Approve
                    </button>
                    <button disabled={Boolean(busy)} onClick={() => decide(row,false)} aria-label={"Reject @" + row.username}>
                        <X size={16} /> Reject
                    </button>
                </div>
            </li>)}
        </ul>
        {loading && !rows.length && <Rows count={3} label="Loading requests"/>}
        {next && <button className="lab-more" disabled={loading} onClick={() => load(next)}>Load more</button>}
    </section>;
}
