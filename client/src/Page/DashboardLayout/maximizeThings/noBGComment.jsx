import { useEffect, useState, lazy, Suspense } from "react";
import { useNavigate, useParams } from "react-router-dom"
const SheetMiddleWhare = lazy(()=> import("./slideMiddleWr"));
import { toast } from "react-toastify";
import axios from 'axios'
const ImageSlider = lazy(()=>import("../../Promulgation/sliderCom"));
import { univPostStore } from "../../../lib/basicUserinfo";
const PostsCon = lazy(()=> import("../postContainer"));

export default function PostANDComment() {
    let {pID} = useParams();
    
    let navi = useNavigate();
    const [crntPost,setCrntPost] = useState({});
    const [isFull,setFull] = useState(false);
    const [crntWidth,setWidth] = useState(0)

    useEffect(()=>{
        getPostInfo(pID);
    },[pID])

    useEffect(()=>{
        setWidth(window.innerWidth)
    },[])
    

    const getPostInfo = async (pID) => {
        if (!pID || !pID.trim() || Object.keys(crntPostData).length !== 0 ) return;
        try {
            let responce = await axios(`/myServer/readPost/getCrntPost?post_id=${pID}`);
            
            setCrntPost(responce?.data?.pass)
        } catch (error) {
            if (error.response) {
                toast.warning(error.response.data.err);
            }else{
                toast.error(error.message);
            }
        }
    }
    return(
        <div className="underTaker p-10!">
            { Object.keys(crntPost).length === 0 ? <div className="miniLoader"/> : <>
                <PostsCon posts={crntPost} />
                </>
            }
        </div>
    )
}