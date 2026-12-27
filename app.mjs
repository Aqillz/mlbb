import { advantage, draftStats, gamesIn, matchesIn, pairStats, playerStats, ratio, roles, sourceDifferences, standings, sum, teamStats } from "./analytics.mjs";
import { applyLayout, enableLayoutEditor, loadLayout } from "./layout.mjs";
import portraits from "./portraits.mjs";

const view = document.querySelector("#view");
const scope = document.querySelector("#scope");
const nav = [...document.querySelectorAll("[data-view]")];
const number = new Intl.NumberFormat("en");
const format = value => value == null ? "—" : number.format(Math.round(value));
const rate = value => value == null ? "—" : (value * 100).toFixed(1).replace(/\.0$/, "") + "%";
const clock = seconds => Math.floor(Math.round(seconds) / 60) + ":" + String(Math.round(seconds) % 60).padStart(2, "0");
const signed = value => value > 0 ? "+" + format(value) : format(value);
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[ch]);
const sourceLink = (url, label) => {
  const address = new URL(url);
  return address.protocol === "https:" ? `<a href="${esc(address.href)}" rel="noreferrer">${esc(label)}</a>` : esc(label);
};

let data;
let matchId;
let activeGame = 0;
let observer;
let layout = loadLayout();
applyLayout(layout);
enableLayoutEditor(() => layout, next => {
  layout = next;
  applyLayout(layout);
  if (data) render();
});
view.addEventListener("error", event => {
  if (event.target.matches("img[data-portrait]") && !event.target.src.endsWith("/assets/blank.png")) {
    event.target.src = "assets/blank.png";
  }
}, true);
const timelines = new Map();
const filters = { team: "", hero: "", draftSort: "presence", pair: "synergy", min: "2", playerTeam: "", role: "",
  playerSort: "games", seriesTeam: "", seriesFilter: "", seriesPhase: "", seriesPage: 1, pairPage: 1, timelinePlayer: "", counterMin: "1" };
const hero = id => esc(data.heroes[id] ?? id);
const allGames = () => gamesIn(data, matchId);
const selected = () => data.matches.find(match => match.id === matchId);
const route = () => {
  const [section, detail] = location.hash.slice(1).split("/");
  if (detail && section === "players") return "playerProfile";
  if (detail && section === "teams") return "teamProfile";
  if (detail && section === "draft") return "heroProfile";
  return nav.some(link => link.dataset.view === section) ? section : "overview";
};
const teamTitle = code => code === "ONIC" ? "ONIC PH" : code;
const shortTitle = match => match.teams.map(teamTitle).join(" vs ");
const scopeName = match => match ? shortTitle(match) : ({ regular: "Regular season", playoffs: "Playoffs" }[matchId] ?? "Full season");
const date = stamp => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(stamp));
const tag = (side, label) => `<span class="tag ${side}">${esc(label)}</span>`;
const empty = message => `<p class="empty">${esc(message)}</p>`;

const heroPortraits = new Set(["atlas", "barats", "freya", "hirara", "marcel", "paquito"]);

function heroPhoto(id) {
  const image = heroPortraits.has(id) ? `assets/heroes/${id}.jpg` : "assets/blank.png";
  return `<img class="hero-portrait" src="${image}" alt="" data-portrait loading="lazy" width="38" height="38">`;
}

function heroLink(id) {
  if (!Object.hasOwn(data.heroes, id)) return hero(id) || "—";
  return `<a class="hero-name entity-link" href="#draft/${esc(encodeURIComponent(id))}">${heroPhoto(id)}<span>${hero(id)}</span></a>`;
}

const teamHref = team => `#teams/${encodeURIComponent(team)}`;
const playerHref = (team, name) => `#players/${encodeURIComponent(team)}/${encodeURIComponent(name)}`;
const teamLink = team => `<a class="entity-link" href="${esc(teamHref(team))}">${teamTitle(team)}</a>`;
const kdaLine = row => `${row.kills}/${row.deaths}/${row.assists}`;

function playerPhoto(team, name) {
  const club = team.toLowerCase();
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const photo = portraits[club]?.includes(key) ? `assets/${club}/${key}.png` : "assets/blank.png";
  return `<img src="${photo}" alt="" data-portrait loading="lazy" width="42" height="42">`;
}

function playerName(team, name) {
  return `<a class="player-name entity-link" href="${esc(playerHref(team, name))}">${playerPhoto(team, name)}<span>${esc(name)}</span></a>`;
}

function teamLogo(team) {
  return `<img class="team-logo" src="assets/${esc(team.toLowerCase())}/logo.png" alt="" width="28" height="28">`;
}

function table(labels, rows, sort = {}) {
  return `<div class="scroll" tabindex="0" role="region" aria-label="${esc(labels[0])} table"><table>
    <thead><tr>${labels.map(label => {
      const key = sort[label];
      const current = key && key === filters.draftSort;
      return key ? `<th scope="col"${current ? ' aria-sort="descending"' : ""}><button class="column-sort" data-draft-sort="${key}">${esc(label)} <span aria-hidden="true">${current ? "↓" : "↕"}</span></button></th>`
        : `<th scope="col">${esc(label)}</th>`;
    }).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

function panel(title, body, { sub = "", link = "", note = "" } = {}) {
  return `<section class="panel"><div class="panel-head"><div><h2>${esc(title)}</h2>${sub ? `<p class="detail">${esc(sub)}</p>` : ""}</div>${link}</div>
    ${body}${note ? `<p class="footnote">${esc(note)}</p>` : ""}</section>`;
}

function heading(title, detail, action = "") {
  return `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(detail)}</p></div>${action}</div>`;
}

function select(label, id, options, value) {
  return `<label class="control">${esc(label)}<select id="${id}">${options.map(([key, name]) =>
    `<option value="${esc(key)}"${key === value ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;
}

function pager(page, pages, dataAttribute) {
  return pages > 1 ? `<div class="pager"><button class="button" ${dataAttribute}="${page - 1}" ${page === 1 ? "disabled" : ""}>Previous</button>
    <span>Page ${page} of ${pages}</span><button class="button" ${dataAttribute}="${page + 1}" ${page === pages ? "disabled" : ""}>Next</button></div>` : "";
}

function teamsFor(games) {
  return [["", "All teams"], ...teamStats(games).map(row => [row.team, teamTitle(row.team)])];
}

function draftTable(rows, limit, sortable = false) {
  return rows.length ? table(["Hero", "Picks", "Bans", "Presence", "Pick win %", "Roles"], rows.slice(0, limit).map(row =>
    [heroLink(row.hero), row.picks, row.bans, `<span class="rate">${rate(row.presence)}</span>`,
      rate(row.winRate), esc(row.roles.join(" / ") || "—")]), sortable ? { Picks: "picks", Bans: "bans", Presence: "presence", "Pick win %": "winRate", Roles: "roles" } : {}) : empty("No heroes match this filter.");
}

function gameStrip(match) {
  return `<div class="game-strip" aria-label="Games">
    <button class="game" data-game="0" aria-pressed="${activeGame === 0}"><span>Scope</span><strong>All games</strong></button>
    ${match.games.map(game => `<button class="game" data-game="${game.number}" aria-pressed="${activeGame === game.number}"><span>G${game.number} · ${clock(game.duration)}</span><strong>${teamTitle(game.winner)} win</strong></button>`).join("")}
  </div>`;
}

function teamTable(games) {
  return table(["Team", "W–L", "Avg time", "Kills", "Turtles", "Lords", "Towers", "Hero pool"],
    teamStats(games).map(row => [teamLink(row.team), `${row.wins}–${row.games - row.wins}`, clock(row.duration),
      format(row.kills), row.turtles, row.lords, row.towers, row.pool]));
}

function scoutingNotes(games) {
  const picks = draftStats(games);
  const priority = picks.filter(row => row.presence === picks[0]?.presence);
  const flex = picks.find(row => row.roles.length > 1);
  const lords = advantage(games, "lords");
  return panel("Scouting notes", `<ul class="list">
    <li><strong>Draft priority</strong> · ${priority.slice(0, 5).map(row => hero(row.hero)).join(", ")}${priority.length > 5 ?
      ` and ${priority.length - 5} more` : ""} appeared in ${priority[0].picks + priority[0].bans}/${games.length} drafts.</li>
    ${flex ? `<li><strong>Flex pick</strong> · ${hero(flex.hero)} appeared in ${esc(flex.roles.join(" and "))} across ${flex.picks} picks.</li>` : ""}
    <li><strong>Lord control</strong> · The Lord leader won ${lords.wins}/${lords.n} games with unequal Lord counts.</li>
  </ul>`);
}

function seriesTable(matches) {
  return `<div class="games-table">${table(["Series", "Date", "Start (PHT)", "Stage", "Score", "Games"], matches.map(match => [
    `<a class="more" href="?series=${encodeURIComponent(match.id)}#overview" data-match="${esc(match.id)}">${esc(shortTitle(match))}</a>`,
    date(match.date), esc(match.time), esc(match.stage), match.score.join("–"), match.games.length,
  ]))}</div>`;
}

function series() {
  const teamList = [["", "All teams"], ...Object.entries(data.teams).map(([code, name]) => [code, name])];
  return heading("Series explorer", `${data.matches.length} series across the regular season and playoffs`) +
    `<div class="tools">${select("Stage", "seriesPhase", [["", "All stages"], ["regular", "Regular season"], ["playoffs", "Playoffs"]], filters.seriesPhase)}
    ${select("Team", "seriesTeam", teamList, filters.seriesTeam)}
    <label class="control">Search<input id="seriesFilter" type="search" value="${esc(filters.seriesFilter)}" placeholder="Team, stage or date"></label>
    </div><div id="series-results"></div>`;
}

function renderSeriesTable() {
  const term = filters.seriesFilter.trim().toLowerCase();
  const matches = matchesIn(data, filters.seriesPhase).filter(match =>
    (!filters.seriesTeam || match.teams.includes(filters.seriesTeam)) &&
    [match.id, shortTitle(match), match.stage, date(match.date), ...match.teams.map(team => data.teams[team])]
      .some(value => value.toLowerCase().includes(term))).reverse();
  const limit = 16;
  const pages = Math.max(1, Math.ceil(matches.length / limit));
  const current = Math.min(pages, filters.seriesPage);
  const start = (current - 1) * limit;
  const results = document.querySelector("#series-results");
  results.innerHTML = panel("Results", matches.length ?
    seriesTable(matches.slice(start, start + limit)) + pager(current, pages, "data-page") :
    empty("No series match these filters."), { sub: `${matches.length} series` });
}

function seasonPlate(matches, games, headingText) {
  const final = matches.find(match => match.stage === "Grand final");
  const [a, b] = final ? final.teams : ["", ""];
  const champ = final ? final.score[0] > final.score[1] ? a : b : "";
  const period = `${date(matches[0].date)} – ${date(matches.at(-1).date)}`;
  return `<div class="hero">
    <div class="scoreplate"><div class="hero-meta"><strong>${esc(headingText)}</strong><span>${esc(period)}</span></div>
      <div class="season-title">${champ ? esc(data.teams[champ]) : "Regular season"}</div>
      <div class="hero-meta">${final ? `<span>Champion · ${esc(shortTitle(final))} ${final.score.join("–")}</span>
        <a class="hero-link" href="?series=${encodeURIComponent(final.id)}#overview" data-match="${esc(final.id)}">Grand final</a>` : "<span>Double round robin · Best of three</span>"}</div>
    </div>
    <div class="hero-side">
      <div><small>Series</small><strong>${matches.length}</strong></div>
      <div><small>Games</small><strong>${games.length}</strong></div>
      <div><small>Teams</small><strong>${new Set(matches.flatMap(match => match.teams)).size}</strong></div>
    </div>
  </div>`;
}

function standingsTable(matches) {
  return table(["Team", "Series W–L", "Game W–L", "Game diff.", "Game win %"], standings(matches).map(row => [
    `${teamLink(row.team)} <span class="detail">${esc(data.teams[row.team])}</span>`,
    `${row.wins}–${row.series - row.wins}`, `${row.gamesWon}–${row.gamesLost}`, signed(row.diff),
    rate(ratio(row.gamesWon, row.gamesWon + row.gamesLost)),
  ]));
}

function scoreplate(match, games) {
  const [a, b] = match.teams;
  const avg = sum(games, game => game.duration) / games.length;
  const first = advantage(games, "gold", true);
  return `<div class="hero">
    <div class="scoreplate">
      <div class="hero-meta"><strong>${esc(match.stage)}</strong><span>BO${match.bestOf}</span><span>Patch ${esc(match.patch)}</span></div>
      <div class="scoreline">
        <div class="score-team"><strong>${teamLogo(a)} ${teamLink(a)}</strong><span>${esc(data.teams[a])}</span></div>
        <div class="score" aria-label="${match.score[0]} to ${match.score[1]}">${match.score.map((score, i) =>
          score > match.score[1 - i] ? `<b>${score}</b>` : score).join("<i>:</i>")}</div>
        <div class="score-team"><strong>${teamLink(b)} ${teamLogo(b)}</strong><span>${esc(data.teams[b])}</span></div>
      </div>
      <div class="hero-meta"><span>${date(match.date)} · ${esc(match.time)} PHT</span></div>
    </div>
    <div class="hero-side">
      <div><small>Games played</small><strong>${games.length}</strong></div>
      <div><small>Avg duration</small><strong>${clock(avg)}</strong></div>
      <div><small>Blue side wins</small><strong>${first.wins}/${first.n}</strong></div>
    </div>
  </div>`;
}

function scorecard(game) {
  const [a, b] = game.match.teams;
  const line = (label, field) => [label, format(game.teams[a][field]), format(game.teams[b][field])];
  const side = (team, color) => `<div class="game-side ${color}">
    ${teamLogo(team)} <strong>${teamLink(team)}</strong><span>${game.winner === team ? "Win" : "Loss"}</span>
    <b>${format(game.teams[team].kills)}</b></div>`;
  const board = `<div class="match-board">${side(game.blue, "blue")}
    <div class="match-board-time"><strong>${clock(game.duration)}</strong><span>Game ${game.number} · Kills</span></div>
    ${side(game.red, "red")}</div>`;
  return panel(`Game ${game.number} scoreboard`, board + table(["Metric", teamTitle(a), teamTitle(b)], [
    ["Side", tag(game.blue === a ? "blue" : "red", game.blue === a ? "Blue" : "Red"), tag(game.blue === b ? "blue" : "red", game.blue === b ? "Blue" : "Red")],
    ...[["Kills", "kills"], ["Deaths", "deaths"], ["Assists", "assists"], ["Final gold", "gold"], ["Gold/min", "gpm"],
      ["Hero damage", "damage"], ["Damage/min", "dpm"], ["Red buffs", "redBuffs"], ["Blue buffs", "blueBuffs"],
      ["Turtles", "turtles"], ["Lords", "lords"], ["Towers", "towers"]].map(x => line(...x)),
  ]), { sub: `${teamTitle(game.winner)} win · ${clock(game.duration)}`, link: '<a class="more" href="#players">Player stats</a>' });
}

function gameDraft(game) {
  const [a, b] = game.match.teams;
  const picks = code => Object.fromEntries(game.players[code].map(p => [p.role, p.hero]));
  const left = picks(a);
  const right = picks(b);
  return panel(`Game ${game.number} draft`, table(["Role", teamTitle(a), teamTitle(b)],
    roles.map(role => [role, heroLink(left[role]), heroLink(right[role])])) +
    table(["Ban slot", teamTitle(a), teamTitle(b)], game.bans[a].map((ban, i) =>
      [i + 1, heroLink(ban), heroLink(game.bans[b][i])])),
    { link: game.vod ? `<span class="more">${sourceLink(game.vod, "Replay")}</span>` : "" });
}

function gamePlayers(game) {
  const entries = Object.entries(game.players).flatMap(([team, players]) =>
    players.map(player => [team, player]));
  return panel("Player scoreboard and loadouts", table(["Player", "Team", "Hero", "Role", "K/D/A", "KDA", "Gold",
    "Hero damage", "Damage taken", "Tower damage", "Item IDs", "Emblem ID", "Talent IDs"], entries.map(([team, player]) => [
    playerName(team, player.player), teamLink(team), heroLink(player.hero), esc(player.role), `${player.kills}/${player.deaths}/${player.assists}`,
    player.publishedKda ?? "—", format(player.gold), format(player.damage), format(player.damageTaken),
    format(player.towerDamage), esc(player.items.join(" / ") || "—"), esc(player.emblem || "—"), esc(player.talents.join(" / ") || "—"),
  ])), { note: "Loadout IDs match the published MPL asset identifiers." });
}

function itemPanel(game) {
  if (!game.itemTimeline) return panel("Item timeline", empty("This game has no captured item timeline."));
  const entries = Object.entries(game.players).flatMap(([team, players]) => players.map(player =>
    [`${team}|${player.player}`, player.player + " · " + teamTitle(team)]));
  const pick = entries.some(([id]) => id === filters.timelinePlayer) ? filters.timelinePlayer : entries[0][0];
  return panel("Item timeline", `<div class="downloads">${select("Player", "timelinePlayer", entries, pick)}</div><div id="item-results" aria-live="polite"><p class="empty">Loading items…</p></div>`,
    { note: "Clock times are approximate. The official timeline publishes marker positions and item IDs." });
}

async function renderItemTimeline(game) {
  const slot = document.getElementById("item-results");
  if (!slot) return;
  const id = game.match.id;
  try {
    if (!timelines.has(id)) {
      const request = fetch(`data/items/${encodeURIComponent(id)}.json`).then(response => {
        if (!response.ok) throw new Error("Item data unavailable");
        return response.json();
      });
      timelines.set(id, request);
    }
    const items = (await timelines.get(id))[game.number] ?? [];
    if (!slot.isConnected) return;
    const pick = document.getElementById("timelinePlayer").value;
    const selectedItems = items.filter(row => row[0] + "|" + row[1] === pick).sort((a, b) => a[4] - b[4]);
    slot.innerHTML = selectedItems.length ? table(["Approx. clock", "Item ID", "Tier"], selectedItems.map(([, , item, tier, pct]) =>
      [clock(game.duration * pct / 100), esc(item), tier ?? "—"])) : empty("No items for this player.");
  } catch {
    timelines.delete(id);
    slot.innerHTML = empty("Item data could not load. Reopen this game to try again.");
  }
}

function chartPanel(match, field = "gold") {
  const [a, b] = match.teams;
  const values = match.games.map(game => game.teams[a][field] - game.teams[b][field]);
  return panel("Final gold difference", `<canvas class="chart" role="img" aria-label="${esc(values.map((value, i) =>
    `Game ${i + 1} ${teamTitle(a)} minus ${teamTitle(b)} ${signed(value)} gold`).join(". "))}"></canvas>`,
  { sub: `${teamTitle(a)} minus ${teamTitle(b)} at the end of each game`, link: '<a class="more" href="#macro">Macro</a>' });
}

function drawChart(canvas, match) {
  const [a, b] = match.teams;
  const values = match.games.map(game => game.teams[a].gold - game.teams[b].gold);
  observer = new ResizeObserver(() => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const density = devicePixelRatio || 1;
    canvas.width = w * density;
    canvas.height = h * density;
    const ctx = canvas.getContext("2d");
    ctx.scale(density, density);
    const margin = w < 420 ? 36 : 46;
    const bottom = h - 27;
    const baseline = (bottom + 11) / 2;
    const limit = Math.max(5000, Math.ceil(Math.max(...values.map(Math.abs)) / 5000) * 5000);
    const dy = (baseline - 13) / limit;
    const space = (w - margin - 14) / values.length;
    const width = Math.min(48, space * .54);
    ctx.font = '11px ui-monospace, Consolas, monospace';
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (const tick of [-limit, -limit / 2, 0, limit / 2, limit]) {
      const y = baseline - tick * dy;
      ctx.strokeStyle = tick === 0 ? "#87958d" : "#e7ece6";
      ctx.beginPath();
      ctx.moveTo(margin, y);
      ctx.lineTo(w - 12, y);
      ctx.stroke();
      ctx.fillStyle = "#53625b";
      ctx.fillText(tick === 0 ? "0" : (tick > 0 ? "+" : "−") + Math.abs(tick / 1000) + "k", margin - 5, y);
    }
    ctx.textAlign = "center";
    values.forEach((value, index) => {
      const x = margin + space * (index + .5);
      const y = baseline - value * dy;
      ctx.fillStyle = value >= 0 ? "#64825e" : "#bb674d";
      ctx.fillRect(x - width / 2, Math.min(y, baseline), width, Math.max(1, Math.abs(y - baseline)));
      ctx.fillStyle = "#253631";
      ctx.fillText(w < 520 && values.length > 5 ? (value / 1000).toFixed(1) + "k" : signed(value), x, Math.max(8, Math.min(bottom + 2, y + (value < 0 ? 10 : -9))));
      ctx.fillStyle = "#53625b";
      ctx.fillText("G" + (index + 1), x, h - 9);
    });
  });
  observer.observe(canvas);
}

function overview(games, match) {
  if (!match) {
    const matches = matchesIn(data, matchId);
    const regular = matches.filter(row => row.phase === "Regular Season");
    const playoffs = matches.filter(row => row.phase === "Playoffs");
    const highlights = playoffs.length ? playoffs.slice().reverse() : matches.slice(-8).reverse();
    const sections = {
      standings: () => panel(regular.length ? "Regular season standings" : "Playoff team results",
        standingsTable(regular.length ? regular : playoffs)),
      scouting: () => scoutingNotes(games),
      results: () => panel(playoffs.length ? "Playoff bracket results" : "Latest series", seriesTable(highlights),
        { link: '<a class="more" href="#series">All series</a>' }),
      teams: () => panel("Team performance", teamTable(games)),
    };
    const body = layout.sections.filter(section => section.visible).map(({ id }) =>
      `<div data-section="${id}">${sections[id]()}</div>`).join("");
    return heading(scopeName(), data.season, '<a class="button" href="#series">Explore series</a>') +
      seasonPlate(matches, games, scopeName()) +
      `<div class="overview-grid">${body}</div>`;
  }
  const game = games.find(item => item.number === activeGame);
  const source = `<a class="button" href="${esc(match.source)}" rel="noreferrer">Official scoreboard</a>`;
  return heading(shortTitle(match), `Series overview · ${games.length} games`, source) +
    scoreplate(match, games) + gameStrip(match) + (game ?
      `<div class="grid">${scorecard(game)}${gameDraft(game)}</div>
      <div class="spaced">${gamePlayers(game)}</div><div class="spaced">${itemPanel(game)}</div>` :
      `<div class="grid">${chartPanel(match)}${panel("Most contested heroes", draftTable(draftStats(games), 5),
        { sub: `Draft presence across ${games.length} games`, link: '<a class="more" href="#draft">Draft</a>' })}</div>
      <div class="grid spaced">${panel("Team comparison", teamTable(games))}${scoutingNotes(games)}</div>`);
}

function draft(games) {
  const teams = teamsFor(games);
  const team = teams.some(([code]) => code === filters.team) ? filters.team : "";
  const n = games.filter(game => !team || team in game.teams).length;
  return heading("Draft", `${n} games in scope`) +
    `<div class="tools">${select("Team", "team", teams, team)}
      <label class="control">Hero search<input id="hero" type="search" placeholder="Search heroes" value="${esc(filters.hero)}"></label>
      ${select("Sort heroes", "draftSort", [["presence", "Presence"], ["picks", "Picks"], ["bans", "Bans"], ["winRate", "Pick win rate"], ["roles", "Flex roles"]], filters.draftSort)}
    </div><div id="hero-results"></div>
    <div class="tools spaced">${select("Relationship", "pair", [["synergy", "Same-team pairs"], ["counter", "Opposing picks"]], filters.pair)}
    ${select("Minimum games", "min", [["1", "1"], ["2", "2"], ["3", "3"], ["5", "5"], ["10", "10"]], filters.min)}</div>
    <div id="pair-results"></div>`;
}

function renderDraftTables(games) {
  const team = document.querySelector("#team").value;
  const query = filters.hero.trim().toLowerCase();
  const key = filters.draftSort;
  const rows = draftStats(games, team).filter(row => (data.heroes[row.hero] ?? row.hero).toLowerCase().includes(query));
  const value = row => key === "roles" ? row.roles.length : (row[key] ?? -1);
  rows.sort((a, b) => value(b) - value(a));
  document.querySelector("#hero-results").innerHTML = panel("Hero presence", draftTable(rows, undefined, true), {
    note: "Presence is games picked or banned divided by games in scope. Pick win rate uses picks only. Multiple roles indicate observed flex picks.",
  });
  const pairs = pairStats(games, team, filters.pair).filter(row => row.games >= Number(filters.min) &&
    [row.hero, row.other].some(id => (data.heroes[id] ?? id).toLowerCase().includes(query)));
  const perPage = 25;
  const pages = Math.max(1, Math.ceil(pairs.length / perPage));
  const page = Math.min(filters.pairPage, pages);
  const start = (page - 1) * perPage;
  document.querySelector("#pair-results").innerHTML = panel(filters.pair === "synergy" ? "Same-team pair results" : "Opposing-pick results",
    pairs.length ? table(["Hero", filters.pair === "synergy" ? "Teammate" : "Opponent", "Games", "Wins", "Win %"],
      pairs.slice(start, start + perPage).map(row => [heroLink(row.hero), heroLink(row.other), row.games, row.wins, rate(row.rate)])) +
      pager(page, pages, "data-pair-page") :
      empty("No pairs meet the current search and minimum sample."), {
    sub: `${pairs.length} pairings`,
    note: "Opposing-pick wins are counted for the first hero’s team. Pair results describe observed games.",
  });
}

function measures(rows) {
  return `<div class="metric-list">${rows.map(([label, entry]) =>
    `<div class="metric"><span>${esc(label)}</span><strong>${entry.wins}/${entry.n}</strong><span>${rate(ratio(entry.wins, entry.n))}${entry.ties ? ` · ${entry.ties} tied` : ""}</span>
      ${entry.n ? `<meter min="0" max="${entry.n}" value="${entry.wins}" aria-label="${esc(label)}"></meter>` : ""}</div>`).join("")}</div>`;
}

function macro(games, match) {
  const blue = advantage(games, "gold", true);
  const leader = [["Turtle leader", "turtles"], ["Lord leader", "lords"], ["Tower leader", "towers"], ["Final gold leader", "gold"]];
  const checkpoints = [5, 8, 12].map(minute => {
    const rows = games.filter(game => Number.isFinite(game.goldDiff[minute]));
    const ahead = rows.filter(game => game.goldDiff[minute] !== 0);
    const wins = sum(ahead, game => Number(game.winner === (game.goldDiff[minute] > 0 ? game.blue : game.red)));
    const mean = ratio(sum(rows, game => Math.abs(game.goldDiff[minute])), rows.length);
    return [`${minute}:00`, `${rows.length}/${games.length}`, format(mean), ahead.length ? `${wins}/${ahead.length}` : "—"];
  });
  return heading("Macro", `${games.length} games · ${scopeName(match)}`) +
    `<div class="grid equal">
      ${panel("Side win rates", measures([["Blue side", blue], ["Red side", { wins: blue.n - blue.wins, n: blue.n }]]),
        { sub: "Game wins by draft side" })}
      ${panel("Objective and gold leaders", measures(leader.map(([label, field]) => [label, advantage(games, field)])),
        { sub: "Wins for the team leading at game end", note: "Ties are excluded from each rate." })}
      ${panel("Gold checkpoints", table(["Clock", "Coverage", "Avg lead", "Leader wins"], checkpoints),
        { note: "The published scoreboards provide final gold only." })}
      ${match ? chartPanel(match) : panel("Game duration", table(["Duration", "Games"], [
        ["Under 15 min", games.filter(g => g.duration < 900).length],
        ["15 to under 20 min", games.filter(g => g.duration >= 900 && g.duration < 1200).length],
        ["20 min or longer", games.filter(g => g.duration >= 1200).length],
      ]))}
    </div><div class="spaced">${panel("Team pace and objectives", teamTable(games))}</div>`;
}

function players(games, match) {
  const selection = match && games.find(game => game.number === activeGame);
  const list = match && selection ? [selection] : games;
  const teams = teamsFor(list);
  const team = teams.some(([code]) => code === filters.playerTeam) ? filters.playerTeam : "";
  const subset = list.map(game => ({ ...game, players: Object.fromEntries(Object.entries(game.players).map(([code, rows]) =>
    [code, rows.filter(row => (!team || code === team) && (!filters.role || row.role === filters.role))])) }));
  const stats = playerStats(subset);
  stats.sort((a, b) => (b[filters.playerSort] ?? -1) - (a[filters.playerSort] ?? -1));
  const statLeaders = [
    ["Kills", "kills", format], ["Assists", "assists", format], ["Damage/min", "dpm", format], ["Gold/min", "gpm", format],
  ].map(([label, key, display]) => {
    const leader = stats.reduce((best, row) => best == null || row[key] > best[key] ? row : best, null);
    return leader ? `<a class="roster-player" href="${esc(playerHref(leader.team, leader.player))}">
      ${playerPhoto(leader.team, leader.player)}<div><strong>${esc(leader.player)}</strong>
      <span>${display(leader[key])} ${label.toLowerCase()} · ${leader.games} games</span></div></a>` : "";
  });
  const leaders = stats.length ? table(["Player", "Team", "Role", "Games", "Wins", "K/D/A", "KDA", "KP", "Damage/min", "Gold/min", "Tower damage", "Hero pool"],
    stats.map(row => [playerName(row.team, row.player), teamLink(row.team), esc(row.roles.join(" / ")), row.games, row.wins, `${row.kills}/${row.deaths}/${row.assists}`,
      row.kda.toFixed(2), rate(row.kp), format(row.dpm), format(row.gpm), format(row.towerDamage),
      `<span title="${row.pool.map(hero).join(", ")}">${row.pool.length} · ${row.pool.map(hero).join(", ")}</span>`])) :
    empty("No players match this team and role.");
  return heading("Players", `${list.length} ${list.length === 1 ? "game" : "games"} · ${scopeName(match)}`) +
    (match ? gameStrip(match) : "") +
    `<div class="tools">${select("Team", "playerTeam", teams, team)}
      ${select("Role", "role", [["", "All roles"], ...roles.map(role => [role, role])], filters.role)}
      ${select("Sort players", "playerSort", [["games", "Games"], ["kp", "Kill participation"], ["dpm", "Damage/min"], ["gpm", "Gold/min"], ["kda", "KDA"], ["towerDamage", "Tower damage"]], filters.playerSort)}
    </div><div class="stack">${stats.length ? panel("Stat leaders", `<div class="roster-grid">${statLeaders.join("")}</div>`) : ""}
    ${panel("Player profiles", leaders, { note: "KP uses total kills plus assists divided by team kills in the player’s games. Per-minute rates use total minutes played. Individual objective secures are unavailable." })}</div>`;
}

function profileMetrics(entries) {
  return `<dl class="profile-metrics">${entries.map(([label, value]) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
}

function profileHeader({ back, image, title, subtitle, metrics }) {
  return `<div class="profile-return">${back}</div>
    <header class="profile-header"><div class="profile-identity">${image}
      <div><h1>${esc(title)}</h1><p>${subtitle}</p></div></div>
      ${profileMetrics(metrics)}
    </header>`;
}

function heroProfile(games, match) {
  const [, id] = location.hash.slice(1).split("/");
  const back = '<a href="#draft">← Draft rankings</a>';
  if (!Object.hasOwn(data.heroes, id)) return heading("Hero unavailable", scopeName(match), back);
  const stats = draftStats(games).find(row => row.hero === id);
  const { picks = 0, bans = 0, wins = 0, roles: playedRoles = [] } = stats ?? {};
  const minimum = Number(filters.counterMin);
  const counters = pairStats(games, "", "counter").filter(row => row.other === id && row.games >= minimum)
    .sort((a, b) => b.rate - a.rate || b.games - a.games || data.heroes[a.hero].localeCompare(data.heroes[b.hero]));

  return profileHeader({ back, image: heroPhoto(id), title: data.heroes[id],
    subtitle: `${esc(scopeName(match))} · ${games.length} games${playedRoles.length ? " · " + esc(playedRoles.join(" / ")) : ""}`,
    metrics: [["Pick rate", `${rate(ratio(picks, games.length))} · ${picks}/${games.length}`],
      ["Ban rate", `${rate(ratio(bans, games.length))} · ${bans}/${games.length}`],
      ["Win rate when picked", `${rate(ratio(wins, picks))} · ${wins}/${picks}`],
      ["Draft presence", rate(ratio(picks + bans, games.length))]] }) +
    `<div class="stack profile-stack">
      <div class="hero-controls">${select("Minimum matchup games", "counterMin",
        ["1", "2", "3", "5", "10"].map(value => [value, value]), filters.counterMin)}</div>
      ${panel("Observed counters", counters.length ? table(["Opponent hero", "Games faced", "Opponent wins", "Opponent win rate"],
        counters.map(row => [heroLink(row.hero), row.games, row.wins, rate(row.rate)])) :
        empty("No opposing picks meet the minimum for this scope."), {
          note: "Ranked by opponent win rate, with larger samples first on ties. These are observed results when both heroes were picked on opposing teams. Small samples can produce extreme rates.",
        })}
    </div>`;
}

function teams() {
  return heading("Teams", "MPL Philippines · Season 18") +
    `<div class="team-directory">${standings(data.matches).map(row =>
      `<a class="directory-team" href="${esc(teamHref(row.team))}">
        ${teamLogo(row.team)}<div><strong>${esc(data.teams[row.team])}</strong>
        <span>${row.wins}–${row.series - row.wins} series · ${row.gamesWon}–${row.gamesLost} games</span></div>
        <span aria-hidden="true">→</span></a>`).join("")}</div>`;
}

function teamProfile() {
  const [, team] = location.hash.slice(1).split("/");
  const back = '<a href="#teams">← All teams</a>';
  const matches = data.matches.filter(match => match.teams.includes(team));
  if (!matches.length) return heading("Team unavailable", "Season 18 team directory", back);
  const games = gamesIn(data).filter(game => team in game.teams);
  const stats = teamStats(games).find(row => row.team === team);
  const record = standings(matches).find(row => row.team === team);
  const roster = playerStats(games).filter(row => row.team === team);
  return profileHeader({ back, image: teamLogo(team), title: data.teams[team],
    subtitle: "MPL Philippines · Season 18",
    metrics: [["Series W–L", `${record.wins}–${record.series - record.wins}`],
      ["Game W–L", `${stats.wins}–${stats.games - stats.wins}`], ["Game win rate", rate(ratio(stats.wins, stats.games))],
      ["Avg duration", clock(stats.duration)], ["Hero pool", stats.pool]] }) +
    `<div class="stack profile-stack">${panel("Season roster", `<div class="roster-grid">${roster.map(row =>
      `<a class="roster-player" href="${esc(playerHref(team, row.player))}">
        ${playerPhoto(team, row.player)}<div><strong>${esc(row.player)}</strong>
        <span>${esc(row.roles.join(" / "))}</span><span>${row.games} games · ${row.kda.toFixed(2)} KDA</span></div></a>`).join("")}</div>`)}
    ${panel("Series results", seriesTable(matches.slice().reverse()))}</div>`;
}

function playerProfile() {
  const [, team] = location.hash.slice(1).split("/");
  const back = '<a href="#players">← All players</a>';
  const games = gamesIn(data);
  const stats = playerStats(games).find(row => playerHref(row.team, row.player) === location.hash);
  if (!stats) return heading("Player unavailable", "Season 18 player directory", back);
  const entries = games.flatMap(game => (game.players[team] ?? []).filter(row => row.player === stats.player)
    .map(row => ({ game, row })));
  const pool = stats.pool.map(id => {
    const picks = entries.filter(({ row }) => row.hero === id);
    return { id, count: picks.length, wins: picks.filter(({ game }) => game.winner === team).length };
  }).sort((a, b) => b.count - a.count || b.wins - a.wins);
  return profileHeader({ back, image: playerPhoto(team, stats.player), title: stats.player,
    subtitle: `<a class="entity-link" href="${esc(teamHref(team))}">${esc(data.teams[team])}</a> · ${esc(stats.roles.join(" / "))}`,
    metrics: [["Games", stats.games], ["Win rate", rate(ratio(stats.wins, stats.games))],
      ["KDA", stats.kda.toFixed(2)], ["Kill participation", rate(stats.kp)],
      ["Damage/min", format(stats.dpm)], ["Gold/min", format(stats.gpm)]] }) +
    `<div class="profile-columns">
    ${panel("Hero pool", table(["Hero", "Games", "Wins", "Win rate"], pool.map(row =>
      [heroLink(row.id), row.count, row.wins, rate(ratio(row.wins, row.count))])), { sub: `${pool.length} unique heroes` })}
    ${panel("Game log", table(["Date", "Opponent", "Game", "Result", "Hero", "K/D/A", "Gold", "Damage"], entries.slice().reverse().map(({ game, row }) => {
      const opponent = game.match.teams.find(code => code !== team);
      const href = `?series=${encodeURIComponent(game.match.id)}&game=${game.number}#overview`;
      return [date(game.match.date), teamLink(opponent), `<a class="entity-link" href="${esc(href)}">Game ${game.number}</a>`,
        tag(game.winner === team ? "blue" : "red", game.winner === team ? "Win" : "Loss"),
        heroLink(row.hero), kdaLine(row), format(row.gold), format(row.damage)];
    })), { sub: "Season 18", note: "Kill participation uses total kills plus assists divided by team kills in these games. Per-minute rates use total minutes played." })}
    </div>`;
}

function dataPage(games) {
  const diffs = sourceDifferences(games);
  const downloads = [["mlbb-season18.xlsx", "Excel workbook"], ["mlbb-season18.sqlite", "SQLite"], ["season18.json", "JSON"],
    ["series.csv", "Series CSV"], ["games.csv", "Games CSV"], ["draft.csv", "Draft CSV"], ["players.csv", "Players CSV"],
    ["team-games.csv", "Team totals CSV"], ["item-events.csv", "Item timeline CSV"], ["draft-corrections.csv", "Draft corrections CSV"]];
  const seriesInScope = matchesIn(data, matchId);
  const corrections = data.corrections.filter(row => seriesInScope.some(match => match.id === row.series));
  return heading("Data", "Sources, exports and reconciliation") +
    `<div class="stack">
    ${panel("Season exports", `<div class="downloads">${downloads.map(([file, label]) => `<a class="button" download href="data/${file}">${label}</a>`).join("")}</div>`, { sub: "All 64 series · 172 games" })}
    ${panel("Coverage", table(["Dataset", "Games covered"], [
      ["Official scoreboards", games.length + "/" + games.length], ["Picks, bans, sides and roles", games.length + "/" + games.length],
      ["Game duration", games.length + "/" + games.length],
      ["Item timelines", games.filter(g => g.itemTimeline).length + "/" + games.length],
      ["Verified replay links", games.filter(g => g.vod).length + "/" + games.length],
      ["Gold at 5 / 8 / 12 minutes", games.filter(g => [5, 8, 12].every(m => Number.isFinite(g.goldDiff[m]))).length + "/" + games.length],
      ["Timestamped objective events", games.filter(g => g.objectives.length > 0).length + "/" + games.length],
    ]), { sub: scopeName(selected()) })}
    ${panel("Sources", `<ul class="list">
      <li>${sourceLink(data.sources.schedule, "MPL Philippines schedule")} · Series dates, start times and results</li>
      <li>${sourceLink(data.sources.draft, "MLBB Lab")} · Liquipedia draft, side, duration, winner, patch and replay records</li>
      <li>${sourceLink(data.sources.regular, "Liquipedia regular season")} · ${sourceLink(data.sources.playoffs, "Liquipedia playoffs")} · ${sourceLink(data.sources.license, "CC BY-SA 3.0")}</li>
    </ul><details class="source-list"><summary>Official scoreboards in this scope (${seriesInScope.length})</summary>
      <ul class="list">${seriesInScope.map(match => `<li>${sourceLink(match.source, shortTitle(match))} · ${date(match.date)}</li>`).join("")}</ul>
    </details>`, { note: data.patchNote })}
    ${corrections.length ? panel("Draft corrections", table(["Series", "Game", "Team", "Slot", "Reported", "Corrected", "Source"],
      corrections.map(row => [esc(shortTitle(data.matches.find(match => match.id === row.series))), row.game, teamTitle(row.team),
        row.slot, hero(row.reported), hero(row.corrected), sourceLink(row.source, "Match report")])),
      { note: "The community match report resolves a duplicate Esmeralda ban." }) : ""}
    ${panel("Scoreboard reconciliation", diffs.length ? table(["Series", "Game", "Team", "Metric", "Team total", "Player sum", "Difference"],
      diffs.map(row => [esc(shortTitle(data.matches.find(match => match.id === row.match))), row.game, teamTitle(row.team), esc(row.field),
        format(row.official), format(row.playerSum), signed(row.official - row.playerSum)])) : empty("Team totals and player sums agree for all checked fields."),
      { sub: "Kills, deaths, assists, gold and hero damage", note: "Team views use published team totals. Player views use published player rows." })}
    </div>`;
}

function render() {
  observer?.disconnect();
  const active = route();
  scope.closest(".scope").hidden = ["series", "teams", "teamProfile", "playerProfile"].includes(active);
  const navSection = { playerProfile: "players", teamProfile: "teams", heroProfile: "draft" }[active] ?? active;
  for (const link of nav) {
    if (link.dataset.view === navSection) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const games = allGames();
  const match = selected();
  const routes = { overview, series, draft, macro, players, teams, teamProfile, playerProfile, heroProfile, data: dataPage };
  view.innerHTML = routes[active](games, match);
  const canvas = view.querySelector("canvas");
  if (canvas && match) drawChart(canvas, match);
  if (active === "draft") renderDraftTables(games);
  if (active === "series") renderSeriesTable();
  if (active === "overview" && activeGame) {
    const game = games.find(row => row.number === activeGame);
    if (game) renderItemTimeline(game);
  }
}

function setLocation() {
  const url = new URL(location.href);
  if (matchId) url.searchParams.set("series", matchId);
  else url.searchParams.delete("series");
  if (activeGame) url.searchParams.set("game", activeGame);
  else url.searchParams.delete("game");
  history.replaceState(null, "", url);
}

try {
  const response = await fetch("data/season18.json");
  if (!response.ok) throw new Error("Dataset request failed");
  data = await response.json();
  const groups = ["Playoffs", "Regular Season"].map(phase => {
    const group = document.createElement("optgroup");
    group.label = phase;
    group.append(...data.matches.filter(match => match.phase === phase).slice().reverse()
      .map(match => new Option(shortTitle(match) + " · " + date(match.date).split(" ").slice(0, 2).join(" "), match.id)));
    return group;
  });
  scope.replaceChildren(new Option("Full season (" + gamesIn(data).length + " games)", ""),
    new Option("Regular season", "regular"), new Option("Playoffs", "playoffs"), ...groups);
  const query = new URLSearchParams(location.search);
  const requested = query.get("series");
  matchId = [...scope.options].some(option => option.value === requested) ? requested : "";
  const game = Number(query.get("game"));
  activeGame = selected()?.games.some(row => row.number === game) ? game : 0;
  scope.value = matchId;
  scope.disabled = false;
  scope.addEventListener("change", () => {
    matchId = scope.value;
    activeGame = 0;
    filters.pairPage = 1;
    setLocation();
    render();
  });
  view.addEventListener("click", event => {
    const matchLink = event.target.closest("a[data-match]");
    if (matchLink && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      matchId = scope.value = matchLink.dataset.match;
      activeGame = 0;
      setLocation();
      if (route() !== "overview") location.hash = "overview";
      else {
        render();
        view.querySelector("h1").setAttribute("tabindex", "-1");
        view.querySelector("h1").focus();
      }
      return;
    }
    const button = event.target.closest("button");
    if (button?.dataset.game !== undefined) {
      activeGame = Number(button.dataset.game);
      setLocation();
      render();
      view.querySelector(`[data-game="${activeGame}"]`)?.focus();
    } else if (button?.dataset.draftSort) {
      filters.draftSort = button.dataset.draftSort;
      view.querySelector("#draftSort").value = filters.draftSort;
      renderDraftTables(allGames());
      view.querySelector(`[data-draft-sort="${filters.draftSort}"]`)?.focus();
    } else if (button?.dataset.page) {
      filters.seriesPage = Number(button.dataset.page);
      renderSeriesTable();
      const heading = document.querySelector("#series-results h2");
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    } else if (button?.dataset.pairPage) {
      filters.pairPage = Number(button.dataset.pairPage);
      renderDraftTables(allGames());
      const heading = document.querySelector("#pair-results h2");
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
  });
  view.addEventListener("change", event => {
    const { id, value } = event.target;
    if (event.target instanceof HTMLSelectElement && Object.hasOwn(filters, id)) {
      filters[id] = value;
      if (route() === "draft") {
        filters.pairPage = 1;
        if (id === "team") {
          view.querySelector(".page-head p").textContent = allGames().filter(game => !value || value in game.teams).length + " games in scope";
        }
        renderDraftTables(allGames());
      } else if (route() === "series") {
        filters.seriesPage = 1;
        renderSeriesTable();
      } else if (id === "timelinePlayer") {
        renderItemTimeline(allGames().find(row => row.number === activeGame));
      } else {
        render();
        document.getElementById(id)?.focus();
      }
    }
  });
  view.addEventListener("input", event => {
    if (event.target.id === "hero") {
      filters.hero = event.target.value;
      filters.pairPage = 1;
      renderDraftTables(allGames());
    }
    if (event.target.id === "seriesFilter") {
      filters.seriesFilter = event.target.value;
      filters.seriesPage = 1;
      renderSeriesTable();
    }
  });
  window.addEventListener("hashchange", () => {
    if (location.hash === "#content") return;
    render();
    const title = view.querySelector("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  render();
} catch (error) {
  console.error(error);
  view.textContent = "Match data could not load. Reload the page to try again.";
}
