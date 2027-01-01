import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Hand, Feather } from "lucide-react";
import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { BookBlock, Opening } from "./BookContent";
import { useBookPages } from "./useBookPages";
import "./book.css";

function Fold() {
    const id = useId();
    return <svg viewBox="0 0 160 160" aria-hidden="true">
        <defs>
            <linearGradient id={id} x1="40%" y1="40%" x2="68%" y2="74%">
                <stop stopColor="var(--paper)"/>
                <stop offset=".32" stopColor="var(--light)"/>
                <stop offset=".6" stopColor="var(--edge)"/>
                <stop offset="1" stopColor="var(--shadow)"/>
            </linearGradient>
            <radialGradient id={id+"shade"} cx=".46" cy=".46" r=".57">
                <stop stopColor="var(--shadow)"/>
                <stop offset="1" stopColor="var(--paper)"/>
            </radialGradient>
        </defs>
        <path fill={"url(#"+id+"shade)"} d="M0 160 Q94 138 160 0 V148 Q160 160 148 160 Z"/>
        <path fill={"url(#"+id+")"} stroke="var(--light)" strokeWidth="1"
            d="M0 160 C54 156 60 122 68 92 C76 61 150 62 160 0 Q151 61 97 110 Q42 160 0 160Z"/>
    </svg>;
}

function Sheet({page, number, side, post, doc, images}) {
    const topics = post.tags?.slice(0,2).map(tag => tag.tag_name);
    if (!page) return <div className="bk-sheet bk-end" data-side={side}>
        <Feather/><span>EchoNexy</span>
    </div>;
    return <section className="bk-sheet" data-side={side} aria-label={"Page "+number}>
        <div className="bk-running">
            {page.opening && topics?.length ? topics.join("   /   ") : "EchoNexy   /   Articles"}
        </div>
        <div className="bk-text my-scroll-visible">
            {page.opening ? <Opening doc={doc} post={post}/> :
                page.blocks.map(block => <BookBlock key={block.offset} block={block} images={images}/>)}
        </div>
        <div className="bk-number">{number}</div>
    </section>;
}

function PageNav({count, index, width, turn, busy}) {
    const steps = Math.ceil(count / width);
    const current = index / width;
    const start = Math.max(0,Math.min(current - 2, steps - 5));
    const label = width === 2 && index+1 < count ? "Pages "+(index+1)+"–"+(index+2) : "Page "+(index+1);
    return <nav className="bk-nav" aria-label="Article pages">
        <button aria-label="Previous" title="Previous page" disabled={busy || !index}
            onClick={() => turn(index-width)}><ArrowLeft/></button>
        <span role="status">{label} of {count}</span>
        {steps > 1 && <div className="bk-dots">
            {Array.from({length:Math.min(5,steps)},(_,i) => (start+i)*width).map(target =>
                <button key={target} aria-label={"Go to page "+(target+1)}
                    aria-current={index === target ? "page" : undefined}
                    disabled={busy} onClick={() => turn(target)}/>)}
        </div>}
        <button aria-label="Next" title="Next page" disabled={busy || index+width>=count}
            onClick={() => turn(index+width)}><ArrowRight/></button>
        {steps > 1 && <small><Hand/> Drag a corner to turn the page</small>}
    </nav>;
}

export default function Book({doc, post, size, watch}) {
    const {pages, width, groups, samples, ruler} = useBookPages(doc.blocks, size);
    const [position, setPosition] = useState(0);
    const [turning, setTurning] = useState(null);
    const angle = useMotionValue(0);
    const reduce = useReducedMotion();
    const animation = useRef(null);
    const drag = useRef(null);
    const root = useRef(null);
    const focus = Math.max(0, pages.findLastIndex(page => page.offset <= position));
    const index = focus - focus % width;
    const images = (post.images_url || []).slice(doc.has_cover ? 1 : 0);
    const forward = turning?.target > index;

    useEffect(() => {
        animation.current?.stop();
        drag.current = null;
        setTurning(null);
        angle.set(0);
        return () => animation.current?.stop();
    },[pages,angle]);

    function settle(target, direction, commit) {
        const finish = () => {
            if (commit) setPosition(pages[target].offset);
            setTurning(null);
        };
        if (reduce) return finish();
        animation.current = animate(angle,commit ? -180 * direction : 0,{
            duration:commit ? .54 : .25, ease:[.24,.65,.25,1], onComplete:finish,
        });
    }
    function turn(target) {
        if (turning || target === index || !pages[target]) return;
        angle.set(0);
        setTurning({target});
        settle(target, Math.sign(target-index), true);
    }
    useEffect(() => {
        function key(event) {
            if (!root.current || !(event.target instanceof Element)) return;
            if (event.target !== document.body && !event.target.closest(".ar-reader")) return;
            if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
                event.target.closest("input, textarea, select, [contenteditable=true], [role=dialog], .bk-code, .ar-comments") ||
                document.querySelector("dialog[open], .thornPrincess") || root.current.getBoundingClientRect().bottom < 100) return;
            const targets = {ArrowLeft:index-width, ArrowRight:index+width, Home:0,
                End:Math.floor((pages.length-1)/width)*width};
            if (Object.hasOwn(targets,event.key)) {
                event.preventDefault();
                turn(targets[event.key]);
            }
        }
        window.addEventListener("keydown",key);
        return () => window.removeEventListener("keydown",key);
    });
    function start(event,direction) {
        if (turning || !event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const target = index+width*direction;
        drag.current = {x:event.clientX, direction, target, id:event.pointerId, distance:0};
        angle.set(0);
        setTurning({target});
    }
    function move(event) {
        const d = drag.current;
        if (d?.id !== event.pointerId) return;
        d.distance = (d.x-event.clientX)*d.direction;
        const fraction = d.distance / (root.current.clientWidth/width);
        if (!reduce) angle.set(-d.direction * Math.min(175, Math.max(0, fraction * 145)));
    }
    function release(event,cancel = false) {
        const d = drag.current;
        if (d?.id !== event.pointerId) return;
        drag.current = null;
        settle(d.target,d.direction,!cancel && (Math.abs(d.distance)<6 || d.distance > 36));
    }
    function corner(direction) {
        const target = index + direction*width;
        if (!pages[target]) return null;
        return <button className="bk-corner" data-direction={direction}
            aria-label={direction>0 ? "Turn page forward" : "Turn page back"}
            onPointerDown={event => start(event,direction)} onPointerMove={move}
            onPointerUp={event => release(event)} onLostPointerCapture={event => release(event,true)}
            onClick={event => { if (!event.detail) turn(target); }}>
            <Fold/>
        </button>;
    }
    function sheet(i, side) {
        return <Sheet key={side+i} page={pages[i]} number={i+1} {...{side,doc,post,images}}/>;
    }
    const target = turning?.target;
    return <>
        <div className="bk-view" ref={watch}>
            <div className="bk-cover" style={{"--scale":size}}>
                <div className="bk-surface" ref={root}>
                    <div className="bk-sheet bk-ruler" aria-hidden="true" inert>
                        <div ref={ruler} className="bk-text"/>
                    </div>
                    <div hidden ref={samples}>
                        {groups.flat().map(block => <BookBlock key={block.offset} block={block} measuring/>)}
                    </div>
                    {pages.length > 0 && <>
                        {width === 1 ? sheet(target ?? index,"single") : <>
                            {sheet(turning && !forward ? target : index,"left")}
                            {sheet(turning && forward ? target+1 : index+1,"right")}
                        </>}
                        {turning && <motion.div className="bk-turn" aria-hidden="true" inert
                            data-direction={forward ? 1 : -1} style={{rotateY:angle}}>
                            {sheet(index+(forward ? width-1 : 0),forward ? "right" : "left")}
                            {width===2 && sheet(target+(forward ? 0 : 1),forward ? "left" : "right")}
                        </motion.div>}
                        {corner(-1)}
                        {corner(1)}
                    </>}
                </div>
            </div>
        </div>
        {!!pages.length && <PageNav count={pages.length} busy={!!turning} {...{index,width,turn}}/>}
    </>;
}
