import { Lines, Row, Shape, Wait } from "../../../components/loading/Shapes";

export default function PostSkeleton({count = 1}) {
    return <Wait className="wait-posts" label="Loading posts">
        {Array.from({length:count},(_,i) => <div key={i} className="singlePost m-3 rounded-xl p-4" aria-hidden="true">
            <Row/><Lines count={2}/><Shape w="48%" h={22}/><Shape h="25rem"/><Shape w="80%" h={24}/>
        </div>)}
    </Wait>;
}
