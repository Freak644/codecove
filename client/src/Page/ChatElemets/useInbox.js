import {useEffect, useRef, useState} from "react";
import {chat} from "./chatApi";
import {checkChatResponse} from "./chatResponse";

// Only directory metadata. Message bodies, keys and directory tickets never enter this cache.
function snapshot(uid, value) {
    return new Promise((resolve,reject)=>{
        const open = indexedDB.open("echo-inbox",1);
        open.onupgradeneeded = () => open.result.createObjectStore("pages");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const store = db.transaction("pages",value ? "readwrite" : "readonly").objectStore("pages");
            const op = value ? store.put(value,uid) : store.get(uid);
            op.onsuccess = () => resolve(op.result);
            op.onerror = () => reject(op.error);
            db.close();
        };
    });
}

function normalize(data) {
    return {
        uid:data.uid, revision:data.revision, savedAt:Date.now(), cursors:data.cursors || {},
        items:data.items.map(r=>{
            const profile=data.profiles?.[r.peer];
            return profile ? {...r,avatar:profile.avatar,handle:profile.handle,name:profile.display} : r;
        })
    };
}

function applyActivity(page, msg) {
    const row = msg.activity;
    if (!page || !row || page.revision !== msg.previous || page.paged ||
        !Number.isSafeInteger(row.seq) || typeof row.unread !== "boolean" ||
        !Number.isFinite(Date.parse(row.at)) || (row.expires && !Number.isFinite(Date.parse(row.expires)))) return;
    const prior = page.items.find(r=>r.id===row.id);
    if (!prior || prior.blocked || prior.seq > row.seq) return;
    const items = page.items.map(r=>r!==prior ? r :
        {...r, seq:row.seq, at:row.at, unread:row.unread, expires:row.expires});
    items.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at) || b.id.localeCompare(a.id));
    const cursors = {...page.cursors};
    if (cursors[prior.tab]) cursors[prior.tab] = items.findLast(r=>r.tab===prior.tab).id;
    return {...page, items, cursors, revision:msg.revision};
}

export default function useInbox(viewer) {
    const [page,set] = useState(null);
    const [error,fail] = useState("");
    const [attempt,retry] = useState(0);
    const [loading,busy] = useState(true);
    const latest = useRef(null);
    const load = useRef(null);
    useEffect(()=>{
        const controller = new AbortController();
        const {signal} = controller;
        let socket, reconnect, start, attempts=0, working=false, queued=false, wanted;
        latest.current=null;
        set(null);
        busy(true);
        fail("");
        async function fetchPage(tab="All", after="") {
            if (signal.aborted) return;
            if (working) {queued=true;return;}
            working=true;
            busy(true);
            try {
                const data=normalize(await chat("inbox?tab="+tab+"&after="+after,undefined,signal));
                if (signal.aborted) return;
                const old=latest.current;
                if ((viewer && viewer!==data.uid) || (old && old.uid!==data.uid))
                    throw Error("Account changed. Reload Messages.");
                if (after && old) {
                    if (old.revision!==data.revision) {
                        wanted=data.revision;
                        queued=true;
                        return;
                    }
                    data.paged=true;
                    data.items=[...new Map([...old.items,...data.items].map(r=>[r.id,r])).values()];
                    data.cursors={...old.cursors,...data.cursors};
                } else if(data.revision) snapshot(data.uid,data).catch(()=>{});
                latest.current=data;
                set(data);
                fail("");
            } catch(e) {
                if(!signal.aborted) fail(e.message);
            } finally {
                working=false;
                if (!signal.aborted) {
                    busy(false);
                    if(queued && wanted!==latest.current?.revision) fetchPage();
                    queued=false;
                }
            }
        }
        load.current=fetchPage;
        const cached = viewer ? snapshot(viewer).catch(()=>null) : Promise.resolve(null);
        function connect(){
            if(signal.aborted) return;
            const ws = socket = new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host+"/api/chat/v1/live");
            ws.onopen=()=>signal.aborted ? ws.close() : ws.send("inbox");
            ws.onmessage=async e=>{
                if(signal.aborted || socket!==ws) return;
                let msg;
                try {msg=JSON.parse(e.data);} catch {return;}
                if(msg?.v!==1 || msg.type!=="inbox" || !msg.revision || (viewer && msg.uid!==viewer)) return;
                attempts=0;
                wanted=msg.revision;
                clearTimeout(start);
                const saved=await cached;
                if(signal.aborted || wanted!==msg.revision || socket!==ws) return;
                if(!latest.current && !working && saved?.uid===msg.uid && saved.revision===wanted
                    && Date.now()-saved.savedAt < 300000){
                    try {
                        checkChatResponse("inbox",saved);
                        latest.current=saved;
                        set(saved);
                        busy(false);
                        return;
                    } catch { /* Discard incompatible snapshots. */ }
                }
                if(latest.current?.revision===wanted) return;
                const next = !working && applyActivity(latest.current,msg);
                if (!next) return fetchPage();
                latest.current=next;
                set(next);
                fail("");
                snapshot(next.uid,next).catch(()=>{});
            };
            ws.onclose=()=>{
                if(signal.aborted || socket!==ws) return;
                reconnect=setTimeout(connect, Math.min(30000,1000*2**Math.min(5,attempts++))*(1+Math.random()));
            };
        }
        const initial=setTimeout(()=>{
            connect();
            // HTTP still works when the gateway is unable to upgrade.
            start=setTimeout(fetchPage,viewer ? 1200 : 0);
        },0);
        return ()=>{
            controller.abort();
            clearTimeout(initial);
            clearTimeout(start);
            clearTimeout(reconnect);
            if(socket?.readyState===1)socket.close();
        };
    },[viewer,attempt]);
    return {rooms:page?.items || [], account:page?.uid || viewer, cursors:page?.cursors || {},
        error, loading, retry:()=>retry(n=>n+1), more:(tab)=>load.current?.(tab,page.cursors[tab]),
        reload:()=>load.current?.()};
}
