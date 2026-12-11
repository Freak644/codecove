import { useState } from "react"
import { reactToPost } from "./TODOComs/postReaction";
export default function FloationStart({post_id}) {
    const [handleStar,setStar] = useState([]);
    const handleDoubleClick = evnt=>{
        const elPositions = evnt.currentTarget.getBoundingClientRect();
        let x = evnt.clientX - elPositions.left;
        let y = evnt.clientY - elPositions.top;

        const newStar = {
            id:Date.now(),
            x,
            y
        }

        setStar(prev=>[...prev, newStar]);

        setTimeout(() => {
            setStar((prev)=> prev.filter(handleStar=> handleStar.id !== newStar.id))
        }, 1000);

        reactToPost(post_id, "like", true);
    };

    return(
        <div className="absolute left-1/10 h-full w-8/10 bg-transparent z-2">
            <div onDoubleClick={(evnt)=>handleDoubleClick(evnt)} className="h-full w-full relative">
                {
                    handleStar.map(data=>(
                        <span key={data.id} className="myStar h-15 w-15"
                        style={{
                            position: "absolute",
                            left:data.x,
                            top:data.y,
                            transform:"translate(-50% , -50%)",
                            animation:"floatStar 0.7s ease-out forwards"
                        }}
                        />
                    ))
                }
            </div>
        </div>
    )
}