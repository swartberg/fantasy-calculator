/*
    Numbers that count up when they appear.

    Mark an element:
        <strong data-count-to="12.5">12.5</strong>

    It is rendered with its final value (so it's right even if
    this never runs), then counts up from 0 to it.

    With data-count-key it counts from the value last shown
    under that key instead, so a total that is re-rendered
    (My Team on every change) moves from old to new rather
    than starting over at 0.
*/

const COUNT_DURATION = 1000;

const lastValues = new Map();

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");


export function setupCountUp() {
    document.querySelectorAll("[data-count-to]").forEach(countUp);

    new MutationObserver(records => {
        records.forEach(record => {
            record.addedNodes.forEach(node => {
                if (node.nodeType !== Node.ELEMENT_NODE) return;

                if (node.matches("[data-count-to]")) countUp(node);

                node.querySelectorAll("[data-count-to]").forEach(countUp);
            });
        });
    }).observe(document.body, { childList: true, subtree: true });
}


function countUp(element) {
    if (element.dataset.counted) return;

    element.dataset.counted = "true";

    const to = Number(element.dataset.countTo);

    if (!Number.isFinite(to)) return;

    const key = element.dataset.countKey;

    const from = key && lastValues.has(key)
        ? lastValues.get(key)
        : 0;

    if (key) lastValues.set(key, to);

    if (from === to || reducedMotion?.matches) return;

    // Whole numbers count in whole steps, others to one decimal
    const decimals = Number.isInteger(to) && Number.isInteger(from) ? 0 : 1;

    const finalText = element.textContent;

    const start = performance.now();

    element.classList.add("is-counting");

    // Text we last wrote; anything else means other code updated it
    let written = "";

    const write = text => {
        written = text;
        element.textContent = text;
    };

    const step = now => {
        // Removed, re-rendered or updated by other code meanwhile
        if (!element.isConnected || element.textContent !== written) {
            element.classList.remove("is-counting");

            return;
        }

        const progress = Math.min(1, (now - start) / COUNT_DURATION);

        // Ease out: quick start, gentle landing
        const eased = 1 - Math.pow(1 - progress, 3);

        const value = from + (to - from) * eased;

        if (progress < 1) {
            write(value.toFixed(decimals));

            requestAnimationFrame(step);
        }
        else {
            write(finalText);

            element.classList.remove("is-counting");
            element.classList.add("is-counted");
        }
    };

    write(from.toFixed(decimals));

    requestAnimationFrame(step);
}
