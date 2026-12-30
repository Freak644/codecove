import { Rows } from "../../components/loading/Shapes";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, ArrowUpRight, Heart, MessageSquare, FolderGit2, FileText, MessageCircleHeart } from "lucide-react";
import { request } from "../userProfile/profileData";

const filters = {saved:["Saved",Bookmark],likes:["Liked posts",Heart],likedComments:["Liked comments",MessageCircleHeart],
    comments:["Comments",MessageSquare],posts:["Posts",FileText],projects:["Projects",FolderGit2]};
export default function Activity() {
    const [type,setType] = useState("saved");
    return <section className="cc-card"><h2>Your activity</h2>
        <div className="cc-pills">{Object.entries(filters).map(([id,[label,Icon]])=>
            <button key={id} onClick={()=>setType(id)} aria-pressed={id===type}><Icon/>{label}</button>)}</div>
        <Feed key={type} type={type}/>
    </section>;
}
function Feed({type}) {
    const [items,setItems]=useState([]);
    const [next,setNext]=useState(null);
    const [query,load]=useState({before:""});
    const [status,setStatus]=useState("Loading…");
    useEffect(()=>{
        const controller=new AbortController();
        setStatus("Loading…");
        request("readUser/activity?type="+type+"&before="+query.before,{signal:controller.signal}).then(data=>{
            if(controller.signal.aborted) return;
            setItems(prev=>prev.concat(data.items));
            setNext(data.next);
            setStatus("");
        }).catch(err=>{if(!controller.signal.aborted) setStatus(err.message);});
        return ()=>controller.abort();
    },[type,query]);
    return <div className="cc-list">
        {items.map(item=><Link className="cc-line" key={item.position_id} to={(item.post_moment==="project"?"/project/":"/post/")+item.post_id}>
            {item.post_moment==="project"?<FolderGit2/>:<FileText/>}
            <span><strong>{item.comment || item.title || item.caption || "View post"}</strong><small>@{item.username} · {item.post_moment}</small></span><ArrowUpRight/>
        </Link>)}
        {status==="Loading…" ? <Rows label="Loading activity" count={items.length ? 1 : 5}/> : status && <p role="alert">{status}</p>}
        {status && status!=="Loading…" && <button onClick={()=>load({...query})}>Retry</button>}
        {!status && !items.length && <p>Nothing here yet.</p>}
        {next && !status && <button onClick={()=>load({before:next})}>Load more</button>}
    </div>;
}
