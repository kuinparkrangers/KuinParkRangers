// =========================================================
// MESIN PERHITUNGAN RATING, MOTM, KLASEMEN & TEAM OF THE WEEK
// =========================================================

import { DEFAULT_RATING_WEIGHTS } from './config.js';
import { store, getPlayerById, getTeamById, getWeekRatingWeights, getPlayerPhotoForTeam } from './state.js';

export function getMatchEffectiveScores(match) {
  const homeLineup = (match.lineups && match.lineups.home) || [];
  const awayLineup = (match.lineups && match.lineups.away) || [];

  const homeGoals = homeLineup.reduce((sum, p) => sum + (Number(p.goals) || 0), 0);
  const awayGoals = awayLineup.reduce((sum, p) => sum + (Number(p.goals) || 0), 0);
  const homeOG = homeLineup.reduce((sum, p) => sum + (Number(p.ownGoals) || 0), 0);
  const awayOG = awayLineup.reduce((sum, p) => sum + (Number(p.ownGoals) || 0), 0);

  // Own goal tim lawan menambah skor tim ini, kecuali jika admin mengatur Skor Manual (mis. tim sparing tanpa pemain)
  const autoHomeScore = homeGoals + awayOG;
  const autoAwayScore = awayGoals + homeOG;
  const isManualHome = match.manualHomeScore !== null && match.manualHomeScore !== undefined;
  const isManualAway = match.manualAwayScore !== null && match.manualAwayScore !== undefined;
  const homeScore = isManualHome ? Math.max(0, Number(match.manualHomeScore) || 0) : autoHomeScore;
  const awayScore = isManualAway ? Math.max(0, Number(match.manualAwayScore) || 0) : autoAwayScore;

  const homeCS = match.homeCleanSheetOverride !== null && match.homeCleanSheetOverride !== undefined
    ? Boolean(match.homeCleanSheetOverride)
    : (awayScore === 0);

  const awayCS = match.awayCleanSheetOverride !== null && match.awayCleanSheetOverride !== undefined
    ? Boolean(match.awayCleanSheetOverride)
    : (homeScore === 0);

  return { homeScore, awayScore, homeCS, awayCS, homeOG, awayOG, isManualHome, isManualAway };
}

export function calculatePlayerMatchRating(entry, teamCleanSheet, teamWon = false, weights = null) {
  const w = weights || (store.appState && store.appState.ratingWeights) || DEFAULT_RATING_WEIGHTS;
  const pos = entry.pos || 'MID';
  const goals = Number(entry.goals) || 0;
  const assists = Number(entry.assists) || 0;
  const saves = Number(entry.saves) || 0;
  const ownGoals = Number(entry.ownGoals) || 0;
  const yellowCards = Number(entry.yellowCards) || 0;
  const redCards = Number(entry.redCards) || 0;

  const fallbackBase = w.base !== undefined ? Number(w.base) : 6.0;
  let baseRating = fallbackBase;
  if (pos === 'GK') baseRating = w.baseGK !== undefined ? Number(w.baseGK) : fallbackBase;
  else if (pos === 'DEF') baseRating = w.baseDEF !== undefined ? Number(w.baseDEF) : fallbackBase;
  else if (pos === 'MID') baseRating = w.baseMID !== undefined ? Number(w.baseMID) : fallbackBase;
  else if (pos === 'FWD') baseRating = w.baseFWD !== undefined ? Number(w.baseFWD) : fallbackBase;

  const winBonus = teamWon ? (w.winBonus !== undefined ? Number(w.winBonus) : 0.5) : 0;

  let csBonus = 0;
  let csEligible = false;
  if (teamCleanSheet) {
    if (pos === 'GK') {
      csBonus = Number(w.csGK) || 0;
      csEligible = true;
    } else if (pos === 'DEF') {
      csBonus = Number(w.csDEF) || 0;
      csEligible = true;
    } else if (pos === 'MID') {
      csBonus = Number(w.csMID) || 0;
      csEligible = true;
    }
  }

  const ogPenalty = ownGoals * (w.ownGoal !== undefined ? Number(w.ownGoal) : DEFAULT_RATING_WEIGHTS.ownGoal);
  const ycPenalty = yellowCards * (w.yellowCard !== undefined ? Number(w.yellowCard) : DEFAULT_RATING_WEIGHTS.yellowCard);
  const rcPenalty = redCards * (w.redCard !== undefined ? Number(w.redCard) : DEFAULT_RATING_WEIGHTS.redCard);

  const raw =
    baseRating +
    winBonus +
    goals * (Number(w.goal) || 0) +
    assists * (Number(w.assist) || 0) +
    csBonus +
    ogPenalty +
    ycPenalty +
    rcPenalty;

  const rating = Math.round(Math.min(10.0, Math.max(1.0, raw)) * 10) / 10;
  return { rating, csBonus, csEligible, winBonus };
}

export function evaluateMatchRatingsAndMOTM(match, weekOrWeights = null) {
  const scores = getMatchEffectiveScores(match);
  const homeLineup = (match.lineups && match.lineups.home) || [];
  const awayLineup = (match.lineups && match.lineups.away) || [];
  const homeWon = scores.homeScore > scores.awayScore;
  const awayWon = scores.awayScore > scores.homeScore;
  const resolvedWeights = weekOrWeights
    ? (weekOrWeights.ratingWeights || weekOrWeights.matches ? getWeekRatingWeights(weekOrWeights) : weekOrWeights)
    : null;

  const ratedHome = homeLineup
    .filter((entry) => !entry.isGuest)
    .map((entry) => {
      const calc = calculatePlayerMatchRating(entry, scores.homeCS, homeWon, resolvedWeights);
      return { ...entry, playerId: String(entry.playerId), side: 'home', ...calc };
    });

  const ratedAway = awayLineup
    .filter((entry) => !entry.isGuest)
    .map((entry) => {
      const calc = calculatePlayerMatchRating(entry, scores.awayCS, awayWon, resolvedWeights);
      return { ...entry, playerId: String(entry.playerId), side: 'away', ...calc };
    });

  const allRated = [...ratedHome, ...ratedAway];
  let motm = null;
  if (allRated.length > 0) {
    const sorted = [...allRated].sort(
      (a, b) => b.rating - a.rating || (b.goals || 0) - (a.goals || 0) || (b.assists || 0) - (a.assists || 0)
    );
    motm = sorted[0];
  }

  return { scores, ratedHome, ratedAway, motm };
}

export function computeStandings(targetWeeks) {
  const standingsMap = {};
  (targetWeeks || []).forEach((w) => {
    (w.teams || []).forEach((t) => {
      if (!standingsMap[t.name]) {
        standingsMap[t.name] = { name: t.name, color: t.color, logo: t.logo || '', p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
      } else if (t.logo && !standingsMap[t.name].logo) {
        standingsMap[t.name].logo = t.logo;
      }
    });

    (w.matches || []).filter((m) => m.played).forEach((m) => {
      const ht = getTeamById(w, m.homeTeamId);
      const at = getTeamById(w, m.awayTeamId);
      const { scores } = evaluateMatchRatingsAndMOTM(m, w);

      if (!standingsMap[ht.name]) standingsMap[ht.name] = { name: ht.name, color: ht.color, logo: ht.logo || '', p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
      if (!standingsMap[at.name]) standingsMap[at.name] = { name: at.name, color: at.color, logo: at.logo || '', p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };

      const hRec = standingsMap[ht.name];
      const aRec = standingsMap[at.name];

      hRec.p += 1; aRec.p += 1;
      hRec.gf += scores.homeScore; hRec.ga += scores.awayScore;
      aRec.gf += scores.awayScore; aRec.ga += scores.homeScore;

      if (scores.homeScore > scores.awayScore) {
        hRec.w += 1; hRec.pts += 3; aRec.l += 1;
      } else if (scores.homeScore < scores.awayScore) {
        aRec.w += 1; aRec.pts += 3; hRec.l += 1;
      } else {
        hRec.d += 1; aRec.d += 1; hRec.pts += 1; aRec.pts += 1;
      }
    });
  });

  return Object.values(standingsMap).sort(
    (a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf
  );
}

export function computePlayersStats(targetWeeks, options = {}) {
  const includeMatchId = options && options.includeMatchId ? String(options.includeMatchId) : '';
  const playerStatsMap = {};
  const createEmptyRec = (p) => ({
    player: p,
    teamHistory: [],
    weeklyTrend: [],
    matches: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goals: 0,
    assists: 0,
    ownGoals: 0,
    yellowCards: 0,
    redCards: 0,
    cleanSheets: 0,
    csByPos: { GK: 0, DEF: 0, MID: 0, FWD: 0 },
    gkMatches: 0,
    gkWins: 0,
    gkDraws: 0,
    gkLosses: 0,
    gkConceded: 0,
    gkCleanSheets: 0,
    gkRatingSum: 0,
    gkWeeks: [],
    motmCount: 0,
    totalRatingPoints: 0,
    bestRating: 0,
    posCounts: { GK: 0, DEF: 0, MID: 0, FWD: 0 },
    goalsVsGkMap: {},
    assistsToMap: {},
    assistedByMap: {},
    recentMatches: []
  });

  (store.appState.players || []).forEach((p) => {
    playerStatsMap[String(p.id)] = createEmptyRec(p);
  });

  (targetWeeks || []).forEach((w) => {
    const weekPlayerSum = {};
    const cleanWeekName = (w.name || '').split('—')[0].trim() || w.name || 'Pekan';

    (w.teams || []).forEach((t) => {
      (t.playerIds || []).forEach((pid) => {
        const sPid = String(pid);
        if (playerStatsMap[sPid]) {
          const lastTeam = playerStatsMap[sPid].teamHistory[playerStatsMap[sPid].teamHistory.length - 1];
          if (!lastTeam || lastTeam.teamName !== t.name) {
            playerStatsMap[sPid].teamHistory.push({ weekName: w.name, teamName: t.name, color: t.color });
          }
        }
      });
    });

    (w.matches || []).filter((m) => m.played || (includeMatchId && String(m.id) === includeMatchId)).forEach((m, mIdx) => {
      const { scores, ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(m, w);
      const ht = getTeamById(w, m.homeTeamId);
      const at = getTeamById(w, m.awayTeamId);
      const allEntries = [...ratedHome, ...ratedAway];
      const homeGks = ratedHome.filter((r) => (r.pos || 'MID') === 'GK');
      const awayGks = ratedAway.filter((r) => (r.pos || 'MID') === 'GK');

      allEntries.forEach((entry) => {
        const pid = String(entry.playerId);
        if (!playerStatsMap[pid]) {
          playerStatsMap[pid] = createEmptyRec(getPlayerById(pid));
        }
        const rec = playerStatsMap[pid];
        const isHome = entry.side === 'home';
        const myTeam = isHome ? ht : at;
        const myScore = isHome ? scores.homeScore : scores.awayScore;
        const oppScore = isHome ? scores.awayScore : scores.homeScore;
        const isMotm = Boolean(motm && motm.playerId === pid && motm.side === entry.side);
        const pos = entry.pos || 'MID';

        rec.matches += 1;
        if (myScore > oppScore) rec.wins += 1;
        else if (myScore === oppScore) rec.draws += 1;
        else rec.losses += 1;
        const entryGoals = Number(entry.goals) || 0;
        rec.goals += entryGoals;
        rec.assists += Number(entry.assists) || 0;
        rec.ownGoals += Number(entry.ownGoals) || 0;
        rec.yellowCards += Number(entry.yellowCards) || 0;
        rec.redCards += Number(entry.redCards) || 0;

        const oppGks = isHome ? awayGks : homeGks;
        if (entryGoals > 0 && oppGks.length === 1) {
          const gkPid = String(oppGks[0].playerId);
          if (!rec.goalsVsGkMap[gkPid]) {
            const gkMaster = getPlayerById(gkPid);
            rec.goalsVsGkMap[gkPid] = {
              gkId: gkPid,
              gkName: gkMaster ? gkMaster.name : gkPid,
              goals: 0,
              matches: 0
            };
          }
          rec.goalsVsGkMap[gkPid].goals += entryGoals;
          rec.goalsVsGkMap[gkPid].matches += 1;
        }
        if (entry.csEligible) {
          rec.cleanSheets += 1;
          if (rec.csByPos[pos] !== undefined) rec.csByPos[pos] += 1;
        }
        if (pos === 'GK') {
          rec.gkMatches += 1;
          if (myScore > oppScore) rec.gkWins += 1;
          else if (myScore === oppScore) rec.gkDraws += 1;
          else rec.gkLosses += 1;
          rec.gkConceded += oppScore;
          if (entry.csEligible) rec.gkCleanSheets += 1;
          rec.gkRatingSum += entry.rating;
          if (!rec.gkWeeks.includes(cleanWeekName)) {
            rec.gkWeeks.push(cleanWeekName);
          }
        }
        rec.totalRatingPoints += entry.rating;
        if (entry.rating > rec.bestRating) rec.bestRating = entry.rating;
        if (isMotm) rec.motmCount += 1;
        if (rec.posCounts[pos] !== undefined) rec.posCounts[pos] += 1;

        rec.recentMatches.push({
          weekName: w.name,
          matchLabel: `M#${mIdx + 1}`,
          teamName: myTeam.name,
          oppName: isHome ? at.name : ht.name,
          scoreLabel: isHome ? `${scores.homeScore}-${scores.awayScore}` : `${scores.awayScore}-${scores.homeScore}`,
          pos,
          goals: Number(entry.goals) || 0,
          assists: Number(entry.assists) || 0,
          cleanSheet: Boolean(entry.csEligible),
          conceded: pos === 'GK' ? oppScore : null,
          rating: entry.rating,
          isMotm
        });

        if (!weekPlayerSum[pid]) {
          weekPlayerSum[pid] = {
            sum: 0,
            count: 0,
            goals: 0,
            assists: 0,
            cleanSheets: 0,
            gkMatches: 0,
            gkConceded: 0,
            gkCleanSheets: 0,
            posCounts: { GK: 0, DEF: 0, MID: 0, FWD: 0 },
            teamId: String(myTeam.id || ''),
            teamName: myTeam.name || '',
            teamColor: myTeam.color || '#ec4899'
          };
        }
        const wp = weekPlayerSum[pid];
        wp.sum += entry.rating;
        wp.count += 1;
        wp.goals += Number(entry.goals) || 0;
        wp.assists += Number(entry.assists) || 0;
        if (entry.csEligible) wp.cleanSheets += 1;
        if (pos === 'GK') {
          wp.gkMatches += 1;
          wp.gkConceded += oppScore;
          if (entry.csEligible) wp.gkCleanSheets += 1;
        }
        if (wp.posCounts[pos] !== undefined) wp.posCounts[pos] += 1;
      });

      if (Array.isArray(m.goalAssistLinks)) {
        const guestIdsInMatch = new Set(
          [...((m.lineups && m.lineups.home) || []), ...((m.lineups && m.lineups.away) || [])]
            .filter((e) => e && e.isGuest)
            .map((e) => String(e.playerId))
        );
        m.goalAssistLinks.forEach((link) => {
          if (!link || !link.scorerId || !link.assistId) return;
          const scorerId = String(link.scorerId);
          const assistId = String(link.assistId);
          if (scorerId === assistId || guestIdsInMatch.has(scorerId) || guestIdsInMatch.has(assistId)) return;
          if (!playerStatsMap[scorerId]) playerStatsMap[scorerId] = createEmptyRec(getPlayerById(scorerId));
          if (!playerStatsMap[assistId]) playerStatsMap[assistId] = createEmptyRec(getPlayerById(assistId));

          const scorerRec = playerStatsMap[scorerId];
          const assistRec = playerStatsMap[assistId];

          if (!scorerRec.assistedByMap[assistId]) {
            scorerRec.assistedByMap[assistId] = {
              playerId: assistId,
              name: assistRec.player ? assistRec.player.name : assistId,
              count: 0
            };
          }
          scorerRec.assistedByMap[assistId].count += 1;

          if (!assistRec.assistsToMap[scorerId]) {
            assistRec.assistsToMap[scorerId] = {
              playerId: scorerId,
              name: scorerRec.player ? scorerRec.player.name : scorerId,
              count: 0
            };
          }
          assistRec.assistsToMap[scorerId].count += 1;
        });
      }
    });

    Object.entries(weekPlayerSum).forEach(([pid, agg]) => {
      if (playerStatsMap[pid] && agg.count > 0) {
        const topWeekPos = Object.entries(agg.posCounts).sort((a, b) => b[1] - a[1])[0];
        const weekPos = topWeekPos && topWeekPos[1] > 0 ? topWeekPos[0] : (playerStatsMap[pid].player.preferredPos || 'MID');
        playerStatsMap[pid].weeklyTrend.push({
          weekId: w.id,
          weekName: cleanWeekName,
          fullWeekName: w.name,
          weekPos,
          posCounts: { ...agg.posCounts },
          teamId: agg.teamId,
          teamName: agg.teamName,
          teamColor: agg.teamColor,
          avgRating: Math.round((agg.sum / agg.count) * 10) / 10,
          goals: agg.goals,
          assists: agg.assists,
          cleanSheets: agg.cleanSheets,
          gkMatches: agg.gkMatches,
          gkConceded: agg.gkConceded,
          gkCleanSheets: agg.gkCleanSheets,
          matches: agg.count
        });
      }
    });
  });

  return Object.values(playerStatsMap).map((rec) => {
    const primaryPos = Object.entries(rec.posCounts).sort((a, b) => b[1] - a[1])[0];
    const lastWeekInfo = rec.weeklyTrend.length > 0 ? rec.weeklyTrend[rec.weeklyTrend.length - 1] : null;
    return {
      ...rec,
      points: rec.wins * 3 + rec.draws,
      primaryPos: primaryPos && primaryPos[1] > 0 ? primaryPos[0] : (rec.player.preferredPos || 'MID'),
      latestTeamId: lastWeekInfo ? lastWeekInfo.teamId : '',
      latestTeamName: lastWeekInfo ? lastWeekInfo.teamName : '',
      latestTeamColor: lastWeekInfo ? lastWeekInfo.teamColor : '#ec4899',
      avgRating: rec.matches > 0 ? Math.round((rec.totalRatingPoints / rec.matches) * 10) / 10 : 0,
      gkAvgRating: rec.gkMatches > 0 ? Math.round((rec.gkRatingSum / rec.gkMatches) * 10) / 10 : 0,
      gkAvgConceded: rec.gkMatches > 0 ? Math.round((rec.gkConceded / rec.gkMatches) * 100) / 100 : 0,
      winRate: rec.matches > 0 ? Math.round((rec.wins / rec.matches) * 100) : 0,
      totalRatingPoints: Math.round(rec.totalRatingPoints * 10) / 10,
      goalsVsGk: Object.values(rec.goalsVsGkMap).sort((a, b) => b.goals - a.goals || b.matches - a.matches),
      assistsTo: Object.values(rec.assistsToMap).sort((a, b) => b.count - a.count),
      assistedBy: Object.values(rec.assistedByMap).sort((a, b) => b.count - a.count)
    };
  });
}

export function computeGoalkeeperStats(targetWeeks, options = {}) {
  const all = computePlayersStats(targetWeeks, options);
  return all
    .filter((rec) => rec.gkMatches > 0)
    .sort(
      (a, b) =>
        a.gkAvgConceded - b.gkAvgConceded ||
        b.gkCleanSheets - a.gkCleanSheets ||
        b.gkAvgRating - a.gkAvgRating ||
        a.gkConceded - b.gkConceded
    );
}

export function computePlayerCareerStats(playerId) {
  const all = computePlayersStats(store.appState.weeks || []);
  return all.find((r) => String(r.player.id) === String(playerId)) || null;
}

export function computeTeamOfTheWeek(week, targetSize = 7) {
  if (!week) return [];
  const agg = {};
  (week.matches || []).filter((m) => m.played).forEach((m) => {
    const { ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(m, week);
    const ht = getTeamById(week, m.homeTeamId);
    const at = getTeamById(week, m.awayTeamId);

    [...ratedHome, ...ratedAway].forEach((entry) => {
      const pid = String(entry.playerId);
      const team = entry.side === 'home' ? ht : at;
      if (!agg[pid]) {
        const master = getPlayerById(pid);
        agg[pid] = {
          playerId: pid,
          name: master.name,
          number: master.number || '',
          photo: getPlayerPhotoForTeam(master, team, week, entry.pos || 'MID') || '',
          teamName: team.name,
          teamColor: team.color || '#ec4899',
          pos: entry.pos || 'MID',
          goals: 0,
          assists: 0,
          saves: 0,
          cleanSheets: 0,
          motmCount: 0,
          ratingSum: 0,
          matchesCount: 0
        };
      }
      agg[pid].pos = entry.pos || agg[pid].pos;
      agg[pid].photo = getPlayerPhotoForTeam(pid, { name: agg[pid].teamName, color: agg[pid].teamColor }, week, agg[pid].pos) || agg[pid].photo;
      agg[pid].goals += Number(entry.goals) || 0;
      agg[pid].assists += Number(entry.assists) || 0;
      agg[pid].saves += Number(entry.saves) || 0;
      if (entry.csEligible) agg[pid].cleanSheets += 1;
      if (motm && motm.playerId === pid && motm.side === entry.side) agg[pid].motmCount += 1;
      agg[pid].ratingSum += entry.rating;
      agg[pid].matchesCount += 1;
    });
  });

  const pool = Object.values(agg)
    .map((p) => ({
      ...p,
      rating: p.matchesCount > 0 ? Math.round((p.ratingSum / p.matchesCount) * 10) / 10 : 6.0
    }))
    .sort((a, b) => b.rating - a.rating || b.goals - a.goals || b.assists - a.assists);

  // Target komposisi Best 7 (1 GK, 2 DEF, 2 MID, 2 FWD) atau Best 11
  const quotas = targetSize >= 11
    ? { GK: 1, DEF: 4, MID: 3, FWD: 3 }
    : { GK: 1, DEF: 2, MID: 2, FWD: 2 };

  const selected = [];
  const used = new Set();

  ['GK', 'DEF', 'MID', 'FWD'].forEach((pos) => {
    const candidates = pool.filter((p) => p.pos === pos && !used.has(p.playerId)).slice(0, quotas[pos]);
    candidates.forEach((c) => {
      selected.push(c);
      used.add(c.playerId);
    });
  });

  // Lengkapi jika ada posisi kurang dari kuota
  for (const p of pool) {
    if (selected.length >= targetSize) break;
    if (!used.has(p.playerId)) {
      selected.push(p);
      used.add(p.playerId);
    }
  }

  // Tandai pemain rating tertinggi sebagai MVP TOTW
  if (selected.length > 0) {
    const top = [...selected].sort((a, b) => b.rating - a.rating || b.goals - a.goals)[0];
    selected.forEach((p) => { p.isMotm = p.playerId === top.playerId; });
  }

  return selected;
}

export function computeWeekLeaders(targetWeeks) {
  const stats = computePlayersStats(targetWeeks || []);
  const active = stats.filter((s) => s.matches > 0);

  const topScorer = [...active].sort(
    (a, b) => b.goals - a.goals || b.assists - a.assists || b.avgRating - a.avgRating
  )[0] || null;

  const topAssist = [...active].sort(
    (a, b) => b.assists - a.assists || b.goals - a.goals || b.avgRating - a.avgRating
  )[0] || null;

  const defenders = active.filter((s) => (s.posCounts && s.posCounts.DEF > 0) || s.primaryPos === 'DEF');
  const bestDefender = [...defenders].sort(
    (a, b) => b.avgRating - a.avgRating || b.cleanSheets - a.cleanSheets || b.points - a.points
  )[0] || null;

  const keepers = active.filter((s) => (s.posCounts && s.posCounts.GK > 0) || s.primaryPos === 'GK');
  const bestGoalkeeper = [...keepers].sort(
    (a, b) => b.avgRating - a.avgRating || b.cleanSheets - a.cleanSheets || b.points - a.points
  )[0] || null;

  const mvp = [...active].sort(
    (a, b) => b.points - a.points || b.avgRating - a.avgRating || b.motmCount - a.motmCount || b.goals - a.goals
  )[0] || null;

  return { topScorer, topAssist, bestDefender, bestGoalkeeper, mvp };
}

/**
 * Menghitung berapa kali setiap pemain finis di peringkat 1st, 2nd, 3rd, 4th+
 * berdasarkan klasemen akhir tiap pekan pada daftar targetWeeks.
 */
export function computePlayerPlacements(targetWeeks) {
  const map = {};
  (targetWeeks || []).forEach((w) => {
    const standings = computeStandings([w]).filter((s) => s.p > 0);
    if (standings.length === 0) return;

    const rankByTeamName = {};
    standings.forEach((s, idx) => {
      rankByTeamName[String(s.name || '')] = idx + 1;
    });

    // Hitung jumlah match tiap pemain per tim pada pekan ini agar 1 pemain = 1 peringkat utama per pekan
    const playerTeamCounts = {};
    (w.matches || []).forEach((m) => {
      if (!m || !m.played) return;
      const ht = getTeamById(w, m.homeTeamId);
      const at = getTeamById(w, m.awayTeamId);
      [
        { tName: ht ? String(ht.name || '') : '', lineup: (m.lineups && m.lineups.home) || [] },
        { tName: at ? String(at.name || '') : '', lineup: (m.lineups && m.lineups.away) || [] }
      ].forEach(({ tName, lineup }) => {
        if (!tName || !rankByTeamName[tName]) return;
        lineup.forEach((entry) => {
          if (entry.isGuest) return;
          const pid = String(entry.playerId || '');
          if (!pid) return;
          if (!playerTeamCounts[pid]) playerTeamCounts[pid] = {};
          playerTeamCounts[pid][tName] = (playerTeamCounts[pid][tName] || 0) + 1;
        });
      });
    });

    Object.entries(playerTeamCounts).forEach(([pid, counts]) => {
      let bestTName = '';
      let bestCnt = -1;
      Object.entries(counts).forEach(([tName, cnt]) => {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestTName = tName;
        }
      });
      const rank = rankByTeamName[bestTName];
      if (!rank) return;

      if (!map[pid]) {
        const p = getPlayerById(pid) || { id: pid, name: pid, preferredPos: 'MID', photo: '' };
        map[pid] = {
          player: p,
          first: 0,
          second: 0,
          third: 0,
          fourth: 0,
          total: 0
        };
      }
      if (rank === 1) map[pid].first += 1;
      else if (rank === 2) map[pid].second += 1;
      else if (rank === 3) map[pid].third += 1;
      else map[pid].fourth += 1;
      map[pid].total += 1;
    });
  });

  return Object.values(map).sort(
    (a, b) =>
      b.first - a.first ||
      b.second - a.second ||
      b.third - a.third ||
      b.total - a.total ||
      String(a.player.name || '').localeCompare(String(b.player.name || ''))
  );
}
