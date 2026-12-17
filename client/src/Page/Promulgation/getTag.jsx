import { useEffect, useMemo, useState } from "react"
import { usePostStore } from "../../lib/basicUserinfo";
import { toast } from "react-toastify";
import axios from "axios";
import { debouncerGlob } from "../../utils/debounceFun";

export default function GetTag ({setTab}) {
    const [tags,setTags] = useState([]);
    const [isCalling,setCalling] = useState(false);
    const selectedTags = usePostStore(stat=> stat.postOBJ.tags) || [];
    const {setPostOBJ} = usePostStore();
    
    const handleSelecting =  (index) => {
        if (selectedTags.length>=5) {
            return toast.warning("Only five tags! are allow")
        }
        let {tag_name, tag_id} = tags[index];

        let tagsLen = tags.length;

        let updateArray = [...new Set([...selectedTags, {tag_name,tag_id}])];
        setPostOBJ({tags:updateArray});

        let newTagList = tags.filter(obj => obj.tag_name !== tags[index].tag_name);
        tagsLen < 2 && setTab(false)
        setTags(newTagList);
        
    }

    const handleInputs = async (inp) => {
        
        if (inp.length < 3 || selectedTags.length >= 5) return;
        setCalling(true)
        try {
            
            let resp = await axios.post("/myServer/readPost/getTags",{
                tagName:inp
            },{
                headers:{
                    "Content-Type":"application/json"
                },
            });

            let matchingTags = resp.data?.tags
            
            
            if (resp.data?.pass) {
                if (matchingTags.length>0) {
                    setTags(matchingTags)
                } else {
                    let tempOBJ = [{
                        tag_name:inp
                    }]
                    setTags(tempOBJ);
                }
            } else if (resp.data.err) {
                throw new Error("Something went wrong");
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            setCalling(false);
        }
    }

    const getTags = useMemo(()=> {
        return debouncerGlob(handleInputs);
    });

    const getRecent = async () => {
        try {
            let resp = await axios.post("/myServer/readPost/getRecent_tag");
            if (resp.data.pass) {
                setTags(resp.data.recentTags_id);
            }

        } catch (error) {
            toast.error(error?.response?.data.err || error.message)
        }
    }

    

    return(
        <div className="gap-2 border border-gray-800 bg-violet-950/2 p-2! w-full flex items-center flex-col rounded-lg relative">
                <div className="headingContainer w-full text-skin-text">
                    <p><span className="text-purple-700">#</span> Tags</p>
                    
                </div>
                <div className="flex w-full items-center gap-2 text-skin-text">
                    <input onKeyUp={(evnt)=>getTags(evnt.target.value)} type="text" placeholder="# Type to get..."  className="border pl-2.5 border-purple-500/40 rounded-md flex-1 min-w-0 py-1"/>
                    <button className="p-1 bg-violet-900/30 rounded-md HoverMe" onClick={()=>setTab(false)}>{isCalling ? <div className="miniLoader"/>: "Go back"}</button>
                </div>
                <div className="tags my-scroll flex max-h-32 w-full flex-wrap items-center gap-2.5 p-1.5">
                    {
                       tags.length===0 ? <p className="miniLoader"></p> : tags.map((obj,index) => (
                            <div key={index} onClick={()=>handleSelecting(index)} className="max-w-full wrap-anywhere tagsHolder HoverMe text-skin-text">
                                <span className="text-purple-700">#</span>
                                    {obj.tag_name}
                            </div>
                        ))
                    }
                </div>
        </div>
    )
}
