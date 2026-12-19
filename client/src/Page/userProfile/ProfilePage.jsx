import { avatarSrc, profileAvatarSize } from "../../utils/avatar.js";
import { debounceClick, debounceSubmit } from "../../utils/debounceFun.js";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, Camera, Link as Chain, Mail, MapPin, Pencil, Plus, UserPlus, Users, X } from "lucide-react";
import { toast } from "react-toastify";
import { UnivuUserInfo } from "../../lib/basicUserinfo";
import { setFollowing } from "../../lib/follow";
import { mngCrop } from "../../lib/toggleTheme";
import { formatCount } from "../../utils/formatCount";
import { useProfile } from "./useProfile";
import { request, save } from "./profileData";
import ProfilePanels from "./ProfilePanels";
import "./profile.css";

function EditProfile({ user, patch, close }) {
    const ref = useRef(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    async function submit(event) {
        setBusy(true);
        try {
            const values = Object.fromEntries(new FormData(event.currentTarget));
            patch(await save("profileDetails", "PATCH", values));
            close();
        } catch (err) { setBusy(false); setError(err.message); }
    }
    return <dialog ref={ref} className="lab-dialog text-skin-text" onCancel={close} aria-label="Edit profile">
        <form className="my-scroll-visible" onSubmit={debounceSubmit("profile:edit:" + user.user_id, submit)}>
            <header><h2>Edit profile</h2><button type="button" aria-label="Close" onClick={close}><X/></button></header>
            <label>Bio<textarea className="my-scroll-visible" name="bio" rows={3} maxLength={100} defaultValue={user.bio}/></label>
            <label>Location<input name="location" maxLength={80} defaultValue={user.location || ""}/></label>
            <label>Website<input name="website" type="url" maxLength={512} placeholder="https://example.com" defaultValue={user.website || ""}/></label>
            {error && <p role="alert">{error}</p>}
            <footer><button type="button" onClick={close}>Cancel</button><button className="lab-action" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></footer>
        </form>
    </dialog>;
}

function Avatar({ user, own, patch }) {
    const input = useRef(null);
    const { setURL, setIMG, finalIMG } = mngCrop();
    const [uploading, setUploading] = useState(false);
    const pending = useRef(false);
    const container = useRef(null);
    const [size, setSize] = useState(null);

    useLayoutEffect(() => {
        const element = container.current;
        const measure = () => setSize(profileAvatarSize(element.clientWidth));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    function choose(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        if (file.size > 3 * 1024 * 1024) return toast.warning("Choose a photo up to 3 MB.");
        pending.current = true;
        setIMG(null);
        setURL(URL.createObjectURL(file));
    }
    useEffect(() => {
        if (!own || !finalIMG || !pending.current) return;
        pending.current = false;
        setIMG(null);
        const body = new FormData();
        body.append("file", finalIMG);
        setUploading(true);
        request("writeUser/changeDP", { method:"PUT", body }).then(result => {
            patch({ avatar:result.avatar });
        }).catch(err => toast.error(err.message)).finally(() => setUploading(false));
    }, [finalIMG, own, patch, setIMG]);
    return <div className="lab-avatar" ref={container}>
        <img alt={user.username} src={size ? avatarSrc(user.avatar, size) : undefined}/>
        {own && <><input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp,image/avif" onChange={choose}/>
            <button disabled={uploading} aria-label="Change profile photo" onClick={() => input.current.click()}><Camera size={18}/></button></>}
    </div>;
}

function Profile({ username, viewer }) {
    const { user, overview, error, reload, patch, source } = useProfile(username, viewer);
    const [editing, edit] = useState(false);
    const [busy, setBusy] = useState(false);
    const retry = <p role="alert">{error} <button className="lab-link" onClick={debounceClick("profile:retry:" + username, reload)}>Retry</button></p>;
    if (!user) return error ? retry : <p role="status">Loading profile…</p>;
    const own = user.user_id === viewer;
    async function follow() {
        setBusy(true);
        try {
            await setFollowing(user.user_id, !user.isFollowing, source);
        } catch (err) { toast.error(err.message); }
        finally { setBusy(false); }
    }
    return <div className="lab-content">
        <div className="lab-row">
            <section className="lab-card lab-identity">
                <Avatar user={user} own={own} patch={patch}/>
                <div className="lab-intro">
                    <div className="lab-name"><h1>{user.name || user.username}{!!user.verified && <BadgeCheck aria-label="Verified" size={27}/>}</h1>
                    <p className="lab-sub">@{user.username}{!!user.isFollowMe && <small>Follows you</small>}</p></div>
                    <p className="lab-bio">{user.bio}</p>
                    <div className="lab-links">
                        {user.location && <span><MapPin size={18}/>{user.location}</span>}
                        {user.website && <a target="_blank" rel="noopener noreferrer" href={user.website}>
                            <Chain size={18}/>{user.website.replace(/^https?:\/\//,"").replace(/\/$/,"")}</a>}
                    </div>
                </div>
                <div className="lab-controls">
                    {own ? (
                        <button className="lab-action" onClick={() => edit(true)}><Pencil size={16}/> Edit profile</button>
                    ) : <>
                        <button className="lab-action" disabled={busy} onClick={debounceClick("follow:" + user.user_id, follow)}>
                            {!user.isFollowing && <Plus size={19}/>}
                            {user.isFollowing ? "Unfollow" : "Follow"}
                        </button>
                        <Link to={"/Chat?to=" + encodeURIComponent(user.username)}><Mail size={18}/> Message</Link>
                    </>}
                </div>
            </section>
            <div className="lab-counts">
                <section className="lab-card"><Users/><strong title={String(user.follower_count)}>{formatCount(user.follower_count)}</strong>Followers</section>
                <section className="lab-card"><UserPlus/><strong title={String(user.following_count)}>{formatCount(user.following_count)}</strong>Following</section>
            </div>
        </div>
        {error ? retry : overview ? <ProfilePanels own={own} username={user.username} overview={overview} reload={reload}/> :
                <p role="status">Loading contributions…</p>}
        {editing && own && <EditProfile user={user} patch={patch} close={() => edit(false)}/>}
    </div>;
}

export default function ProfilePage() {
    const { username } = useParams();
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    return <main key={username} className="lab-page my-scroll text-skin-text">
        <Profile key={viewer} username={username} viewer={viewer}/>
    </main>;
}
