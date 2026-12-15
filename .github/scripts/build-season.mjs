/*
    Builds data/season.json: every finished game of the current
    EuroLeague season, with each player's stats and fantasy points.

    The app reads this one file instead of requesting each game
    from the EuroLeague feed, so profiles, season rankings and
    totals load at once on every device. Live and unplayed games
    are left out; the app still fetches those itself.

    Games are scored with the app's own code (scripts/api-stats.js),
    so the numbers match exactly. Runs every 12 hours from
    .github/workflows/season-data.yml. Only games not in the file
    yet are fetched, and the file is only rewritten when new
    games were added.
*/

import { readFile, writeFile, mkdir } from "node:fs/promises";

import {
    parsePlayByPlay,
    SEASON_CODE,
    SCORING_VERSION,
    ROUNDS_PER_SEASON
} from "../../scripts/api-stats.js";

const OUTPUT = "data/season.json";

// Overridable only for local testing against a mock feed
const FEED_URL = process.env.EUROLEAGUE_FEED_URL || "https://live.euroleague.net/api/PlaybyPlay";

const FORMAT = 1;

const GAMES_PER_ROUND = 10;

// Be gentle with the feed: one request at a time, with a pause
const REQUEST_GAP = 400;
const RETRY_DELAYS = [2000, 5000, 15000, 30000];

// Rounds are played in order; two empty rounds in a row = season so far is done
const EMPTY_ROUNDS_TO_STOP = 2;

// Order of each player's numbers in the file
const PLAYER_FIELDS = ["id", "name", "team", "fpts", "points", "rebounds", "assists", "turnovers", "fouls"];

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));


async function main() {
    const existing = await readExisting();

    const games = { ...existing.games };

    let added = 0;
    let live = 0;
    let emptyRounds = 0;

    for (let round = 1; round <= ROUNDS_PER_SEASON; round++) {
        let roundHasGames = false;

        for (let index = 1; index <= GAMES_PER_ROUND; index++) {
            const gameCode = (round - 1) * GAMES_PER_ROUND + index;

            // Finished games never change
            if (games[gameCode]) {
                roundHasGames = true;

                continue;
            }

            const data = await fetchGame(gameCode);

            if (!data) continue;

            const result = quietly(() => parsePlayByPlay(data));

            if (!result.players.length) continue;

            roundHasGames = true;

            if (result.Live) {
                live++;

                continue;
            }

            games[gameCode] = {
                round,
                players: result.players.map(player => [
                    String(player.id),
                    player.Name,
                    player.Team,
                    player.Fantasy_Points,
                    player.Points,
                    player.Rebounds,
                    player.Assists,
                    player.Turnovers,
                    player.Fouls
                ])
            };

            added++;
        }

        emptyRounds = roundHasGames ? 0 : emptyRounds + 1;

        if (emptyRounds >= EMPTY_ROUNDS_TO_STOP) break;
    }

    const total = Object.keys(games).length;

    console.log(`${total} finished games (${added} new), ${live} live skipped.`);

    if (!added && existing.valid) {
        console.log("No new games; file unchanged.");

        return;
    }

    const output = {
        format: FORMAT,
        season: SEASON_CODE,
        scoringVersion: SCORING_VERSION,
        updatedAt: new Date().toISOString(),
        fields: PLAYER_FIELDS,
        games
    };

    await mkdir("data", { recursive: true });

    await writeFile(OUTPUT, JSON.stringify(output));

    console.log(`Wrote ${OUTPUT}.`);
}


/*
    The current file, if it's for this season and scoring rules.
    A new season or a scoring change starts over from scratch.
*/
async function readExisting() {
    try {
        const file = JSON.parse(await readFile(OUTPUT, "utf8"));

        if (
            file.format === FORMAT &&
            file.season === SEASON_CODE &&
            file.scoringVersion === SCORING_VERSION &&
            file.games
        ) {
            return { valid: true, games: file.games };
        }

        console.log("Existing file is for another season or scoring version; rebuilding.");
    }
    catch (error) {
        console.log("No existing season file; building from scratch.");
    }

    return { valid: false, games: {} };
}


/*
    Raw play-by-play for a game, or null when it has no data
    (not played yet). Retries rate limits and server errors;
    throws if the feed keeps failing, so a bad run never
    writes a half-empty file.
*/
async function fetchGame(gameCode) {
    const url = `${FEED_URL}?gamecode=${gameCode}&seasoncode=${SEASON_CODE}`;

    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
        await wait(attempt ? RETRY_DELAYS[attempt - 1] : REQUEST_GAP);

        let response;

        try {
            response = await fetch(url, {
                headers: { Accept: "application/json" }
            });
        }
        catch (error) {
            console.log(`Game ${gameCode}: network error (${error.message}), retrying.`);

            continue;
        }

        if (response.status === 429 || response.status >= 500) {
            console.log(`Game ${gameCode}: HTTP ${response.status}, retrying.`);

            continue;
        }

        // Unplayed or unknown game codes
        if (!response.ok) return null;

        const text = await response.text();

        if (!text.trim()) return null;

        return JSON.parse(text);
    }

    throw new Error(`Game ${gameCode} could not be loaded after ${RETRY_DELAYS.length + 1} attempts`);
}


// The app's scoring code logs a debug line per finished game; keep the job log readable
function quietly(task) {
    const log = console.log;

    console.log = () => {};

    try {
        return task();
    }
    finally {
        console.log = log;
    }
}


main().catch(error => {
    console.error(error);

    process.exit(1);
});
