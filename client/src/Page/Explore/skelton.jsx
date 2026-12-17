import "./explore.css";

export function ExploreSkeletonCards() {
    return <div className="ex-skeleton" role="status" aria-label="Loading Explore posts">
        {Array.from({ length: 6 }, (_, index) => <div key={index}><i /><b /><i /></div>)}
    </div>;
}

export default function ExplorSkel() {
    return <div className="ex-page bg-skin-bg text-skin-text"><main className="ex-main my-scroll-visible"><header className="ex-heading"><h1>Explore</h1></header><ExploreSkeletonCards /></main></div>;
}
