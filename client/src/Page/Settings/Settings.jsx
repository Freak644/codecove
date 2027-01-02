import Recommendations from "./Recommendations";
import Status from "../../components/safety/Status";
import {handleLogoutGlobal} from "../../hooks/useLogout";
import ReadyImage from "../../components/loading/ReadyImage";
import { SettingsBodyWait, settingsTabs as tabs } from "../../components/loading/PageWait";
import Consent from "../ChatElemets/Consent";
import { useEffect, useState, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Ban, Check, ChevronRight, Copy, Fingerprint, Ghost, History, Laptop, LockKeyhole,
    Mail, MessageSquare, MonitorSmartphone, Palette, ShieldCheck, Smartphone, UserRound, X } from "lucide-react";
import { toast } from "react-toastify";
import { request } from "../userProfile/profileData";
import { avatarSrc } from "../../utils/avatar";
import { UnivuUserInfo } from "../../lib/basicUserinfo";
import Activity from "./Activity";
import VerifyDialog from "./VerifyDialog";
import Skyline from "./Skyline";
import "./settings.css";
import TwoFactor from "./TwoFactor";



function preferences(user) {
    return {audience:user.audience || "everyone", ghost:!!user.ghost, online:!!(user.show_online ?? true), seen:!!user.show_seen,
        nameColor:user.name_color || "#c4b5fd", bubbleColor:user.bubble_color || "#513c94"};
}

export default function Settings({limited=false}) {
    const [params] = useSearchParams();
    const section = params.get("tab");
    const available={...tabs,status:["Account status",ShieldCheck]};
    const choices=Object.entries(available).filter(([id])=>!limited||["status","security","privacy","sessions"].includes(id));
    const tab=choices.some(([id])=>id===section)?section:limited?"status":"profile";
    const [data,setData]=useState(null);
    const [error,setError]=useState("");
    const [version,reload]=useState(0);
    const [action,confirm]=useState(null);
    const scroll = useRef();
    useEffect(()=>{scroll.current.scrollTop=0;},[tab]);
    useEffect(()=>{
        const controller=new AbortController();
        request("readUser/settings",{signal:controller.signal}).then(result=>{
            if(!controller.signal.aborted) { setData(result); setError(""); }
        }).catch(err=>{ if(!controller.signal.aborted) setError(err.message); });
        return ()=>controller.abort();
    },[version]);
    function done(result) {
        if(["profileDetails","email"].includes(action.path)) {
            const {userInfo,setInfo}=UnivuUserInfo.getState();
            setInfo({...userInfo,...result});
        }
        confirm(null);
        toast.success(action.title + " · Done");
        reload(v=>v+1);
    }
    const user=data?.user;
    return <main ref={scroll} className="cc-settings my-scroll-visible">
        <div className="cc-wrap">
            <div className="cc-top"><h1>Settings</h1>
                {limited?<button onClick={handleLogoutGlobal}>Log out</button>:user && <Link to={"/Lab/"+user.username}>View profile <ArrowUpRight/></Link>}
            </div>
            <nav className="my-scroll-x" aria-label="Settings">{choices.map(([id,choice])=>{
                const [title,Icon]=choice;
                return (
                <Link key={id} to={"?tab="+id} aria-current={tab===id?"page":undefined}><Icon/>{title}</Link>);})}</nav>
            {error && <p role="alert">{error} <button onClick={()=>reload(v=>v+1)}>Retry</button></p>}
            {tab==="status"&&<Status limited={limited}/>}
            {tab!=="status"&&!user && !error && <SettingsBodyWait tab={tab}/>}
            {user && <div key={tab}>
                {tab==="profile" && <Profile data={data} confirm={confirm}/>}
                {tab==="security" && <TwoFactor user={user} onChange={enabled=>{
                    setData(previous=>({...previous,devices:previous.devices.filter(device=>device.current),
                        user:{...previous.user,twoFactorEnabled:enabled}}));
                }}/>}
                {tab==="sessions" && <Sessions devices={data.devices} confirm={confirm}/>}
                {tab==="activity" && <Activity/>}
                {tab==="privacy" && <Privacy data={data} confirm={confirm}/>}
                {tab==="chat" && <ChatStyle user={user} confirm={confirm}/>}
            </div>}
            {action && <VerifyDialog user={user} action={action} close={()=>confirm(null)} done={done}/>}
        </div>
    </main>;
}

function Portrait({user}) {
    return <span className="cc-face">{user.avatar ? <ReadyImage alt="" src={avatarSrc(user.avatar,114)}/> : user.username[0].toUpperCase()}</span>;
}

function Profile({data:{user,devices},confirm}) {
    const [draft,set]=useState({});
    const value=key=>draft[key] ?? user[key] ?? "";
    function input(key,title,maxLength,placeholder,type="text") {
        const Tag=key==="bio"?"textarea":"input";
        return <label>{title}
            <Tag className={Tag === "textarea" ? "my-scroll-visible" : undefined} type={type} required={key==="name"} value={value(key)} maxLength={maxLength} placeholder={placeholder}
                onChange={e=>set({...draft,[key]:e.target.value})}/>
            {key==="bio" && <small>{value(key).length} / 100</small>}
        </label>;
    }
    const fields=Object.fromEntries(["name","bio","website","location"].map(key=>[key,value(key)]));
    const dirty=Object.keys(fields).some(key=>fields[key] !== (user[key] ?? ""));
    return <>
        <div className="cc-banner">
            <Skyline/>
            <div className="cc-identity"><Portrait user={user}/><div><h2>{value("name") || user.username}</h2><span>@{user.username}</span></div></div>
        </div>
        <div className="cc-grid">
            <form className="cc-card" onSubmit={event=>{
                event.preventDefault();
                confirm({title:"Save profile",path:"profileDetails",body:fields});
            }}>
                <h2><UserRound/>Public profile</h2>
                {input("name","Display name",50,"Your name")}
                {input("bio","Bio",100,"What are you building?")}
                <div className="cc-pair">
                    {input("location","Location",80,"City, country")}
                    {input("website","Website",512,"https://example.com","url")}
                </div>
                <div className="cc-actions">
                    {dirty && <button type="button" onClick={()=>set({})}>Discard</button>}
                    <button disabled={!dirty} className="cc-primary"><Check/>Save changes</button>
                </div>
            </form>
            <aside>
                <section className="cc-card">
                    <h2><Fingerprint/>Account</h2>
                    {user.accountId && (
                        <button className="cc-line cc-link" onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(user.accountId);
                                toast.success("Account ID copied");
                            } catch {
                                toast.error("Select and copy the Account ID manually.");
                            }
                        }} aria-label="Copy account ID">
                            <Copy/><span>Account ID<small className="select-text break-all">{user.accountId}</small></span>
                        </button>
                    )}
                    <button className="cc-line cc-link" onClick={()=>confirm({title:"Change email",path:"email"})}>
                        <Mail/><span>Email address<small>{user.email}</small></span><ChevronRight/>
                    </button>
                    <Link className="cc-line cc-link" to="?tab=sessions">
                        <MonitorSmartphone/><span>Active sessions<small>{devices.length} active or remembered device{devices.length!==1?"s":""}</small></span><ChevronRight/>
                    </Link>
                </section>
                <Link className="cc-card cc-ghost" to="?tab=privacy">
                    <Ghost strokeWidth={1.25}/>
                    <h2>Ghost mode <small>{user.ghost ? "On":"Off"}</small></h2>
                    <p>Hide your online status and last seen in chats.</p>
                    <strong>Manage privacy <ChevronRight/></strong>
                </Link>
                <p className="cc-note"><LockKeyhole/>Changes require a password or email code.</p>
            </aside>
        </div>
    </>;
}

function Sessions({devices,confirm}) {
    return <section className="cc-card"><h2><MonitorSmartphone/>Sessions and remembered browsers</h2>
        <p>Ending a session also removes authenticator-only sign-in for that browser.</p>
        <div className="cc-list">{devices.map(d=><div className="cc-line" key={d.session_id}>
            {d.device_type==="mobile"?<Smartphone/>:<Laptop/>}
            <span><strong>{[d.browser,d.os].filter(Boolean).join(" on ") || "Unknown device"}</strong>
                <small>{[d.city,d.country].filter(Boolean).join(", ") || "Unknown location"} · {d.remembered ? "Remembered browser" : "Signed in"} {new Date(d.created_at).toLocaleString()}</small></span>
            {d.current ? <b className="cc-accent">This device</b> :
                <button onClick={()=>confirm({title:"End session on "+(d.browser||"device"),path:"endSession",method:"POST",body:{session:d.session_id}})}>End session</button>}
        </div>)}</div>
        {!devices.length && <p>No active sessions found.</p>}
    </section>;
}

function Apply({user,changes,confirm}) {
    const original=preferences(user);
    const body=Object.fromEntries(Object.entries(changes).filter(([key,value])=>value!==original[key]));
    const dirty=Object.keys(body).length>0;
    return <div className="cc-actions"><button disabled={!dirty} className="cc-primary"
        onClick={()=>confirm({title:"Save chat preferences",path:"chatPreferences",body})}><Check/>Save changes</button></div>;
}

function Privacy({data:{user,blocked},confirm}) {
    const [changes,set]=useState({});
    const [name,setName]=useState("");
    const pref={...preferences(user),...changes};
    function toggle(key,title,description,icon) {
        const Icon = icon;
        const locked=key!=="ghost" && pref.ghost;
        return <div className="cc-line"><Icon/><span>{title}<small>{description}</small></span>
            <button role="switch" aria-checked={!locked && pref[key]} aria-label={title} disabled={locked}
                onClick={()=>set({...changes,[key]:!pref[key]})}><i/></button></div>;
    }
    function block(username,blocked) {
        confirm({title:(blocked?"Block @":"Unblock @")+username,path:"chatBlock",method:"POST",body:{username,blocked}});
    }
    return <div className="cc-grid">
        <Recommendations/>
        <section className="cc-card">
            <h2><ShieldCheck/>Chat privacy</h2>
            <Consent/>
            <label>Who can message you
                <select value={pref.audience} onChange={e=>set({...changes,audience:e.target.value})}>
                    <option value="everyone">Everyone</option><option value="requests">Message requests</option><option value="following">People I follow</option><option value="nobody">Nobody</option>
                </select>
            </label>
            <p>{{
                everyone:"New conversations go straight to General.",
                requests:"Approve new conversations in Requests before exchanging messages.",
                following:"Only people you follow can start a conversation. They go straight to General.",
                nobody:"No one can start a new conversation with you.",
            }[pref.audience]} Existing conversations and invitations stay unchanged.</p>
            <div className="cc-list">
                {toggle("ghost","Ghost mode","Hide both status indicators.",Ghost)}
                {toggle("online","Show online status","Let others see when you’re connected.",MessageSquare)}
                {toggle("seen","Show last seen","Share when you were last active.",History)}
            </div>
            <Apply {...{user,changes,confirm}}/>
        </section>
        <section className="cc-card">
            <h2><Ban/>Blocked in chat</h2><p>Blocked accounts can’t open a chat with you or see your status.</p>
            <form className="cc-line" onSubmit={event=>{event.preventDefault();block(name.trim().replace(/^@/,""),true);}}>
                <input aria-label="Username to block" value={name} onChange={e=>setName(e.target.value)} maxLength={51} placeholder="@username" required/>
                <button disabled={!name.trim()}>Block</button>
            </form>
            <div className="cc-list">{blocked.map(person=><div className="cc-line" key={person.username}>
                <Portrait user={person}/><span>@{person.username}</span>
                <button aria-label={"Unblock "+person.username} onClick={()=>block(person.username,false)}><X/>Unblock</button>
            </div>)}</div>
            {!blocked.length && <p>You haven’t blocked anyone.</p>}
        </section>
    </div>;
}

function ChatStyle({user,confirm}) {
    const [changes,set]=useState({});
    const pref={...preferences(user),...changes};
    function colors(key,title,options) {
        return <fieldset><legend>{title}</legend><div className="cc-swatches">
            {options.map(color=><button key={color} aria-label={title+" "+color} aria-pressed={pref[key]===color}
                style={{backgroundColor:color}} onClick={()=>set({...changes,[key]:color})}/>)}
        </div></fieldset>;
    }
    return <div className="cc-grid">
        <section className="cc-card"><h2><Palette/>Chat style</h2>
            {colors("nameColor","Name color",["#c4b5fd","#f9a8d4","#fdba74","#fde68a","#6ee7b7","#67e8f9","#93c5fd","#ffffff"])}
            {colors("bubbleColor","Message background",["#513c94","#853465","#934525","#73581b","#166350","#0d5b78","#284c9a","#414359"])}
            <Apply {...{user,changes,confirm}}/>
        </section>
        <section className="cc-card cc-preview"><h2><MessageSquare/>Live preview</h2>
            <div><Portrait user={user}/><strong style={{color:pref.nameColor}}>{user.name || user.username}</strong>
                <p style={{backgroundColor:pref.bubbleColor}}>Just pushed the latest changes 🚀</p>
                <p style={{backgroundColor:pref.bubbleColor}}>Ready for a review?</p>
            </div>
        </section>
    </div>;
}
