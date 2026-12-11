import PostSkeleton from "./skeleton/postSkeleton";

export default function HomeSkeleton() {
    return (
        <div className="underTaker overflow-hidden" role="status" aria-label="Loading dashboard">
            <div className="leftHome h-full w-full flex-1 lg:flex-2 flex items-center justify-center">
                <PostSkeleton />
            </div>
            <div className="rightHome flex-1 h-full mr-5 rounded-lg bg-gray-500/10 motion-safe:animate-pulse" />
        </div>
    );
}
