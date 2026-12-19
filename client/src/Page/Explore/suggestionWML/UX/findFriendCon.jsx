import { avatarSrc } from "../../../../utils/avatar.js";
import { debounceClick } from "../../../../utils/debounceFun.js";
import { onFollowChange, setFollowing } from "../../../../lib/follow";
import axios from "axios";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UnivuUserInfo } from "../../../../lib/basicUserinfo";
import { toast } from "react-toastify";

export default function FindFriends () {
    const [userSuggestion, setSuggestion] = useState([]);
    const userInfo = UnivuUserInfo(stat=> stat.userInfo);

    const [pending, setPending] = useState(null);
    useEffect(() => {
        const controller = new AbortController();
        axios("/myServer/readUser/findFriends", { signal: controller.signal })
            .then(response => setSuggestion(response.data.usersRow))
            .catch(error => {
                if (!controller.signal.aborted) toast.error(error.response?.data?.err || error.message);
            });
        const unsubscribe = onFollowChange(data => {
            setSuggestion(rows => rows.map(user => user.user_id === data.user_id
                ? { ...user, isFollowing: data.isFollowing } : user));
        });
        return () => {
            controller.abort();
            unsubscribe();
        };
    }, []);

    async function handleFollow(user_id) {
        if (pending) return;
        setPending(user_id);
        try {
            await setFollowing(user_id, true, { surface: "suggestions" });
        } catch (error) {
            toast.error(error.message);
        } finally {
            setPending(null);
        }
    }

    return(
        <div className="flex h-full w-full items-start! flex-col! gap-0!">
             <div className="h-20 w-full p-3 flex items-center justify-start flex-row gap-2.5 text-skin-text overflow-hidden">
                        <div className="h-10 w-10 border rounded-full flex items-center justify-center overflow-hidden">
                            <img src={Object.keys(userInfo).length > 0 ? avatarSrc(userInfo.avatar) : null} alt="" />  
                        </div>            
                        <p>{userInfo.username || "username"}</p>
                        <div
                        className='ml-5 mainSwitchBtn flex items-center outline-0 border-0 text-blue-600 font-bold text-[14px]
                        cursor-pointer hover:text-blue-400 relative'>Switch
                        </div>
                    </div>

                <div className="flex items-center flex-col gap-2! text-skin-text w-full h-9/11">
                    {userSuggestion.map((uInfo) => (
                        <div className="h-12 p-2 pb-2 w-full border-b z-1 border-gray-500/15 flex items-center justify-between" key={uInfo.user_id}>
                            <Link to={`/Lab/${uInfo.username}`} state={{ surface: "suggestions" }} className='flex items-center flex-row gap-2.5'>
                                <img src={avatarSrc(uInfo.avatar)} alt=""  className="h-10 w-10 rounded-full border border-yellow-300"/>
                                <p  className='text-skin-ptest hover:text-skin-text hover:underline underline-offset-1'>{uInfo.username}</p>
                            </Link>
                            <p className={`-translate-x-2`}>{uInfo.isFollowing ? "Following" : 
                                <button type="button" disabled={Boolean(pending)} onClick={debounceClick("follow:" + uInfo.user_id, () => handleFollow(uInfo.user_id))}  className={`cursor-pointer tracking-wide hover:tracking-wider hover:font-bold bg-linear-to-r from-purple-500 via-blue-500 to-purple-600 p-1 bg-size-[200%_200%] hover:bg-position-[100%_150%] transition-all duration-700 ease-in-out outline-none border-none pl-2 pr-2 rounded-lg text-skin-text `}>Follow</button>}</p>
                        </div>
                    ))}
                </div>
        </div>
    )
}