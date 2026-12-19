import LogoCom from "../../../utils/logoComp";

export default function PasswordSkeleton() {
    return (
        <div className="underTaker text-skin-text" role="status">
            <span className="sr-only">Loading password and avatar settings…</span>
            <div className="picPass flex items-center justify-center" aria-hidden="true">
                <div className="formDiv">
                    <form inert>
                        <LogoCom />
                        <div className="inputDiv h-20! flex-col! items-center! gap-2 motion-safe:animate-pulse">
                            <div className="size-13 rounded-full bg-current/15" />
                            <div className="h-3 w-16 rounded-full bg-current/20" />
                        </div>
                        <div className="inputDiv flex-col! gap-2 motion-safe:animate-pulse">
                            <div className="flex h-10 w-full items-center justify-between rounded-xl bg-current/10 px-3">
                                <div className="h-3 w-24 rounded-full bg-current/15" />
                                <div className="size-4 rounded-full bg-current/15" />
                            </div>
                            <div className="flex w-full items-center gap-1.5">
                                <div className="h-2 flex-1 rounded bg-current/20" />
                                <div className="h-2 flex-1 rounded bg-current/20" />
                                <div className="h-2 flex-1 rounded bg-current/20" />
                                <div className="h-3 w-16 rounded bg-current/15" />
                            </div>
                        </div>
                        <div className="inputDiv motion-safe:animate-pulse">
                            <div className="mx-6 mt-3 h-3 w-12 rounded-full bg-current/20" />
                            <div className="h-9 w-20 rounded-lg bg-blue-500/30" />
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
