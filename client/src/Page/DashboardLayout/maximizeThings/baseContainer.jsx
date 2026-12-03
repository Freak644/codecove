import { useNavigate, useParams } from "react-router-dom";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
const ImageSlider = lazy(()=> import("../../Promulgation/sliderCom"))
import { univPostStore } from "../../../lib/basicUserinfo";
const SheetMiddleWhare = lazy(()=> import("./slideMiddleWr"));
import {createContext} from 'react';
import { ZoomOutSvg, ZoomSvg } from "../../../utils/SVG/SVG";
import axios from "axios";
import { toast } from "react-toastify";
import LikeCom from "../miniCom/TODOComs/likeCom";
import DisLikeCom from "../miniCom/TODOComs/disLike";
import SvCom from "../miniCom/TODOComs/saveCom";
import TODOList from "../miniCom/TODOCompunent";
import { Caption } from "../showCaption";
export const btnContext = createContext();
export default function MaximizeContainer({pramPost}) {
    let {pID} = useParams();
    if (!pID) {
        pID = pramPost;
    }
    
    let {setUnivPost} = univPostStore();
    const crntPostData = univPostStore(stat => stat.postsById[pID]) || {}
    let navi = useNavigate();
    let containerRef = useRef(null);
    const [isFull,setFull] = useState(false);
    const [toggleBtn,setToggel] = useState(false); 
    
    useEffect(()=>{
        getPostInfo(pID);
    },[pID]);

    const getPostInfo = async (pID) => {
        if (!pID || !pID.trim() || Object.keys(crntPostData).length !== 0 ) return;
        try {
            let responce = await axios(`/myServer/readPost/getCrntPost?post_id=${pID}`);
            
            setUnivPost({[pID]:responce?.data.pass})
        } catch (error) {
            if (error.response) {
                toast.warning(error.response.data.err);
            }else{
                toast.error(error.message);
            }
        }
    }

    useEffect(()=>{
        const handleClick = evnt=>{
            // console.log(evnt.target)
            const el = containerRef.current;
            if (el && !el.contains(evnt.target) && !toggleBtn && !evnt.target.closest(".comment-warn")) {
                navi(-1);
            }
            setToggel(false)
        }
        document.addEventListener("click",handleClick);
        return ()=> document.removeEventListener("click",handleClick);
    },[toggleBtn])

    return(
            <div className="underTaker ">
                
                <div ref={containerRef} className="commentAndImage h-9/10 w-5/6 rounded-lg p-2 flex items-center justify-center flex-wrap" style={{backgroundColor: "rgb(9, 9, 29)" }}>
                   
                    <div className="ImageCon flex-1  flex items-center flex-col h-full relative transition-all duration-200 ">
                        {isFull ? <ZoomOutSvg className={`absolute bottom-2 right-2 z-20 text-skin-ptext text-4xl bg-black p-2 cursor-pointer rounded-full`} onClick={()=>{setFull(prev=>!prev), setToggel(true)}} /> : <ZoomSvg className={`absolute bottom-2 right-2 z-20 text-skin-ptext text-4xl bg-black p-2 cursor-pointer rounded-full`} onClick={()=>{setFull(prev=>!prev), setToggel(true)}} />}
                        <div className="toppppper h-8/10 w-full bg-black/10">
                            <Suspense fallback={<div className="miniLoader" />}>
                                <ImageSlider fill imgArray={crntPostData?.images_url || []} toggle={setToggel} />
                            </Suspense>
                        </div>
                        <div className="ownerInfo h-2/10 rounded-lg w-full bg-black my-scroll">
                            {Object.keys(crntPostData).length !== 0 ?<> <div className="TodoList flex items-center justify-between text-skin-text h-1/3 bg-violet-900/5 backdrop-blur-lg w-full rounded-lg border border-amber-200/5">
                                    <div className="w-2/5 ">
                                        <TODOList crntPost_id={pID} isOnComment={true}/>
                                    </div>
                                    
                            </div>
                            <div className="captionDiv w-full h-auto p-2.5 text-skin-text">
                                <Caption markdown={crntPostData.caption} />
                            </div>
                            <div className="w-full flex items-center flex-row my-scroll-x gap-1.5 text-indigo-600 hover:underline p-2">
                                {
                                    crntPostData.tags.map((obj,index)=>(
                                        <div key={index} onClick={()=>handleRemove(index)} title="Click to remove" className="miniTagDiv  HoverMe text-skin-text hover:text-gray-700 rounded-lg cursor-pointer text-[13px] p-2 border  border-purple-600/50">
                                            <span className="text-purple-700">#</span>
                                        {obj.tag_name}
                                </div>
                                    ))
                                }
                            </div>
                            </> : <div className="miniLoader"/>}
                        </div>
                    </div>
                   <div className={`${isFull ? "w-0!" : "flex-1"} transition-all duration-200 flex items-center justify-center h-full `}>
                        <btnContext.Provider value={{setToggel, paramPost:pID}}>
                            <Suspense fallback={null}>
                                <SheetMiddleWhare/>
                            </Suspense>
                        </btnContext.Provider>
                    </div>
                </div>
            </div>
    )
}