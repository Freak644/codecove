import assert from "node:assert/strict";
import test from "node:test";
import { observePostWatch } from "../src/hooks/observePostWatch.js";

function setup(t) {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
    t.mock.method(performance, "now", () => Date.now());
    const doc = new EventTarget();
    doc.visibilityState = "visible";
    let notify;
    let queued = [];
    class Observer {
        constructor(callback) { notify = callback; }
        observe() {}
        disconnect() {}
        takeRecords() {
            const records = queued;
            queued = [];
            return records;
        }
    }
    globalThis.document = doc;
    globalThis.IntersectionObserver = Observer;
    const watches = [];
    const stop = observePostWatch({}, duration => watches.push(duration));
    t.after(() => { stop(); delete globalThis.document; delete globalThis.IntersectionObserver; });
    const entry = ratio => ({ isIntersecting: ratio > 0, intersectionRatio: ratio });
    return {
        watches, stop, tick: ms => t.mock.timers.tick(ms),
        intersect: ratio => notify([entry(ratio)]),
        queue: ratio => queued.push(entry(ratio)),
        visibility(state) { doc.visibilityState = state; doc.dispatchEvent(new Event("visibilitychange")); },
    };
}

test("mount and brief scrolls do not count, five uninterrupted seconds count once", t => {
    const watch = setup(t);
    watch.tick(8000);
    watch.intersect(0.6);
    watch.tick(4999);
    watch.intersect(0);
    watch.intersect(0.75);
    watch.tick(4999);
    assert.deepEqual(watch.watches, []);
    watch.tick(1);
    watch.tick(10000);
    assert.deepEqual(watch.watches, [5000]);
});

test("background time is excluded and closing a post cancels its timer", t => {
    const watch = setup(t);
    watch.intersect(1);
    watch.tick(3000);
    watch.visibility("hidden");
    watch.tick(9000);
    watch.visibility("visible");
    watch.intersect(1);
    watch.tick(4999);
    watch.stop();
    watch.tick(5000);
    assert.deepEqual(watch.watches, []);
});

test("a queued viewport exit cancels a timeout at the five-second boundary", t => {
    const watch = setup(t);
    watch.intersect(1);
    watch.tick(4999);
    watch.queue(0);
    watch.tick(1);
    assert.deepEqual(watch.watches, []);
    watch.intersect(1);
    watch.tick(5000);
    assert.deepEqual(watch.watches, [5000]);
});
