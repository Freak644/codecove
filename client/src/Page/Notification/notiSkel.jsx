import { Rows, Shape } from "../../components/loading/Shapes";
export default function NotificationSkeleton() {
    return <section className="underTaker no-copy flex-col bg-blue-950/30 rounded-lg overflow-hidden text-skin-text">
        <header className="w-full shrink-0 px-2 py-3 border-b border-gray-400/20">
            <div className="flex items-center justify-between h-9">
                <h2 className="text-lg">Notifications</h2><button disabled>Mark all as read</button>
            </div>
            <div className="mt-3 flex items-center justify-between h-[50px] rounded-lg border border-gray-500/40 p-1">
                {["All","Post","Mentions","Follow"].map(label => <button className="text-xs grow" disabled key={label}>{label}</button>)}
            </div>
        </header>
        <div className="min-h-0 w-full flex-1 overflow-hidden"><Rows label="Loading notifications" count={10}/></div>
    </section>;
}
