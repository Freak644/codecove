import { Rows } from "../../../components/loading/Shapes";

export default function CommentSkeleton() {
    return <Rows count={1} label="Loading comment"/>;
}

export function CommentListSkeleton() {
    return <Rows label="Loading comments"/>;
}
