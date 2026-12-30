import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { articlePages } from "../../../../server/shared/articles";

// Preserve authored breaks and the text limit. Split further only when a
// particular viewport or font size needs it. Offsets anchor the reading position.
function sections(blocks) {
    let ordinal = 0;
    let offset = 1;
    return articlePages(blocks).map(page => page.map(block => {
        if (block.type !== "ol") ordinal = 0;
        else if (!block.continued) ordinal++;
        const result = {...block, ordinal, offset};
        offset += 1 + (block.runs || []).reduce((sum,run) => sum + run[1].length, 0);
        return result;
    }));
}

function split(runs, count) {
    const before = [], after = [];
    for (const [flags,text] of runs) {
        if (count > 0) before.push([flags, text.slice(0,count)]);
        if (count < text.length) after.push([flags,text.slice(count)]);
        count = Math.max(0,count - text.length);
    }
    return [before,after];
}

// The measuring nodes have the same widths, run styles and spacing as the
// rendered leaves. Only the invisible copies are touched during binary search.
function fit(box, templates, groups) {
    const pages = [{offset:0, opening:true}];
    let source = 0;
    const fits = () => box.scrollHeight <= box.clientHeight;
    for (const group of groups) {
        let page;
        function newPage(offset) {
            page = {offset, blocks:[]};
            pages.push(page);
            box.replaceChildren();
        }
        for (let block of group) {
            const template = templates.children[source++];
            if (!page) newPage(block.offset);
            const sample = template.cloneNode(true);
            box.append(sample);
            if (fits()) {
                page.blocks.push(block);
                continue;
            }
            if (!["p","quote","ul","ol"].includes(block.type) && page.blocks.length) {
                newPage(block.offset);
                box.append(sample);
            }
            // Pictures and code are height-bounded, with scrolling inside long code.
            if (!block.runs || block.type === "pre" || fits()) {
                page.blocks.push(block);
                continue;
            }
            const spans = [...sample.children];
            let text = block.runs.map(run => run[1]).join("");
            let skipped = 0;
            function measure(count) {
                let available = count;
                for (let i=0; i<spans.length; i++) {
                    const run = block.runs[i-skipped]?.[1] || "";
                    spans[i].textContent = run.slice(0, available);
                    available = Math.max(0, available - run.length);
                }
                return fits();
            }
            while (text.length && !measure(text.length)) {
                let low = 0, high = text.length;
                while (high - low > 1) {
                    const mid = Math.floor((low + high)/2);
                    if (measure(mid)) low = mid;
                    else high = mid;
                }
                const space = text.slice(0,low).search(/\s\S*$/u);
                if (space >= 0 && low - space < 42) low = space + 1;
                if (low && /[\uD800-\uDBFF]/.test(text[low-1])) low--;
                if (!low && !page.blocks.length) break;
                if (low) {
                    const [before,after] = split(block.runs,low);
                    page.blocks.push({...block, runs:before});
                    text = text.slice(low);
                    skipped = spans.length - after.length;
                    block = {...block, offset:block.offset + low, runs:after, continued:true};
                }
                newPage(block.offset);
                box.append(sample);
            }
            page.blocks.push(block);
        }
    }
    box.replaceChildren();
    return pages;
}

export function useBookPages(blocks, size) {
    const ruler = useRef(null);
    const samples = useRef(null);
    const groups = useMemo(() => sections(blocks), [blocks]);
    const [layout, setLayout] = useState({pages:[], width:2});
    useLayoutEffect(() => {
        const box = ruler.current;
        let previous;
        function measure() {
            if (!box.clientWidth || !box.clientHeight) return;
            const style = getComputedStyle(box);
            const width = style.getPropertyValue("--leaves").trim() === "1" ? 1 : 2;
            const dimensions = [box.clientWidth, box.clientHeight, style.fontSize, width].join("/");
            if (dimensions === previous) return;
            previous = dimensions;
            setLayout({pages:fit(box, samples.current, groups), width});
        }
        const observer = new ResizeObserver(measure);
        observer.observe(box);
        measure();
        return () => observer.disconnect();
    },[groups,size]);
    return {...layout, groups, ruler, samples};
}
