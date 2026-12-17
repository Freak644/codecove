import { useEffect, useState } from "react";
import { usePostStore } from "../../lib/basicUserinfo"
import GetTag from "./getTag";
import axios from "axios";

const tagLimit = 5;
export default function AddTag () {
    const tempTags = usePostStore(stat=> stat.postOBJ.tags) || [];
    const {setPostOBJ} = usePostStore();
    const [tab,setTab] = useState(false);

    const handleRemove =  (index) => {
        let selectedTag = tempTags[index];
        let updateArray = tempTags.filter(obj=> obj.tag_name !== selectedTag.tag_name);
        setPostOBJ({tags:updateArray})
    }

    const handleTags = async (updateTags) => {
        let rsponce = await axios.post("/myServer/writePost/handleTag",{tagArray:updateTags},{
            headers:{
                "Content-Type":"application/json"//* kya btauu bhai jindagi barbad hone Lagi h 
            }
        });

        if (rsponce.data.pass) {
            setPostOBJ({tags:rsponce.data?.tags_withId});
        }
    }

    useEffect(()=> {
        let isNewtag = tempTags.some(tag=> !tag.tag_id);
        if (!tab && isNewtag) {
            handleTags(tempTags);
        }
    },[tab, tempTags]);
    return(
        <div className="relative w-full">
            <div className="pointer-events-none absolute z-10 text-skin-ptext right-2.5 top-1.5">
                {tempTags.length}/5
            </div>
            {tab ? <GetTag setTab={setTab} /> : <div className="border border-gray-800 bg-violet-950/2 p-2! w-full flex items-center flex-col rounded-lg">
                <div className="headingContainer w-full text-skin-text">
                    <p><span className="text-purple-700">#</span> Tags</p>
                    <span className="text-skin-ptext/80 text-[13px]">You can add 5 tags to help ohters discover your post</span>
                </div>

                <div className="tags my-scroll flex max-h-32 w-full flex-wrap items-center gap-2.5 p-1.5">
                    {
                        tempTags.map((obj, index) => (
                                <div key={index} onClick={()=>handleRemove(index)} title="Click to remove" className="miniTagDiv max-w-full wrap-anywhere HoverMe text-skin-text hover:text-gray-700 rounded-lg cursor-pointer text-[13px] p-2 border border-purple-600/50">
                                    <span className="text-purple-700">#</span>
                                    {obj.tag_name}
                                </div>
                            ))
                    }
                    <div onClick={()=>setTab(prev=>!prev)} className="miniTagDiv shrink-0 HoverMe text-skin-text hover:text-gray-700 rounded-lg cursor-pointer text-[13px] p-2 border border-dashed border-gray-600/50">
                        <span className="text-skin-text">+ Add tag</span>
                    </div>
                </div>
            </div>}
        </div>
    )
}
