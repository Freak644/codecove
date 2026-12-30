import PostSkeleton from "./skeleton/postSkeleton";
import NotificationSkeleton from "../Notification/notiSkel";
import {Row} from "../../components/loading/Shapes";

export default function HomeSkeleton() {
    return <div className="underTaker overflow-hidden">
        <div className="leftHome h-full w-full flex-1 lg:flex-2">
            <PostSkeleton count={3}/>
        </div>
        <div className="rightHome flex-1 h-full mr-5 p-2 border border-cyan-500/20 rounded-lg overflow-hidden">
            <div className="h-1/10 p-3"><Row/></div>
            <div className="h-9/10 p-1 min-h-0"><NotificationSkeleton/></div>
        </div>
    </div>;
}
