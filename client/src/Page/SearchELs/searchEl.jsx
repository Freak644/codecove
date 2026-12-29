import { sessionFetch } from "../../lib/session.js";
import React, { useEffect, useRef, useState } from 'react'
import { toast } from 'react-toastify';
import ShowUser from './showUsers';
import {Search} from "lucide-react";
export default function SearchEl() {
    const [username,setUsername] = useState("");
    const [cache,setCache] = useState([]);
    const [history,setHistory] = useState(()=>{try{const items=JSON.parse(localStorage.getItem("history"));return Array.isArray(items)?items:[];}catch{return [];}});
    const [indecator,setIndecator] = useState(false);

    const containerRef = useRef();
    const findUsers = async () => {

        try {
            let request = await sessionFetch(`/myServer/user/searchUsers?username=${username}`);
            let result = await request.json();
            if (result.err) {
                throw new Error(result.err);
            }
            setCache(result.userData);
        } catch (error) {
            toast.error(error.message);
        }
    }

    useEffect(()=> {
        if (username.length<4) return;
        if (!username || username.length<4) return;
        if (!/^[a-z0-9_]+$/.test(username)) return;

        const debounceTimeout = setTimeout(() => {
            findUsers();
        }, 500);

        return ()=> clearTimeout(debounceTimeout);
    },[username])

    useEffect(()=> {
        const handleClick = (evnt)=> {
            if (containerRef.current && !containerRef.current.contains(evnt.target)) {
                setIndecator(false)
            }     
        }

        document.addEventListener("click",handleClick);
        return ()=> document.removeEventListener("click",handleClick);
    },[])

    return(
            <div className='relative' ref={containerRef}>
                <input onBlur={()=>{setUsername("")}} onFocus={()=>setIndecator(true)} type="text" value={username} onChange={(evnt)=>setUsername(evnt.target.value)} name='searchBox' placeholder='Search EchoNexy' aria-label='Search EchoNexy'
                onKeyDown={e=>{if(e.key==="Escape"){setIndecator(false);e.target.blur();}}}/>
                <Search aria-hidden="true"/><kbd>Ctrl K</kbd>
                {indecator && <div id='testing' className='absolute top-10 backdrop-blur-2xl -left-2.5 max-h-100 w-70
                z-30! my-scroll '>
                    
                    <ShowUser data={cache.length>0 ? cache : history}  history={history} />
                </div>}
            </div>
    )
}