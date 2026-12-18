import { sessionFetch } from "../../lib/session.js";
import React, { useEffect, useRef, useState } from 'react'
import { toast } from 'react-toastify';
import ShowUser from './showUsers';
import { GradientSVG } from '../../utils/getSVG';
import { CodeBlockI } from '../../utils/SVG/menuSVG';
export default function SearchEl({inputClass='', iconClass=''}) {
    const [username,setUsername] = useState("");
    const [cache,setCache] = useState([]);
    const [history,setHistory] = useState(JSON.parse(localStorage.getItem("history")) || []);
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
            <div className='p-1 relative' ref={containerRef}>
                <input onBlur={()=>{setUsername("")}} onFocus={()=>setIndecator(true)} type="text" value={username} onChange={(evnt)=>setUsername(evnt.target.value)} name='searchBox' placeholder='Type to search..'
                className={inputClass} />
                <GradientSVG id={"searchBox"} />
                <CodeBlockI style={{fill: "url(#searchBox)"}} className={iconClass} />
                {indecator && <div id='testing' className='absolute top-10 backdrop-blur-2xl -left-2.5 max-h-100 w-70
                z-30! my-scroll '>
                    
                    <ShowUser data={cache.length>0 ? cache : history}  history={history} />
                </div>}
            </div>
    )
}