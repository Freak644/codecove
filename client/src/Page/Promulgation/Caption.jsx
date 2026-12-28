import MentionHint from "./MentionHint";
import { Suspense, useState, lazy } from "react"
import { SmileEmoji } from "../../utils/SVG/TODOsvg";
import { usePostStore } from "../../lib/basicUserinfo";
const EmojiPicker = lazy(()=>import("emoji-picker-react"));

const captionLimits = { moment: 500, project: 5000, article: 15000 };

export default function CaptionComponent ({UName = ""}) {
    const caption = usePostStore(stat=> stat.postOBJ.caption ) || "";
    const postType = usePostStore(state => state.postOBJ.postType);
    const limit = captionLimits[postType] ?? captionLimits.moment;
    const {setPostOBJ} = usePostStore();
    const setCaption =  (capTxt) => {
        setPostOBJ({caption:capTxt});
    }
    const [isEmoji, setEmoji] = useState(false);
    return(
        <div className="relative flex flex-col">
            <textarea onClick={()=>setEmoji(false)} name="caption" placeholder={postType === "article" ? "Write your article" : postType === "project" ? "Describe your project" : `What's on your mind, ${UName.split(" ")[0]}?`} maxLength={limit} id="caption"
            className="my-scroll min-h-32 h-[22dvh] w-full rounded-lg p-2 text-base text-skin-text md:text-sm" value={caption} onChange={(evnt) => setCaption(evnt.target.value)}></textarea>

            <div className="flex flex-wrap items-center gap-x-2 px-2 text-xs">
                <button type="button" aria-label="Choose emoji" aria-expanded={isEmoji} onClick={()=>setEmoji(prev=>!prev)} className="grid size-10 place-items-center text-xl text-skin-text"><SmileEmoji /></button>
                <MentionHint text={caption} />

                <span className={`ml-auto ${caption.length > limit ? "text-red-500 font-bold" : "text-skin-text"}`}>{caption.length}/{limit}</span>
            </div>
            {
                isEmoji &&
                <Suspense fallback={<div className="miniLoader"/>}>
                    <div id="emojiDiv" className="w-full max-w-sm self-start">
                        <EmojiPicker width="100%" height="min(24rem, 55dvh)" theme="dark" onEmojiClick={(emoji) => {
                            if (caption.length + emoji.emoji.length <= limit) setCaption(caption + emoji.emoji)
                        }} lazyLoadEmojis skinTonePickerLocation="PREVIEW"
                        previewConfig={{showPreview:false}} />
                    </div>
                </Suspense>
            }
        </div>
    )
}
