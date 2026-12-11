export default function PostSkeleton() {
    return (
        <div role="status" aria-label="Loading post" className="singlePost m-3 w-120 max-w-full rounded-xl p-4 motion-safe:animate-pulse">
            <div className="mb-3 flex h-12 items-center gap-3">
                <div className="size-10 rounded-full bg-gray-500/40" />
                <div className="h-4 w-32 rounded bg-gray-500/40" />
            </div>
            <div className="mb-3 h-3 w-2/3 rounded bg-gray-500/40" />
            <div className="h-100 rounded-lg bg-gray-500/30" />
            <div className="mt-3 h-7 rounded-lg bg-gray-500/30" />
        </div>
    );
}
