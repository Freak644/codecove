import { avatarSrc } from "../../utils/avatar.js";
import { UnivuUserInfo } from "../../lib/basicUserinfo"
import { useNavigate } from "react-router-dom";
import { TringleIcon } from "../../utils/SVG/SVG";
import { PublicGlob } from "../../utils/SVG/TODOsvg";
import CaptionComponent from "./Caption";
import ContentAdder from "./contentAdder";
import AddTag from "./addTag";

export default function CaptionAttachment () {
    const userInfo = UnivuUserInfo(stat => stat.userInfo);
    const navi = useNavigate();

    const handleNameClick = (username) => {
        navi(`/Lab/${username}`)
    }

    return(
        <div className="flex min-w-0 flex-col gap-3">
            <div className="flex w-full flex-col gap-2.5">
                <div className="flex w-full items-center gap-2 p-1">
                    <img onClick={()=>handleNameClick(userInfo.username)} className="size-10 shrink-0 rounded-full object-cover" src={avatarSrc(userInfo.avatar)} alt="" />
                    <div onClick={()=>handleNameClick(userInfo.username)} className="min-w-0 flex-1 cursor-pointer hover:opacity-80 text-skin-text flex items-start flex-col">
                        <p className="max-w-full truncate">{userInfo.name}</p>
                        <span className="max-w-full text-[12px] text-skin-ptext flex items-center"><span className="truncate">@{userInfo.username}</span> <TringleIcon className="shrink-0"/></span>
                    </div>

                    <div className="p-1.5 rounded-md flex items-center justify-center text-skin-text font-bold shrink-0 bg-violet-800/70">
                        <PublicGlob className="mr-0.5 text-[14px]" /> Public
                    </div>
                </div>

                <div className="captionDiv border border-gray-800 w-full rounded-lg">
                    <CaptionComponent UName={userInfo.name} />
                </div>
            </div>

            <div className="flex w-full flex-col gap-2.5">
                <ContentAdder/>
                <AddTag/>
            </div>

            
        </div>
    )
}