import { useEffect, useState, lazy, Suspense } from "react";
import { useParams } from "react-router-dom"
import { toast } from "react-toastify";
import axios from 'axios'

const PostsCon = lazy(()=> import("../postContainer"));

export default function PostANDComment() {
    let {pID} = useParams();
    
    const [crntPost,setCrntPost] = useState({});
    

    const getPostInfo = async (pID) => {
        if (!pID || !pID.trim() || Object.keys(crntPost).length !== 0 ) return;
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

    useEffect(()=>{
        getPostInfo(pID);
    },[pID])
    return(
        <div className="underTaker p-10!">
            { Object.keys(crntPost).length === 0 ? <div className="miniLoader"/> : <>
                    <Suspense fallback={
                        <div className="flex items-center justify-center gap-2.5">
                                    <div className="taker flex items-center justify-center gap-2.5">
                                    <div className="circle h-20 w-20 rounded-full bg-gray-500 animate-pulse"></div>
                        </div>
                        </div>
                    } >
                        <PostsCon posts={crntPost} />
                    </Suspense>
                </>
            }
        </div>
    )
}