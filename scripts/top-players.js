import { TEAM_ABB } from "./teams.js?v=35";
import { isPlayerSelected, getMyTeam } from "./my-team.js?v=35";
import { getGameSummaries, getRoundGames } from "./season-games.js?v=35";
import { getBestLineup, scoreTeam } from "./round-scores.js?v=35";

// Role tags for the best possible lineup
const ROLE_TAGS = {
    captain: { label: "C", title: "Captain (2x)" },
    starter: { label: "S", title: "Starter" },
    sixth: { label: "6", title: "6th man" },
    bench: { label: "B", title: "Bench (0.5x)" }
};

const TOP_COUNT = 10;

// Live games update this often while the tab is open
const REFRESH_INTERVAL = 20000;

let refreshLoop = null;

// Ignore results of a render that a newer one replaced
let renderToken = 0;
let seasonToken = 0;

// Round the Season panel was last built for (null: not built)
let seasonRound = null;

// Season ranking: only players with at least half the rounds' games
const SEASON_MIN_SHARE = .5;


/* =========================
   SETUP
========================= */

/*
    Top Players tab, two swipe panels:
    - Round: the selected round's 10 best fantasy scorers,
      its worst one and the best possible lineup
    - Season: the 10 best fantasy point averages through
      the selected round (loaded when first opened)
*/
export function setupTopPlayers({ getRound }) {
    const view = document.querySelector(".js-view-top-players");
    const roundSelector = document.querySelector(".js-select-round");

    if (!view) return;

    const isOpen = () => view.style.display === "block";

    const group = buildPanels();

    if (!group) return;

    const seasonOpen = () => group.dataset.pane === "1";

    // Season panel loads the first time it's opened for a round
    group.addEventListener("swipe:change", event => {
        if (event.detail.index === 1 && seasonRound !== getRound()) {
            renderSeasonTop(getRound());
        }
    });

    document.addEventListener("click", event => {
        const tab = event.target.closest(".js-view-tab");

        if (!tab) return;

        if (tab.dataset.view === "top-players") {
            renderTopPlayers(getRound(), true);

            if (seasonOpen() && seasonRound !== getRound()) {
                renderSeasonTop(getRound());
            }
        }
        else {
            stopRefresh();
        }
    });

    roundSelector?.addEventListener("change", () => {
        // The season ranking is through the selected round
        seasonRound = null;

        if (isOpen()) {
            renderTopPlayers(getRound(), true);

            if (seasonOpen()) {
                renderSeasonTop(getRound());
            }
        }
    });
}


// The Round / Season switch and its two panels, built once
function buildPanels() {
    const container = document.querySelector(".top-players-container");

    if (!container) return null;

    container.innerHTML = `
        <div class="swipe-group top-players-swipe js-swipe-group" data-swipe-key="top-players">
            <div class="swipe-tabs" role="tablist">
                <button class="swipe-tab js-swipe-tab" type="button" role="tab">Round</button>
                <button class="swipe-tab js-swipe-tab" type="button" role="tab">Season</button>
            </div>

            <div class="swipe-panes js-swipe-panes">
                <div class="swipe-pane js-top-round"></div>
                <div class="swipe-pane js-top-season"></div>
            </div>
        </div>
    `;

    return container.querySelector(".js-swipe-group");
}


function stopRefresh() {
    if (refreshLoop) {
        clearInterval(refreshLoop);

        refreshLoop = null;
    }
}


/* =========================
   RENDER
========================= */

/*
    showLoading is true for the first render of a
    round; live refreshes update in place.
*/
async function renderTopPlayers(round, showLoading) {
    const container = document.querySelector(".js-top-round");

    if (!container) return;

    const token = ++renderToken;

    stopRefresh();

    if (showLoading) {
        container.innerHTML = `
            <div class="my-team-loading">
                Loading round ${round}…
            </div>
        `;
    }

    let summaries;

    try {
        summaries = await getGameSummaries(getRoundGames(round));
    }
    catch (error) {
        console.error("Error loading top players:", error);

        if (token !== renderToken) return;

        container.innerHTML = `
            <div class="my-team-empty">
                <span>TOP PLAYERS</span>
                <p>
                    Couldn't load this round.
                    <button class="retry-button js-top-retry" type="button">Retry</button>
                </p>
            </div>
        `;

        container.querySelector(".js-top-retry").addEventListener("click", () => {
            renderTopPlayers(round, true);
        });

        return;
    }

    if (token !== renderToken) return;

    const players = getRoundPlayers(summaries);

    if (!players.length) {
        container.innerHTML = `
            <div class="my-team-empty">
                <span>TOP PLAYERS</span>
                <p>No games in round ${round} have been played yet.</p>
            </div>
        `;

        return;
    }

    const ranked = [...players].sort(byBest);

    const top = ranked.slice(0, TOP_COUNT);

    const worst = ranked[ranked.length - 1];

    const liveGames = summaries.filter(summary => summary.live).length;

    // Ranked order already puts the best lineup first: the top 10
    const best = getBestLineup(ranked);

    const lineupRoles = new Map(best.lineup.map(player => [
        String(player.id),
        player.captain ? "captain" : player.role
    ]));

    container.innerHTML = `
        ${renderBestLineup(best, players, round, liveGames)}

        <div class="my-team-header">
            <span>TOP ${TOP_COUNT}</span>
            <strong>ROUND ${round}${liveGames ? ` · <em class="top-players-live">${liveGames} LIVE</em>` : ""}</strong>
        </div>

        <div class="my-team-player-list">
            ${top.map((player, index) =>
                createPlayerRow(player, index + 1, round, false, lineupRoles.get(String(player.id)))
            ).join("")}
        </div>

        <div class="top-players-worst">
            <div class="my-team-section-title top-players-worst-title">
                WORST OF THE ROUND
            </div>

            <div class="my-team-player-list">
                ${createPlayerRow(worst, ranked.length, round, true)}
            </div>
        </div>
    `;

    // Keep live rounds current while the tab stays open
    if (liveGames) {
        refreshLoop = setInterval(() => {
            renderTopPlayers(round, false);
        }, REFRESH_INTERVAL);
    }
}


/* =========================
   SEASON
========================= */

/*
    Highest average fantasy points over finished games,
    through the selected round. Players need at least half
    as many games as there are rounds with finished games,
    so one big night doesn't top the list.
*/
async function renderSeasonTop(round) {
    const container = document.querySelector(".js-top-season");

    if (!container) return;

    const token = ++seasonToken;

    seasonRound = round;

    container.innerHTML = `
        <div class="my-team-loading js-season-top-loading">Loading season…</div>
    `;

    const games = Array.from({ length: round }, (_, index) => getRoundGames(index + 1)).flat();

    let summaries;

    try {
        summaries = await getGameSummaries(games, (loaded, total) => {
            const loading = container.querySelector(".js-season-top-loading");

            if (token === seasonToken && loading) {
                loading.textContent = `Loading season… ${Math.round(loaded / total * 100)}%`;
            }
        });
    }
    catch (error) {
        console.error("Error loading season top players:", error);

        if (token !== seasonToken) return;

        seasonRound = null;

        container.innerHTML = `
            <div class="my-team-empty">
                <span>SEASON</span>
                <p>
                    Couldn't load the season.
                    <button class="retry-button js-season-top-retry" type="button">Retry</button>
                </p>
            </div>
        `;

        container.querySelector(".js-season-top-retry").addEventListener("click", () => {
            renderSeasonTop(round);
        });

        return;
    }

    if (token !== seasonToken) return;

    const finished = summaries.filter(summary => !summary.live);

    const roundsPlayed = new Set(finished.map(summary => Math.ceil(summary.gameCode / 10))).size;

    const minGames = Math.max(1, Math.ceil(roundsPlayed * SEASON_MIN_SHARE));

    const ranked = getSeasonPlayers(finished)
        .filter(player => player.games >= minGames)
        .sort((a, b) => b.fpts - a.fpts || b.points - a.points)
        .slice(0, TOP_COUNT);

    if (!ranked.length) {
        container.innerHTML = `
            <div class="my-team-empty">
                <span>SEASON</span>
                <p>No finished games through round ${round} yet.</p>
            </div>
        `;

        return;
    }

    container.innerHTML = `
        <div class="my-team-header">
            <span>TOP ${TOP_COUNT} AVERAGES</span>
            <strong>THROUGH ROUND ${round}</strong>
        </div>

        <p class="top-players-season-note">
            Average fantasy points per finished game · at least ${minGames} ${minGames === 1 ? "game" : "games"}
        </p>

        <div class="my-team-player-list">
            ${ranked.map((player, index) => createSeasonRow(player, index + 1, round)).join("")}
        </div>
    `;
}


// Per player: games, average fantasy points and points, latest team
function getSeasonPlayers(summaries) {
    const players = new Map();

    // Oldest first, so the latest game's team wins
    [...summaries]
        .sort((a, b) => a.gameCode - b.gameCode)
        .forEach(summary => {
            summary.players.forEach(player => {
                const id = String(player.id);

                const entry = players.get(id) || {
                    id,
                    name: player.name,
                    games: 0,
                    totalFpts: 0,
                    totalPoints: 0
                };

                entry.team = player.team;
                entry.games += 1;
                entry.totalFpts += Number(player.fpts) || 0;
                entry.totalPoints += Number(player.points) || 0;

                players.set(id, entry);
            });
        });

    return [...players.values()].map(player => ({
        ...player,
        fpts: player.totalFpts / player.games,
        points: player.totalPoints / player.games
    }));
}


function createSeasonRow(player, rank, round) {
    const inMyTeam = isPlayerSelected(round, player.id);

    return `
        <div
            class="my-team-player top-player js-open-profile ${inMyTeam ? "is-in-my-team" : ""}"
            data-player-id="${player.id}"
            data-player-name="${player.name}"
            data-player-team="${player.team}"
        >
            <div class="my-team-player-info">
                <span class="top-player-rank ${rank === 1 ? "is-first" : ""}">${rank}</span>

                <img
                    class="top-player-logo"
                    src="images/teams/${player.team}.svg"
                    alt="${player.team}"
                >

                <span class="my-team-player-name">${formatPlayerName(player.name)}</span>
                <span class="my-team-player-team">${TEAM_ABB[player.team] || player.team}</span>
            </div>

            <div class="top-player-stats">
                <span>${player.games} GP · ${player.points.toFixed(1)} PTS</span>
            </div>

            <div class="my-team-player-score">
                <span class="my-team-contribution">${player.fpts.toFixed(1)}</span>
            </div>
        </div>
    `;
}


/*
    Best possible lineup total, and the user's team
    score for the round next to it.
*/
function renderBestLineup(best, players, round, liveGames) {
    const myTeam = getMyTeam(round);

    let comparison = `<span class="best-lineup-note">Pick a team for round ${round} to compare.</span>`;

    if (myTeam.players?.length) {
        const points = new Map(players.map(player => [String(player.id), player.fpts]));

        const myScore = scoreTeam(myTeam.players, points);

        const share = best.total > 0 ? Math.round(myScore / best.total * 100) : 0;

        comparison = `
            <span class="best-lineup-mine">
                Your team <strong>${formatFantasyPoints(myScore)}</strong>
                <em>${share}% of best</em>
            </span>
        `;
    }

    return `
        <div class="best-lineup">
            <div class="best-lineup-main">
                <span class="best-lineup-label">BEST POSSIBLE LINEUP</span>
                <strong class="best-lineup-total" data-count-to="${best.total}" data-count-key="best-lineup">${formatFantasyPoints(best.total)}</strong>
                <span class="best-lineup-note">
                    Top scorer as captain, next five at full points, next four on the bench${liveGames ? " · so far" : ""}
                </span>
            </div>

            ${comparison}
        </div>
    `;
}


function createPlayerRow(player, rank, round, worst = false, lineupRole = null) {
    const inMyTeam = isPlayerSelected(round, player.id);

    const tag = lineupRole && ROLE_TAGS[lineupRole];

    return `
        <div
            class="my-team-player top-player js-open-profile ${worst ? "is-worst" : ""} ${inMyTeam ? "is-in-my-team" : ""}"
            data-player-id="${player.id}"
            data-player-name="${player.name}"
            data-player-team="${player.team}"
        >
            <div class="my-team-player-info">
                <span class="top-player-rank ${rank === 1 && !worst ? "is-first" : ""}">${rank}</span>

                <img
                    class="top-player-logo"
                    src="images/teams/${player.team}.svg"
                    alt="${player.team}"
                >

                <span class="my-team-player-name">${formatPlayerName(player.name)}</span>
                <span class="my-team-player-team">${TEAM_ABB[player.team] || player.team}</span>

                ${tag ? `<span class="lineup-tag is-${lineupRole}" title="${tag.title}">${tag.label}</span>` : ""}
            </div>

            <div class="top-player-stats">
                ${player.opponent ? `<span>vs ${TEAM_ABB[player.opponent] || player.opponent}</span>` : ""}
                <span>${player.points} PTS</span>
                ${player.live ? `<span class="top-players-live">LIVE</span>` : ""}
            </div>

            <div class="my-team-player-score">
                <span class="my-team-contribution">${formatFantasyPoints(player.fpts)}</span>
            </div>
        </div>
    `;
}


/* =========================
   DATA
========================= */

// Every player in the round's games, with their opponent
function getRoundPlayers(summaries) {
    return summaries.flatMap(summary =>
        summary.players.map(player => ({
            ...player,
            fpts: Number(player.fpts) || 0,
            points: Number(player.points) || 0,
            live: summary.live,
            opponent: summary.players.find(other => other.team !== player.team)?.team
        }))
    );
}


// Highest fantasy points first; ties go to more points scored
function byBest(a, b) {
    return b.fpts - a.fpts || b.points - a.points;
}


/* =========================
   HELPERS
========================= */

// "LAST, FIRST" → "F Last"-style, same as the rest of the app
function formatPlayerName(name = "") {
    const parts = name.split(",");

    if (parts.length < 2) return name;

    return `${parts[1]?.trim()?.[0] || ""} ${parts[0].trim()}`;
}


function formatFantasyPoints(points) {
    const value = Number(points) || 0;

    return Number.isInteger(value)
        ? value.toString()
        : value.toFixed(1);
}
