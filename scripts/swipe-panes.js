/*
    Side-swipe panels with buttons.

    Markup:
        <div class="swipe-group js-swipe-group" data-swipe-key="name">
            <div class="swipe-tabs">
                <button class="swipe-tab js-swipe-tab">…</button> (one per panel)
            </div>
            <div class="swipe-panes js-swipe-panes">
                <div>panel</div> …
            </div>
        </div>

    The panels sit in a horizontally scrolling, snapping row:
    swipe between them or tap a button. The open panel is
    remembered per key, so a group that is re-rendered (My Team
    re-renders on every change) stays on the same panel.

    When the panels don't overflow (desktop layouts show them
    side by side) none of this has any effect.
*/

// Open panel per group key
const openPanes = {};

const boundGroups = new WeakSet();


export function setupSwipePanes() {
    bindAll();

    // Groups rendered later (My Team) are bound as they appear
    new MutationObserver(bindAll).observe(document.body, {
        childList: true,
        subtree: true
    });
}


// Jump a group to a panel, e.g. back to the first one
export function showPane(key, index, smooth = false) {
    openPanes[key] = index;

    const group = document.querySelector(`.js-swipe-group[data-swipe-key="${key}"]`);

    group?.swipeShow?.(index, smooth);
}


function bindAll() {
    document.querySelectorAll(".js-swipe-group").forEach(bindGroup);
}


function bindGroup(group) {
    if (boundGroups.has(group)) return;

    const panes = group.querySelector(".js-swipe-panes");
    const tabs = [...group.querySelectorAll(".js-swipe-tab")];

    if (!panes) return;

    boundGroups.add(group);

    const key = group.dataset.swipeKey;

    const panels = () => [...panes.children];

    const overflows = () => panes.scrollWidth > panes.clientWidth + 1;

    // Scroll position that puts a panel at the left edge
    const offsetOf = index => {
        const list = panels();

        return (list[index]?.offsetLeft || 0) - (list[0]?.offsetLeft || 0);
    };

    // Container is as tall as the open panel, so a short panel
    // doesn't leave a gap under it
    const fitHeight = () => {
        const panel = panels()[openPanes[key] || 0];

        panes.style.height = overflows() && panel
            ? `${panel.offsetHeight}px`
            : "";
    };

    const setActive = index => {
        const changed = group.dataset.pane !== String(index);

        openPanes[key] = index;

        group.dataset.pane = index;

        tabs.forEach((tab, tabIndex) => {
            const active = tabIndex === index;

            tab.classList.toggle("is-active", active);
            tab.setAttribute("aria-selected", String(active));
        });

        fitHeight();

        // Lets a panel load its content when it's first opened
        if (changed) {
            group.dispatchEvent(new CustomEvent("swipe:change", { detail: { index } }));
        }
    };

    const show = (index, smooth) => {
        setActive(index);

        panes.scrollTo({
            left: offsetOf(index),
            behavior: smooth ? "smooth" : "instant"
        });
    };

    group.swipeShow = show;

    tabs.forEach((tab, index) => {
        tab.addEventListener("click", () => show(index, true));
    });

    // Swiping: the panel nearest the left edge is the open one
    let frame = null;

    panes.addEventListener("scroll", () => {
        cancelAnimationFrame(frame);

        frame = requestAnimationFrame(() => {
            if (!overflows()) return;

            const list = panels();

            let nearest = 0;

            list.forEach((_, index) => {
                if (
                    Math.abs(offsetOf(index) - panes.scrollLeft) <
                    Math.abs(offsetOf(nearest) - panes.scrollLeft)
                ) {
                    nearest = index;
                }
            });

            if (nearest !== openPanes[key]) {
                setActive(nearest);
            }
        });
    }, { passive: true });

    /*
        Re-snap and re-fit when sizes change: the view was hidden
        (zero width) when rendered, the phone rotated, or panel
        content loaded.
    */
    let lastWidth = panes.clientWidth;

    const resize = new ResizeObserver(() => {
        if (!group.isConnected) {
            resize.disconnect();

            return;
        }

        // Only a width change moves the panels; height changes
        // (including our own fitting) mustn't interrupt a swipe
        if (panes.clientWidth !== lastWidth) {
            lastWidth = panes.clientWidth;

            panes.scrollTo({ left: offsetOf(openPanes[key] || 0), behavior: "instant" });
        }

        fitHeight();
    });

    resize.observe(panes);

    panels().forEach(panel => resize.observe(panel));

    show(openPanes[key] || 0, false);
}
