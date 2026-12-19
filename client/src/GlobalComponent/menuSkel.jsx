import MenuLayout from "./menuLayout";

export function ProfileSkeleton() {
    return (
        <div role="status" className="flex items-center gap-2 rounded-lg bg-indigo-600/10 p-2 motion-safe:animate-pulse">
            <span className="sr-only">Loading profile</span>
            <span className="size-8 shrink-0 rounded-full bg-gray-500/20" />
            <div className="w-full space-y-2 max-[1025px]:hidden">
                <div className="h-3 w-2/3 rounded bg-gray-500/20" />
                <div className="h-2 w-1/2 rounded bg-gray-500/20" />
                <div className="h-3 w-full rounded bg-gray-500/20" />
            </div>
        </div>
    );
}

export default function MenuSkeleton() {
    return (
        <MenuLayout mobileContent={
            <div role="status" className="relative flex h-full items-center justify-around pt-3 motion-safe:animate-pulse">
                <span className="sr-only">Loading navigation</span>
                {Array.from({ length: 5 }, (_, i) => (
                    <span key={i} className="size-7 rounded-full bg-gray-500/20" />
                ))}
            </div>
        }>
            <div role="status" className="my-scroll flex min-h-0 w-full flex-1 flex-col gap-2 p-1 motion-safe:animate-pulse">
                <span className="sr-only">Loading navigation</span>
                <div className="my-1 size-8 shrink-0 rounded bg-gray-500/20" />
                {[1, 5, 4, 2].map(count => (
                    <div key={count} className="shrink-0">
                        {count > 1 && <div className="my-2 h-2 w-1/3 rounded bg-gray-500/20 max-[1025px]:hidden" />}
                        {Array.from({ length: count }, (_, i) => (
                            <div key={i} className="flex h-10 items-center gap-2 px-2" aria-hidden="true">
                                <span className="size-5 rounded bg-gray-500/20" />
                                <span className="h-3 w-1/2 rounded bg-gray-500/20 max-[1025px]:hidden" />
                            </div>
                        ))}
                    </div>
                ))}
                <div className="mt-auto"><ProfileSkeleton /></div>
                <div className="h-8 shrink-0 rounded bg-gray-500/20" />
            </div>
        </MenuLayout>
    );
}
