import { useEffect, useMemo, useRef, useState } from "react";
import { calendarCells, dateAt } from "./profileData";

const labels = { article:"Articles", moment:"Moments", project:"Projects", comment:"Comments",
    solution:"Accepted solutions", edit:"Source updates", release:"Releases" };
const weekdays = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const month = new Intl.DateTimeFormat("en", { month:"short", timeZone:"UTC" });
const date = new Intl.DateTimeFormat("en", { dateStyle:"medium", timeZone:"UTC" });
const summary = cell => date.format(dateAt(cell.day)) + " · " + (cell.count ?
    Object.entries(cell.activity).map(([key,n]) => n + " " + labels[key].toLowerCase()).join(" · ") : "No contributions");

export default function ContributionCalendar({ activity }) {
    const cells = useMemo(() => calendarCells(activity), [activity]);
    const [selected, setSelected] = useState(null);
    const [hover, setHover] = useState(null);
    const scroller = useRef(null);
    const focus = hover ?? selected;
    const current = focus == null ? null : cells[focus];
    useEffect(() => {
        const element = scroller.current;
        const observer = new ResizeObserver(() => { element.scrollLeft = element.scrollWidth; });
        observer.observe(element);
        return () => observer.disconnect();
    }, [activity.today]);

    function navigate(event, i) {
        const step = { ArrowRight:7, ArrowLeft:-7, ArrowUp:-1, ArrowDown:1 }[event.key];
        if (!step) return;
        event.preventDefault();
        setHover(null);
        const next = Math.max(0, Math.min(cells.length-1, i+step));
        event.currentTarget.parentElement.children[next].focus();
    }
    const columns = cells.at(-1).column;
    return <section className="lab-card lab-activity">
        <h2>Contribution activity</h2>
        <p className="lab-sub">{activity.total.toLocaleString()} {activity.total === 1 ? "contribution" : "contributions"} in the last year</p>
        <div className="lab-scroller my-scroll-x" ref={scroller}>
            <div className="lab-chart" style={{ "--weeks": columns }}>
                <div className="lab-months">{cells.filter(cell => dateAt(cell.day).getUTCDate() === 1 && cell.column < columns-1)
                    .map(cell => <span key={cell.day} style={{ gridColumn: cell.column }}>{month.format(dateAt(cell.day))}</span>)}</div>
                <div className="lab-weekdays" aria-hidden="true">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
                <div className="lab-days" role="group" aria-label="Daily contributions in UTC. Use arrow keys to explore."
                    onMouseLeave={() => setHover(null)}>
                    {cells.map((cell,i) => <button key={cell.day} aria-label={summary(cell)}
                        tabIndex={i === (selected ?? cells.length - 1) ? 0 : -1}
                        onFocus={() => setSelected(i)} onClick={() => setSelected(i)}
                        onKeyDown={e => navigate(e,i)} onMouseEnter={() => setHover(i)}
                        data-level={cell.count >= 8 ? 4 : cell.count >= 4 ? 3 : cell.count >= 2 ? 2 : cell.count}
                        style={{ gridColumn: cell.column, gridRow: cell.row }} />)}
                </div>
            </div>
        </div>
        <div className="lab-legend"><span>{current ? summary(current) : ""}</span>
            <div>Less {[0,1,2,3,4].map(n => <i key={n} data-level={n}/>)} More</div>
        </div>
    </section>;
}
