export const sum = (items, value) => items.reduce((total, item) => total + value(item), 0);
export const ratio = (value, total) => total ? value / total : null;
export const roles = ["EXP", "Jungle", "Mid", "Gold", "Roam"];

export function matchesIn(data, scope = "") {
  if (scope === "regular") return data.matches.filter(match => match.phase === "Regular Season");
  if (scope === "playoffs") return data.matches.filter(match => match.phase === "Playoffs");
  return data.matches.filter(match => !scope || match.id === scope);
}

export function gamesIn(data, scope) {
  return matchesIn(data, scope)
    .flatMap(match => match.games.map(game => ({ ...game, match })));
}

export function standings(matches) {
  const teams = new Map();
  for (const match of matches) {
    match.teams.forEach((team, index) => {
      if (!teams.has(team)) teams.set(team, { team, wins: 0, series: 0, gamesWon: 0, gamesLost: 0 });
      const row = teams.get(team);
      const wins = match.score[index];
      const losses = match.score[1 - index];
      row.series++;
      row.wins += Number(wins > losses);
      row.gamesWon += wins;
      row.gamesLost += losses;
    });
  }
  return [...teams.values()].map(row => ({ ...row, diff: row.gamesWon - row.gamesLost }))
    .sort((a, b) => b.wins - a.wins || b.diff - a.diff || a.team.localeCompare(b.team));
}

export function draftStats(games, team = "") {
  const stats = new Map();
  const entry = hero => {
    if (!stats.has(hero)) stats.set(hero, { hero, picks: 0, bans: 0, wins: 0, roles: new Set() });
    return stats.get(hero);
  };
  for (const game of games) {
    for (const code of Object.keys(game.teams).filter(code => !team || code === team)) {
      for (const pick of game.players[code]) {
        const row = entry(pick.hero);
        row.picks++;
        row.wins += Number(game.winner === code);
        row.roles.add(pick.role);
      }
      for (const ban of game.bans[code]) entry(ban).bans++;
    }
  }
  const n = games.filter(game => !team || team in game.teams).length;
  return [...stats.values()].map(row => ({
    ...row, roles: roles.filter(role => row.roles.has(role)), games: n,
    pickRate: ratio(row.picks, n), banRate: ratio(row.bans, n),
    presence: ratio(row.picks + row.bans, n), winRate: ratio(row.wins, row.picks),
  })).sort((a, b) => b.presence - a.presence || b.picks - a.picks || a.hero.localeCompare(b.hero));
}

export function pairStats(games, team, type) {
  const pairs = new Map();
  const isPair = type === "synergy";
  for (const game of games) {
    for (const [code, picks] of Object.entries(game.players)) {
      if (team && team !== code) continue;
      const heroes = picks.map(pick => pick.hero).sort();
      const opponent = game.players[code === game.blue ? game.red : game.blue].map(pick => pick.hero);
      heroes.forEach((hero, index) => {
        for (const other of isPair ? heroes.slice(index + 1) : opponent) {
          const key = hero + "|" + other;
          if (!pairs.has(key)) pairs.set(key, { hero, other, games: 0, wins: 0 });
          const row = pairs.get(key);
          row.games++;
          row.wins += Number(game.winner === code);
        }
      });
    }
  }
  return [...pairs.values()].map(row => ({ ...row, rate: ratio(row.wins, row.games) }))
    .sort((a, b) => b.games - a.games || b.rate - a.rate || a.hero.localeCompare(b.hero) || a.other.localeCompare(b.other));
}

export function teamStats(games) {
  const codes = [...new Set(games.flatMap(game => Object.keys(game.teams)))];
  return codes.map(team => {
    const entries = games.filter(game => team in game.teams);
    const value = field => sum(entries, game => game.teams[team][field]);
    const pool = new Set(entries.flatMap(game => game.players[team].map(pick => pick.hero)));
    return {
      team, games: entries.length, wins: sum(entries, game => Number(game.winner === team)),
      duration: sum(entries, game => game.duration) / entries.length,
      gold: value("gold"), kills: value("kills"), turtles: value("turtles"),
      lords: value("lords"), towers: value("towers"), pool: pool.size,
    };
  }).sort((a, b) => b.wins - a.wins || a.team.localeCompare(b.team));
}

export function playerStats(games) {
  const entries = new Map();
  for (const game of games) {
    for (const [team, players] of Object.entries(game.players)) {
      for (const player of players) {
        const key = team + "|" + player.player;
        if (!entries.has(key)) entries.set(key, { team, player: player.player, entries: [] });
        entries.get(key).entries.push({ ...player, duration: game.duration, teamKills: game.teams[team].kills,
          won: game.winner === team });
      }
    }
  }
  return [...entries.values()].map(({ team, player, entries }) => {
    const value = field => sum(entries, row => row[field]);
    return {
      team, player, games: entries.length, wins: sum(entries, row => Number(row.won)),
      roles: roles.filter(role => entries.some(row => row.role === role)),
      pool: [...new Set(entries.map(row => row.hero))],
      kills: value("kills"), deaths: value("deaths"), assists: value("assists"),
      kda: (value("kills") + value("assists")) / Math.max(1, value("deaths")),
      kp: ratio(value("kills") + value("assists"), value("teamKills")),
      dpm: ratio(value("damage") * 60, value("duration")),
      gpm: ratio(value("gold") * 60, value("duration")),
      towerDamage: value("towerDamage"),
    };
  }).sort((a, b) => b.games - a.games || b.dpm - a.dpm || a.player.localeCompare(b.player));
}

export function advantage(games, field, leftSide = false) {
  let ties = 0;
  let wins = 0;
  let n = 0;
  for (const game of games) {
    const diff = game.teams[game.blue][field] - game.teams[game.red][field];
    if (diff === 0) {
      ties++;
    } else {
      n++;
      wins += Number(game.winner === (diff > 0 ? game.blue : game.red));
    }
  }
  return leftSide ? { wins: sum(games, game => Number(game.winner === game.blue)), n: games.length }
    : { wins, n, ties };
}

export function sourceDifferences(games) {
  return games.flatMap(game => Object.entries(game.players).flatMap(([team, players]) =>
    ["kills", "deaths", "assists", "gold", "damage"].flatMap(field => {
      const official = game.teams[team][field];
      const playerSum = sum(players, player => player[field]);
      return official === playerSum ? [] : [{ match: game.match.id, game: game.number, team, field, official, playerSum }];
    })));
}
