import { setupSwipePanes, showPane } from "./swipe-panes.js?v=30";
import { setupCountUp } from "./count-up.js?v=30";


/*
    Page-wide UI behavior: swipe panels for the game stats
    (home / away on phones) and My Team (starters / bench),
    and numbers that count up when they appear.
*/
document.addEventListener("DOMContentLoaded", () => {
    setupSwipePanes();

    setupCountUp();

    // Team buttons above the stats show the team names
    [
        [".js-home-team-name", ".js-home-tab-name"],
        [".js-away-team-name", ".js-away-tab-name"]
    ].forEach(([sourceSelector, targetSelector]) => {
        const source = document.querySelector(sourceSelector);
        const target = document.querySelector(targetSelector);

        if (!source || !target) return;

        const copy = () => {
            target.textContent = source.textContent.trim() || target.textContent;
        };

        copy();

        new MutationObserver(copy).observe(source, {
            childList: true,
            characterData: true,
            subtree: true
        });
    });

    /*
        In the Android app a new-tab link does nothing in the
        web view; as a plain link the app opens it in the
        phone's browser instead.
    */
    if (window.Capacitor?.isNativePlatform?.()) {
        document.querySelectorAll(".js-external-link").forEach(link => {
            link.removeAttribute("target");
        });
    }

    // A newly picked game opens on the home team
    document.addEventListener("click", event => {
        if (event.target.closest(".game-tab")) {
            showPane("stats", 0);
        }
    });
});
