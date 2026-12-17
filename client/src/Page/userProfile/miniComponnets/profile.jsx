import FollowRequests from "./FollowRequests";
import { onFollowChange, setFollowing } from "../../../lib/follow";
import { useEffect, useState } from "react";
import {useLocation, useParams} from "react-router-dom"
import { toast } from "react-toastify";
import { UnivuUserInfo } from "../../../lib/basicUserinfo";
import { interactionRequestId } from "../../../utils/interactionRequestId";
import {Loader} from '../../../lib/loader'
import MainAchievments from "./abElement";
import socket from "../../../utils/socket";
import { mngCrop } from "../../../lib/toggleTheme";
async function recordProfileOpen(visit) {
    const request = { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(visit), keepalive: true };
    // A response can be lost after commit. The same visit ID makes one retry safe.
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const response = await fetch("/myServer/writeUser/profileOpen", request);
            if (response.ok || response.status < 500) return;
        } catch {
            // The profile itself has already loaded.
        }
    }
}

export default function MyProfile() {
    const [loadError, setLoadError] = useState("");
    const [isEditing,setEdit] = useState(false);
    const [crntData,setData] = useState({});
    const [followBusy, setFollowBusy] = useState(false);
    const [tempBio,setBio] = useState("");
    const {finalIMG,setURL} = mngCrop();
    const {username} = useParams();
    const location = useLocation();
    const { sourcePostId, sourceCommentId, surface } = location.state ?? {};
    let {toggleLoader} = Loader();
    const uID = UnivuUserInfo(stat=>stat.userInfo?.user_id);

    const handelImg = evnt=>{
        let myFIle = evnt.target.files[0];
        if (!myFIle) return;

        if (myFIle.size > 3 * 1024 * 1024) {
            toast.warning("File size will not be > 3MB")
            return;
        }
        setURL(URL.createObjectURL(myFIle))
        evnt.target.value = null;
    }

    const handelDP = async (img) => {
        if (!img) return;
        toggleLoader(true);
        try {
            let formData = new FormData();
            formData.append("file",img);
            let rqst = await fetch("/myServer/writeUser/changeDP",{
                method:"PUT",
                body:formData
            });
            let result = await rqst.json();
            if (result.err) throw new Error(result.err);
            toast.success(result.pass)
        } catch (error) {
            toast.info(error.message)
        } finally {
            toggleLoader(false)
        }
    }

    useEffect(()=>{
        if (finalIMG) {
            handelDP(finalIMG);
        }
    },[finalIMG])

    useEffect(()=>{
        const { user_id } = crntData;
        if (!user_id) return;
        
        const joinProfile = () => socket.emit("joinProfile", user_id);
        socket.on("connect", joinProfile);
        if (socket.connected) joinProfile();
        
        let handleDPchange = (data) => {
            if (user_id !== data.user_id) return;
            setEdit(false)
            setData(prev=>({
                ...prev,
                avatar:data.newAvtar
            }))
        }

        const handleCount = data => {
            if (data.user_id !== user_id) return;
            setData(prev => prev.user_id === user_id ? { ...prev, follower_count: data.follower_count } : prev);
        };
        const unsubscribe = onFollowChange(data => {
            setData(prev => {
                if (prev.user_id === uID) return { ...prev, following_count: data.viewerFollowingCount };
                if (prev.user_id !== data.user_id) return prev;
                return {
                    ...prev, isFollowing: data.isFollowing, requestId: data.requestId, follower_count: data.follower_count,
                    bio: prev.private_ac && !data.isFollowing ? "This profile is private!" : prev.bio,
                };
            });
        });

        socket.on("DPchange",handleDPchange);
        socket.on("profileFollowers", handleCount);

        return ()=>{
            socket.off("connect", joinProfile);
            if (socket.connected) socket.emit("leaveProfile",user_id);
            socket.off("DPchange",handleDPchange);
            socket.off("profileFollowers", handleCount);
            unsubscribe();
        }
    },[crntData.user_id, crntData.isFollowing, crntData.private_ac, uID])

    useEffect(() => {
        let controller;
        let profile;
        async function loadProfile() {
            controller?.abort();
            controller = new AbortController();
            const { signal } = controller;
            try {
                const response = await fetch(`/myServer/readUser/getUserInfo?username=${encodeURIComponent(username)}`, { signal });
                const result = await response.json();
                if (signal.aborted) return;
                if (!response.ok || result.err) throw new Error(result.err || "Could not load profile");
                const initial = !profile;
                profile = result.userInfo;
                setLoadError("");
                setData(profile);
                if (initial) setBio(result.userInfo.bio);
                if (initial && result.userInfo.user_id !== uID) {
                    void recordProfileOpen({ user_id: result.userInfo.user_id, visitId: interactionRequestId(),
                        sourcePostId, sourceCommentId, surface });
                }
            } catch (error) {
                if (!signal.aborted && !profile) setLoadError(error.message);
            }
        }
        const refresh = () => loadProfile();
        const unsubscribe = onFollowChange(state => {
            if (profile?.user_id !== state.user_id) return;
            controller?.abort();
            if (profile.private_ac && state.isFollowing) refresh();
        });
        const handlePrivacy = data => {
            if (profile?.user_id !== data.user_id) return;
            if (data.private_ac && data.user_id !== uID) {
                setData(row => row.isFollowing ? row : { ...row, private_ac: true, bio: "This profile is private!" });
            }
            refresh();
        };
        refresh();
        socket.on("profilePrivacy", handlePrivacy);
        socket.on("bioChanged", refresh);
        socket.on("connect", refresh);
        window.addEventListener("focus", refresh);
        return () => {
            controller?.abort();
            unsubscribe();
            socket.off("profilePrivacy", handlePrivacy);
            socket.off("bioChanged", refresh);
            socket.off("connect", refresh);
            window.removeEventListener("focus", refresh);
        };
    }, [username, location.key, sourcePostId, sourceCommentId, surface, uID]);

    function formatCount(num) {
        if(num === null || num === undefined) return;
        if (num >= 1_000_000_000) return (num / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "b";
        if (num >= 1_000_000) return (num / 1_000_000).toFixed(1).replace(/\.0$/, "") + "m";
        if (num >= 1_000) return (num / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
        return num.toString();
    }

    const submitBio = async () => {
        if (!isEditing) return;
        toggleLoader(true)
        try {
            if (tempBio.length > 100) throw new Error("Bio.len will not be > 50");
            
            let rqst = await fetch("/myServer/writeUser/changeBio",{
                method:"PATCH",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({bio:tempBio,user_id:crntData.user_id})
            })            
            let result = await rqst.json();
            if (result.err) throw new Error(result.err);
            setData(current => ({ ...current, bio: tempBio }));
            toast.success(result.pass);
        } catch (error) {
            toast.error(error.message)
        } finally{
            toggleLoader(false)
        }
    }

    const followUser = async () => {
        if (followBusy || !crntData.user_id) return;
        setFollowBusy(true);
        try {
            await setFollowing(crntData.user_id, !crntData.isFollowing && !crntData.requestId,
                { sourcePostId, sourceCommentId, surface, requestId: crntData.requestId || undefined });
        } catch (error) {
            toast.error(error.message);
        } finally {
            setFollowBusy(false);
        }
    };

    const privateProfile = Boolean(crntData.private_ac) && !crntData.isFollowing && crntData.user_id !== uID;
    function getRelation() {
        const { isFollowing, isFollowMe } = crntData;
        if (isFollowing && isFollowMe) return "You follow each other";
        if (isFollowing) return "You follow this person";
        if (isFollowMe) return "Follows you";
        return "You don’t follow each other";
    }
    if (loadError) return <p role="alert">{loadError}</p>;
    if (!crntData.user_id) return <p role="status">Loading profile…</p>;
    return(
        <div className="lab-content">
           <div className="myLabProfileDiv bg-skin-surface text-skin-text h-full w-110 border  flex items-center justify-center gap-2.5 rounded-lg relative ">
                <div className="h-full w-full rounded-lg 
                flex items-start flex-col p-2.5 bg-linear-to-br
                from-skin-accent/10 via-transparent to-transparent border border-cyan-500/20 
                hover:bg-size-[200%_200%] gap-2.5 relative
                shadow-[0_0_10px_rgba(0,255,255,0.1)] backdrop-blur-md">
                    <div className="userNameImg flex items-center flex-col p-2.5 h-1/6 w-full relative text-skin-text gap-2.5">
                        <div className="flex items-center w-full flex-row gap-2.5 relative">
                            {Object.keys(crntData).length > 1 && <img src={crntData?.avatar} alt="DP" className="h-15 w-15 rounded-full" />}
                            <input type="file" className="hidden" onChange={(evnt)=>handelImg(evnt)} name="DP" id="DP"/>
                            {isEditing && <label htmlFor="DP" className="absolute bg-gray-500/20 p-2 backdrop-blur-2xl rounded-full" >✒️</label>}
                            <p className="ml-1.5 font-bold text-lg">{crntData?.username}</p>
                            <div className="h-full p-2.5 flex items-center flex-row gap-4.5">
                                <span className="ml-5 font-bold">Followers <i className="bx w-full pl-2.5"> {formatCount(crntData?.follower_count)}</i></span>
                                <span className=" font-bold">Following  <i className="bx w-full pl-2.5">{formatCount(crntData?.following_count)}</i></span>
                            </div>
                        </div>
                    </div>

                    <p className="h-auto w-3/5 flex items-start  text-wrap
                        text-skin-muted text-md p-2">
                            {isEditing ? <textarea name="" value={tempBio} onChange={(evnt)=>setBio(evnt.target.value)} className="resize-none my-scroll pl-1.5 text-lg h-30 w-full text-skin-text" id="BioCap"></textarea> : crntData?.bio}
                            {isEditing && <i onClick={()=>{setEdit(prev=>!prev),submitBio()}} className={`ml-2 bx bxs-save cursor-pointer`}></i>}
                    </p>
                    {isEditing && <span onClick={()=>setEdit(false)} className="cursor-pointer ml-2 text-2xl text-skin-text">x</span>}

                    <div className="followFollowing h-1/12 w-3/5 flex items-center flex-row gap-4 relative">
                        {crntData?.user_id !== uID  && <><i className='bx bxs-info-circle text-2xl activaterIcon cursor-help  text-skin-muted'></i>
                        <p id="elementEl" className="backdrop-blur-xl z-20 bg-skin-surface font-bold">{getRelation()}</p></> }
                        {crntData?.user_id === uID ? < button onClick={()=>setEdit(true)} className="cursor-pointer hover:text-skin-accent w-full  outline-2 outline-gray-600/50 rounded-lg border-none hover:outline-blue-600/20 text-skin-text p-1.5">Edit Profile</button> :
                        <button type="button" disabled={followBusy} onClick={followUser}
                            className={`cursor-pointer rounded-lg px-2 py-1.5 tracking-wide transition-colors disabled:opacity-60
                            ${crntData?.isFollowing ? "outline-2 outline-skin-edge text-skin-text" : "bg-skin-action text-skin-on-action hover:brightness-110"}`}>
                            {crntData.requestId ? "Cancel request" : crntData.isFollowing ? "Unfollow" : privateProfile ? "Request to follow" : "Follow"}
                        </button>}
                        {crntData?.user_id !== uID && <button className={`cursor-pointer rounded-lg p-1.5 outline-2 outline-skin-edge
                            ${crntData?.isFollowing ? "bg-skin-action text-skin-on-action" : "text-skin-text hover:text-skin-accent"}`}>
                                <div className="text-md h-full w-full font-bold">
                                    <span>Connect</span> <i className="bx bxs-inbox"></i>
                                </div>
                            </button>}
                    </div>
                    {crntData.requestId && <p className="lab-pending" role="status">Follow request pending</p>}
                    <div className="mainAchiveHolder w-2/5 h-5/13  absolute top-1/5 right-0">
                        {!privateProfile && <MainAchievments key={crntData.username} username={crntData.username} />}
                    </div>
                </div>
            </div>
            {crntData.user_id === uID && <FollowRequests
                privateAccount={Boolean(crntData.private_ac)}
                updateProfile={changes => setData(current => ({ ...current, ...changes }))} />}
        </div>
    )
}