// =========================================================
// TAB 1: MATCH & PAPAN FORMASI (MOBILE OPERATOR + EXTRA STATS)
// =========================================================

import { DEFAULT_RATING_WEIGHTS } from '../config.js';
import {
  store,
  getActiveWeek,
  getWeekRatingWeights,
  getPlayerById,
  getTeamById,
  getPlayerPhotoForTeam,
  triggerRenderAll
} from '../state.js';
import { canManageLeague, canInputScore, isSuperAdmin, canAccessFinance } from '../auth.js';
import { saveState } from '../backend.js';
import {
  getMatchEffectiveScores,
  evaluateMatchRatingsAndMOTM,
  computePlayersStats,
  computeGoalkeeperStats
} from '../rating.js';
import {
  getSoccerBallSVG,
  getOwnGoalBallSVG,
  getAdidasBootSVG,
  getKeeperGloveSVG,
  getCardSVG,
  buildAvatarDataUri,
  renderTeamCrestHTML,
  formatRatingComma,
  getRatingBadgeHex,
  escapeHtml,
  openModal,
  closeModal,
  openConfirmModal,
  showToast,
  bindTableScrollEndHints
} from '../utils.js';

export function handleUpdateCurrentWeekMeta(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week) return;
  const nameVal = document.getElementById('match-liga-name-input').value.trim();
  const dateVal = document.getElementById('match-liga-date-input').value;
  const venueVal = document.getElementById('match-liga-venue-input').value.trim();
  if (!nameVal) return;

  week.name = nameVal;
  week.date = dateVal;
  week.venue = venueVal;
  saveState();
  triggerRenderAll();
  showToast('Informasi Liga (Nama, Tanggal & Venue) berhasil diperbarui!');
}

export function setMatchStatusFilter(status) {
  store.matchStatusFilter = status;
  renderMatchTab();
}

export function setMatchStatsTeamFilter(filterVal) {
  store.matchStatsTeamFilter = filterVal || 'ALL_WEEK';
  store.matchStatsPage = 1;
  renderMatchTab();
}

export function setMatchStatsSortBy(sortVal) {
  store.matchStatsSortBy = sortVal || 'points';
  store.matchStatsPage = 1;
  renderMatchTab();
}

export function stepMatchStatsPage(delta) {
  store.matchStatsPage = Math.max(1, (Number(store.matchStatsPage) || 1) + delta);
  renderMatchTab();
}

export function getMatchWeekFilteredStats(week, activeMatch = null) {
  if (!week) {
    return {
      filterValue: 'ALL_WEEK',
      filterLabel: 'Semua Pemain Pekan Ini',
      sortBy: 'points',
      players: [],
      goalkeepers: []
    };
  }

  const filterValue = store.matchStatsTeamFilter || 'ALL_WEEK';
  const sortBy = store.matchStatsSortBy || 'points';
  const opts = activeMatch ? { includeMatchId: activeMatch.id } : {};

  // Bangun peta playerId -> info tim di pekan ini
  const playerTeamMap = new Map();
  (week.teams || []).forEach((t) => {
    (t.playerIds || []).forEach((pid) => {
      playerTeamMap.set(String(pid), t);
    });
  });
  (week.matches || []).forEach((m) => {
    const ht = getTeamById(week, m.homeTeamId);
    const at = getTeamById(week, m.awayTeamId);
    ((m.lineups && m.lineups.home) || []).forEach((e) => {
      if (!playerTeamMap.has(String(e.playerId))) playerTeamMap.set(String(e.playerId), ht);
    });
    ((m.lineups && m.lineups.away) || []).forEach((e) => {
      if (!playerTeamMap.has(String(e.playerId))) playerTeamMap.set(String(e.playerId), at);
    });
  });

  const allowedTeamIds = new Set();
  let filterLabel = 'Semua Pemain Pekan Ini';
  if (filterValue === 'MATCH_TEAMS' && activeMatch) {
    allowedTeamIds.add(String(activeMatch.homeTeamId));
    allowedTeamIds.add(String(activeMatch.awayTeamId));
    const ht = getTeamById(week, activeMatch.homeTeamId);
    const at = getTeamById(week, activeMatch.awayTeamId);
    filterLabel = `${ht.name} & ${at.name}`;
  } else if (filterValue !== 'ALL_WEEK' && filterValue !== 'MATCH_TEAMS') {
    const pickedTeam = (week.teams || []).find((t) => String(t.id) === String(filterValue));
    if (pickedTeam) {
      allowedTeamIds.add(String(pickedTeam.id));
      filterLabel = pickedTeam.name;
    }
  }

  const matchesTeamFilter = (rec) => {
    if (allowedTeamIds.size === 0) return true;
    const mappedTeam = playerTeamMap.get(String(rec.player.id));
    const teamId = (mappedTeam && String(mappedTeam.id)) || String(rec.latestTeamId || '');
    return allowedTeamIds.has(teamId);
  };

  const attachWeekTeam = (rec) => {
    const t = playerTeamMap.get(String(rec.player.id));
    return {
      ...rec,
      weekTeamName: t ? t.name : (rec.latestTeamName || ''),
      weekTeamColor: t ? (t.color || '#ec4899') : (rec.latestTeamColor || '#ec4899')
    };
  };

  const players = computePlayersStats([week], opts)
    .filter((rec) => rec.matches > 0 && matchesTeamFilter(rec))
    .map(attachWeekTeam);

  players.sort((a, b) => {
    if (sortBy === 'avgRating') return b.avgRating - a.avgRating || b.points - a.points;
    if (sortBy === 'goals') return b.goals - a.goals || b.assists - a.assists;
    if (sortBy === 'assists') return b.assists - a.assists || b.goals - a.goals;
    if (sortBy === 'cleanSheets') return b.cleanSheets - a.cleanSheets || b.avgRating - a.avgRating;
    if (sortBy === 'motm') return b.motmCount - a.motmCount || b.points - a.points;
    return b.points - a.points || b.avgRating - a.avgRating || b.goals - a.goals;
  });

  const goalkeepers = computeGoalkeeperStats([week], opts)
    .filter((rec) => matchesTeamFilter(rec))
    .map(attachWeekTeam);

  return {
    filterValue: allowedTeamIds.size === 0 && filterValue !== 'ALL_WEEK' ? 'ALL_WEEK' : filterValue,
    filterLabel,
    sortBy,
    players,
    goalkeepers
  };
}

export function stepActiveMatch(delta) {
  const week = getActiveWeek();
  if (!week || week.matches.length <= 1) return;
  const idx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
  const nextIdx = (idx + delta + week.matches.length) % week.matches.length;
  store.appState.activeMatchId = week.matches[nextIdx].id;
  saveState();
  renderMatchTab();
}

let quickEventState = {
  matchId: '',
  side: 'home',
  type: 'goals'
};

let goalAssistPairOpenMatchId = '';

function canEditMatch(match, week = getActiveWeek()) {
  if (!match) return false;
  if (((week && week.locked) || match.locked) && !isSuperAdmin()) return false;
  return canInputScore();
}

function canManageMatch(match, week = getActiveWeek()) {
  if (!match) return false;
  if (((week && week.locked) || match.locked) && !isSuperAdmin()) return false;
  return canManageLeague();
}

export function toggleWeekMatchesLock(weekId) {
  if (!isSuperAdmin()) {
    showToast('Hanya Dr Doom yang dapat mengunci atau membuka kunci semua match pekan ini.', 'error');
    return;
  }
  const weeks = (store.appState && store.appState.weeks) || [];
  const week = weeks.find((w) => String(w.id) === String(weekId)) || getActiveWeek();
  if (!week) return;
  week.locked = !week.locked;
  saveState();
  renderMatchTab();
  showToast(week.locked
    ? `🔒 Semua match di ${week.name} dikunci oleh Dr Doom! Avengers tidak dapat mengedit match pekan ini.`
    : `🔓 Kunci semua match di ${week.name} dibuka oleh Dr Doom.`);
}

export function toggleGoalAssistPairPanel(matchId) {
  goalAssistPairOpenMatchId = goalAssistPairOpenMatchId === String(matchId) ? '' : String(matchId);
  renderMatchTab();
}

export function addGoalAssistPair(e, matchId, side) {
  if (e && e.preventDefault) e.preventDefault();
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canEditMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }

  const sSide = side === 'away' ? 'away' : 'home';
  const scorerSel = document.getElementById(`pair-scorer-${matchId}-${sSide}`);
  const assistSel = document.getElementById(`pair-assist-${matchId}-${sSide}`);
  const scorerId = scorerSel ? String(scorerSel.value || '') : '';
  const assistId = assistSel ? String(assistSel.value || '') : '';

  if (!scorerId || !assistId) {
    showToast('Pilih Pencetak Gol dan Pemberi Assist terlebih dahulu.', 'error');
    return;
  }
  if (scorerId === assistId) {
    showToast('Pencetak Gol dan Pemberi Assist tidak boleh sama.', 'error');
    return;
  }

  if (!Array.isArray(match.goalAssistLinks)) match.goalAssistLinks = [];
  match.goalAssistLinks.push({ side: sSide, scorerId, assistId });
  saveState();
  renderMatchTab();
  showToast(`🔗 Pasangan Gol ${getPlayerById(scorerId).name} (Umpan: ${getPlayerById(assistId).name}) tersimpan!`);
}

export function removeGoalAssistPair(matchId, linkIndex) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canEditMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  if (!Array.isArray(match.goalAssistLinks)) return;
  if (linkIndex < 0 || linkIndex >= match.goalAssistLinks.length) return;
  match.goalAssistLinks.splice(linkIndex, 1);
  saveState();
  renderMatchTab();
  showToast('Pasangan Gol & Assist dihapus (total gol/assist tetap).');
}

export function setQuickMatchEventSide(side) {
  quickEventState.side = side === 'away' ? 'away' : 'home';
  renderMatchTab();
}

export function setQuickMatchEventType(type) {
  const allowed = ['goals', 'assists', 'yellowCards', 'redCards', 'ownGoals'];
  quickEventState.type = allowed.includes(type) ? type : 'goals';
  renderMatchTab();
}

export function submitQuickMatchEvent(e, matchId) {
  if (e && e.preventDefault) e.preventDefault();
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canEditMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }

  const side = quickEventState.side === 'away' ? 'away' : 'home';
  const type = quickEventState.type || 'goals';
  const playerSel = document.getElementById('quick-event-player-select');
  const assistSel = document.getElementById('quick-event-assist-select');
  const playerId = playerSel ? String(playerSel.value || '') : '';
  const assistId = type === 'goals' && assistSel ? String(assistSel.value || '') : '';

  if (!playerId) {
    showToast('Pilih nama pemain terlebih dahulu.', 'error');
    return;
  }

  const list = (match.lineups && match.lineups[side]) || [];
  const entry = list.find((p) => String(p.playerId) === playerId);
  if (!entry) {
    showToast('Pemain tidak ditemukan di lineup tim ini.', 'error');
    return;
  }

  entry[type] = (Number(entry[type]) || 0) + 1;
  const playerName = getPlayerById(playerId).name;
  let toastMsg = '';

  if (type === 'goals') {
    if (assistId && assistId !== playerId) {
      const assistEntry = list.find((p) => String(p.playerId) === assistId);
      if (assistEntry) {
        assistEntry.assists = (Number(assistEntry.assists) || 0) + 1;
        if (!Array.isArray(match.goalAssistLinks)) match.goalAssistLinks = [];
        match.goalAssistLinks.push({ side, scorerId: playerId, assistId });
        toastMsg = `⚽ Gol ${playerName} (Assist: ${getPlayerById(assistId).name}) tercatat!`;
      }
    }
    if (!toastMsg) toastMsg = `⚽ Gol ${playerName} tercatat!`;
  } else if (type === 'assists') {
    toastMsg = `👟 Assist ${playerName} tercatat!`;
  } else if (type === 'yellowCards') {
    toastMsg = `🟨 Kartu Kuning ${playerName} tercatat!`;
  } else if (type === 'redCards') {
    toastMsg = `🟥 Kartu Merah ${playerName} tercatat!`;
  } else if (type === 'ownGoals') {
    toastMsg = `🔴 Own Goal ${playerName} tercatat!`;
  }

  saveState();
  renderMatchTab();
  showToast(toastMsg);
}

function renderQuickMatchEventsSummary(match, homeTeam, awayTeam, ratedHome, ratedAway, allowScoreEdit) {
  const buildSideChips = (side, list) => {
    const chips = [];
    const pushChip = (entry, field, badgeCls, iconHtml, labelSuffix = '') => {
      const val = Number(entry[field]) || 0;
      if (val <= 0) return;
      const pName = getPlayerById(entry.playerId).name;
      chips.push(`
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${badgeCls}">
          <span class="inline-flex items-center shrink-0">${iconHtml}</span>
          <span class="truncate max-w-[130px]">${escapeHtml(pName)}</span>
          ${val > 1 ? `<span class="font-black">x${val}</span>` : ''}
          ${labelSuffix ? `<span class="text-[9.5px] opacity-80">${labelSuffix}</span>` : ''}
          ${allowScoreEdit ? `
            <button type="button" onclick="updatePlayerMatchStat('${match.id}', '${side}', '${entry.playerId}', '${field}', -1)" class="ml-0.5 w-4 h-4 rounded-full bg-black/35 hover:bg-black/65 text-white/90 inline-flex items-center justify-center text-[9px] transition" title="Kurangi 1" aria-label="Kurangi 1">
              <i class="fa-solid fa-minus"></i>
            </button>
          ` : ''}
        </span>
      `);
    };

    (list || []).forEach((e) => {
      pushChip(e, 'goals', 'bg-pink-500/15 border-pink-500/35 text-pink-100', getSoccerBallSVG(12));
      pushChip(e, 'assists', 'bg-sky-500/15 border-sky-500/35 text-sky-100', getAdidasBootSVG(13));
      pushChip(e, 'yellowCards', 'bg-amber-500/15 border-amber-500/35 text-amber-100', getCardSVG('yellow', 11), 'KK');
      pushChip(e, 'redCards', 'bg-red-500/15 border-red-500/35 text-red-100', getCardSVG('red', 11), 'KM');
      pushChip(e, 'ownGoals', 'bg-rose-500/15 border-rose-500/35 text-rose-100', getOwnGoalBallSVG(12), 'OG');
    });
    return chips;
  };

  const homeChips = buildSideChips('home', ratedHome);
  const awayChips = buildSideChips('away', ratedAway);
  const links = Array.isArray(match.goalAssistLinks) ? match.goalAssistLinks : [];
  if (homeChips.length === 0 && awayChips.length === 0 && links.length === 0) return '';

  const canPairSide = (list) =>
    (list || []).some((e) => (Number(e.goals) || 0) > 0) &&
    (list || []).some((e) => (Number(e.assists) || 0) > 0);
  const hasPairableSide = canPairSide(ratedHome) || canPairSide(ratedAway);
  const isPairOpen = allowScoreEdit && goalAssistPairOpenMatchId === String(match.id);

  const renderPairFormForSide = (side, teamObj, list) => {
    const scorers = (list || []).filter((e) => (Number(e.goals) || 0) > 0);
    const assisters = (list || []).filter((e) => (Number(e.assists) || 0) > 0);
    if (scorers.length === 0 || assisters.length === 0) return '';

    const usedGoals = {};
    const usedAssists = {};
    links.filter((l) => l && l.side === side).forEach((l) => {
      usedGoals[String(l.scorerId)] = (usedGoals[String(l.scorerId)] || 0) + 1;
      usedAssists[String(l.assistId)] = (usedAssists[String(l.assistId)] || 0) + 1;
    });

    return `
      <form onsubmit="addGoalAssistPair(event, '${match.id}', '${side}')" class="rounded-xl bg-zinc-900/90 border border-white/10 p-2.5 space-y-2">
        <div class="text-[10.5px] font-extrabold text-zinc-200 flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${teamObj.color || '#ec4899'};"></span>
          <span>${escapeHtml(teamObj.name)}</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
          <select id="pair-scorer-${match.id}-${side}" class="w-full rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white">
            ${scorers.map((s) => {
              const tot = Number(s.goals) || 0;
              const used = usedGoals[String(s.playerId)] || 0;
              const rem = Math.max(0, tot - used);
              return `<option value="${s.playerId}">⚽ ${escapeHtml(getPlayerById(s.playerId).name)} (${tot}G${rem > 0 ? `, sisa ${rem}` : ''})</option>`;
            }).join('')}
          </select>
          <select id="pair-assist-${match.id}-${side}" class="w-full rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white">
            ${assisters.map((a) => {
              const tot = Number(a.assists) || 0;
              const used = usedAssists[String(a.playerId)] || 0;
              const rem = Math.max(0, tot - used);
              return `<option value="${a.playerId}">👟 ${escapeHtml(getPlayerById(a.playerId).name)} (${tot}A${rem > 0 ? `, sisa ${rem}` : ''})</option>`;
            }).join('')}
          </select>
          <button type="submit" class="w-full px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold transition">
            + Pasangkan
          </button>
        </div>
      </form>
    `;
  };

  return `
    <div class="rounded-2xl bg-black/35 border border-white/[0.08] p-3 sm:p-3.5 space-y-2.5">
      <div class="text-[10px] font-black uppercase tracking-wider text-zinc-400 flex flex-wrap items-center justify-between gap-2">
        <span><i class="fa-solid fa-bolt text-pink-400 mr-1.5"></i>Ringkasan Kejadian Match</span>
        <div class="flex flex-wrap items-center gap-2">
          ${allowScoreEdit && hasPairableSide ? `
            <button type="button" onclick="toggleGoalAssistPairPanel('${match.id}')" class="px-2.5 py-1 rounded-lg ${isPairOpen ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-white/[0.06] hover:bg-white/10 border-white/15 text-zinc-200'} border text-[10px] font-extrabold normal-case tracking-normal transition">
              <i class="fa-solid fa-link mr-1"></i>${isPairOpen ? 'Tutup Form Pasangan' : 'Pasangkan Goal & Assist'}
            </button>
          ` : ''}
          ${allowScoreEdit ? `<span class="text-[9.5px] font-semibold text-zinc-500 whitespace-nowrap normal-case tracking-normal">Klik (−) untuk kurangi</span>` : ''}
        </div>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="space-y-1.5">
          <div class="text-[10.5px] font-extrabold text-zinc-300 flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${homeTeam.color || '#ec4899'};"></span>
            <span class="truncate">${escapeHtml(homeTeam.name)}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${homeChips.length > 0 ? homeChips.join('') : '<span class="text-[11px] text-zinc-600 italic">Belum ada catatan kejadian</span>'}
          </div>
        </div>
        <div class="space-y-1.5 md:border-l md:border-white/[0.08] md:pl-3">
          <div class="text-[10.5px] font-extrabold text-zinc-300 flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${awayTeam.color || '#3f3f46'};"></span>
            <span class="truncate">${escapeHtml(awayTeam.name)}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${awayChips.length > 0 ? awayChips.join('') : '<span class="text-[11px] text-zinc-600 italic">Belum ada catatan kejadian</span>'}
          </div>
        </div>
      </div>
      ${links.length > 0 ? `
        <div class="pt-2 border-t border-white/[0.08] space-y-1.5">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">Pasangan Goal &amp; Umpan Tercatat</div>
          <div class="flex flex-wrap gap-1.5">
            ${links.map((l, idx) => `
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-[11px] font-bold text-emerald-200">
                <span class="inline-flex items-center gap-1">${getSoccerBallSVG(12)} ${escapeHtml(getPlayerById(l.scorerId).name)}</span>
                <span class="text-zinc-400 text-[10px] inline-flex items-center gap-1">← ${getAdidasBootSVG(13)} ${escapeHtml(getPlayerById(l.assistId).name)}</span>
                ${allowScoreEdit ? `
                  <button type="button" onclick="removeGoalAssistPair('${match.id}', ${idx})" class="ml-0.5 w-4 h-4 rounded-full bg-black/35 hover:bg-black/65 text-white/85 inline-flex items-center justify-center text-[9px]" title="Hapus pasangan ini">
                    <i class="fa-solid fa-xmark"></i>
                  </button>
                ` : ''}
              </span>
            `).join('')}
          </div>
        </div>
      ` : ''}
      ${isPairOpen ? `
        <div class="pt-2 border-t border-white/[0.08] space-y-2">
          <div class="text-[10.5px] text-zinc-400">Pasangkan goal &amp; assist yang sudah tercatat pada match ini <strong>tanpa</strong> mengubah total skor/statistik pemain.</div>
          <div class="space-y-2">
            ${renderPairFormForSide('home', homeTeam, ratedHome)}
            ${renderPairFormForSide('away', awayTeam, ratedAway)}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderQuickEventInputPanel(match, homeTeam, awayTeam, ratedHome, ratedAway, matchIdx = 0, totalMatches = 0) {
  if (quickEventState.matchId !== match.id) {
    quickEventState.matchId = match.id;
  }
  const activeSide = quickEventState.side === 'away' ? 'away' : 'home';
  const activeType = quickEventState.type || 'goals';
  const scores = getMatchEffectiveScores(match);
  const sidePlayers = activeSide === 'home' ? ratedHome : ratedAway;

  const posRank = { FWD: 0, MID: 1, DEF: 2, GK: 3 };
  const sortedSidePlayers = [...(sidePlayers || [])].sort(
    (a, b) => (posRank[a.pos] ?? 9) - (posRank[b.pos] ?? 9) || getPlayerById(a.playerId).name.localeCompare(getPlayerById(b.playerId).name)
  );

  const eventTabs = [
    { key: 'goals', label: 'Goal', icon: getSoccerBallSVG(13), activeCls: 'bg-pink-600 text-white border-pink-400 shadow-md shadow-pink-600/25' },
    { key: 'assists', label: 'Assist', icon: getAdidasBootSVG(14), activeCls: 'bg-sky-600 text-white border-sky-400 shadow-md shadow-sky-600/25' },
    { key: 'yellowCards', label: 'KK', icon: getCardSVG('yellow', 11), activeCls: 'bg-amber-500 text-black border-amber-300 shadow-md shadow-amber-500/25' },
    { key: 'redCards', label: 'KM', icon: getCardSVG('red', 11), activeCls: 'bg-red-600 text-white border-red-400 shadow-md shadow-red-600/25' },
    { key: 'ownGoals', label: 'OG', icon: getOwnGoalBallSVG(12), activeCls: 'bg-rose-600 text-white border-rose-400 shadow-md shadow-rose-600/25' }
  ];

  const actionLabels = {
    goals: 'Catat Goal',
    assists: 'Catat Assist',
    yellowCards: 'Catat KK',
    redCards: 'Catat KM',
    ownGoals: 'Catat OG'
  };

  const playerOptions = sortedSidePlayers.map((entry) => {
    const p = getPlayerById(entry.playerId);
    return `<option value="${entry.playerId}">${escapeHtml(p.name)} (${entry.pos})</option>`;
  }).join('');

  const matchNumLabel = totalMatches > 0 ? `Match #${matchIdx + 1} / ${totalMatches}` : `Match #${matchIdx + 1}`;
  return `
    <form onsubmit="submitQuickMatchEvent(event, '${match.id}')" class="rounded-2xl bg-gradient-to-br from-pink-500/[0.08] via-zinc-950/90 to-zinc-950/90 border border-pink-500/35 p-3.5 sm:p-4 space-y-3 shadow-lg">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div class="flex items-center gap-2 min-w-0">
          <span class="px-2.5 py-1 rounded-lg bg-pink-600 text-white text-xs font-black tracking-wide shrink-0 shadow shadow-pink-600/30">
            ${matchNumLabel}
          </span>
          <div class="min-w-0">
            <div class="text-xs font-black text-white truncate flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${homeTeam.color || '#ec4899'};"></span>
              <span class="truncate">${escapeHtml(homeTeam.name)}</span>
              <span class="text-zinc-500 text-[10px]">vs</span>
              <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${awayTeam.color || '#3f3f46'};"></span>
              <span class="truncate">${escapeHtml(awayTeam.name)}</span>
            </div>
            <div class="text-[10px] text-zinc-400 font-semibold">Input Cepat Kejadian Match</div>
          </div>
        </div>
        ${totalMatches > 1 ? `
        <div class="inline-flex items-center gap-1 bg-zinc-900 border border-white/10 rounded-xl p-0.5 shrink-0">
          <button type="button" onclick="stepActiveMatch(-1)" class="px-2 py-1 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-white text-[11px] font-bold flex items-center gap-1 transition" title="Match Sebelumnya">
            <i class="fa-solid fa-chevron-left text-[9px]"></i>
            <span>#${matchIdx === 0 ? totalMatches : matchIdx}</span>
          </button>
          <span class="text-[10px] text-zinc-600">|</span>
          <button type="button" onclick="stepActiveMatch(1)" class="px-2 py-1 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-white text-[11px] font-bold flex items-center gap-1 transition" title="Match Berikutnya">
            <span>#${matchIdx + 2 > totalMatches ? 1 : matchIdx + 2}</span>
            <i class="fa-solid fa-chevron-right text-[9px]"></i>
          </button>
        </div>` : ''}
      </div>

      <!-- Baris 1: Pilih Tim & Jenis Kejadian -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
        <div class="lg:col-span-5 grid grid-cols-2 gap-1.5 bg-zinc-900/90 p-1 rounded-xl border border-white/10">
          <button type="button" onclick="setQuickMatchEventSide('home')" class="px-2.5 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition truncate ${
            activeSide === 'home'
              ? 'bg-white/15 text-white border border-white/25 shadow'
              : 'text-zinc-400 hover:text-white border border-transparent'
          }">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${homeTeam.color || '#ec4899'};"></span>
            <span class="truncate">${escapeHtml(homeTeam.name)}</span>
          </button>
          <button type="button" onclick="setQuickMatchEventSide('away')" class="px-2.5 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition truncate ${
            activeSide === 'away'
              ? 'bg-white/15 text-white border border-white/25 shadow'
              : 'text-zinc-400 hover:text-white border border-transparent'
          }">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${awayTeam.color || '#3f3f46'};"></span>
            <span class="truncate">${escapeHtml(awayTeam.name)}</span>
          </button>
        </div>

        <div class="lg:col-span-7 grid grid-cols-5 gap-1.5">
          ${eventTabs.map((ev) => `
            <button type="button" onclick="setQuickMatchEventType('${ev.key}')" class="px-1 sm:px-2 py-2 rounded-xl border text-[10px] sm:text-[11px] font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 leading-none transition ${
              activeType === ev.key
                ? ev.activeCls
                : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }">
              <span class="h-4 shrink-0 inline-flex items-center justify-center">${ev.icon}</span>
              <span class="truncate max-w-full">${ev.label}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <!-- Baris 2: Pilih Pemain (+ Opsional Assist saat pilih Gol) & Tombol Catat -->
      ${sortedSidePlayers.length === 0 ? `
        <div class="rounded-xl bg-cyan-500/10 border border-cyan-400/30 p-3 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-cyan-100">
            <span class="font-extrabold">${escapeHtml(activeSide === 'home' ? homeTeam.name : awayTeam.name)}</span> belum memiliki pemain (0 Pemain). Anda tetap bisa langsung update skornya di sini:
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="adjustManualMatchScore('${match.id}', '${activeSide}', -1)" class="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-white text-xs font-black transition">- 1</button>
            <span class="min-w-[36px] text-center text-base font-black text-white tabular-nums">${activeSide === 'home' ? scores.homeScore : scores.awayScore}</span>
            <button type="button" onclick="adjustManualMatchScore('${match.id}', '${activeSide}', 1)" class="px-3.5 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-black shadow-md shadow-pink-600/25 transition">+ 1 Gol</button>
          </div>
        </div>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div class="${activeType === 'goals' ? 'sm:col-span-5' : 'sm:col-span-9'}">
            <label for="quick-event-player-select" class="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
              ${activeType === 'goals' ? 'Pencetak Goal' : activeType === 'assists' ? 'Pemberi Assist' : activeType === 'ownGoals' ? 'Pemain Own Goal' : 'Pemain Penerima Kartu'}
            </label>
            <select id="quick-event-player-select" class="w-full h-10 bg-zinc-900 border border-white/15 rounded-xl px-3 text-xs font-bold text-white focus:outline-none focus:border-pink-500 cursor-pointer">
              <option value="">-- Pilih Pemain ${escapeHtml(activeSide === 'home' ? homeTeam.name : awayTeam.name)} --</option>
              ${playerOptions}
            </select>
          </div>
          ${activeType === 'goals' ? `
            <div class="sm:col-span-4">
              <label for="quick-event-assist-select" class="block text-[10px] font-bold uppercase tracking-wider text-sky-400 mb-1">
                Assist Oleh (Opsional)
              </label>
              <select id="quick-event-assist-select" class="w-full h-10 bg-zinc-900 border border-sky-500/30 rounded-xl px-3 text-xs font-bold text-white focus:outline-none focus:border-sky-400 cursor-pointer">
                <option value="">-- Tanpa Assist --</option>
                ${playerOptions}
              </select>
            </div>
          ` : ''}
          <div class="sm:col-span-3">
            <button type="submit" class="w-full h-10 px-4 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md shadow-pink-600/25 transition">
              <i class="fa-solid fa-plus"></i>
              <span>${actionLabels[activeType] || 'Catat'}</span>
            </button>
          </div>
        </div>
      `}
      ${(totalMatches > 1 || !match.played) ? `
      <div class="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        <span class="text-[10.5px] text-zinc-400">
          ${match.played ? 'Match ini sudah ditandai Selesai (FT).' : 'Sudah selesai input skor match ini?'}
        </span>
        <button type="button" onclick="finishAndNextMatch('${match.id}')" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold flex items-center gap-1.5 shadow shadow-emerald-600/25 transition ml-auto">
          <i class="fa-solid ${match.played ? 'fa-forward-step' : 'fa-circle-check'}"></i>
          <span>${
            !match.played
              ? (totalMatches > 1 ? `Selesai (FT) &amp; Lanjut #${matchIdx + 2 > totalMatches ? 1 : matchIdx + 2} →` : 'Tandai Match Selesai (FT)')
              : `Lanjut ke Match #${matchIdx + 2 > totalMatches ? 1 : matchIdx + 2} →`
          }</span>
        </button>
      </div>` : ''}
    </form>
  `;
}

export function renderMatchTab() {
  const week = getActiveWeek();
  const summaryBadgesEl = document.getElementById('match-week-summary-badges');
  const pillsContainer = document.getElementById('match-pills-container');
  const boardContainer = document.getElementById('active-match-board-container');
  const totalPillEl = document.getElementById('match-total-pill');

  const nameInput = document.getElementById('match-liga-name-input');
  const dateInput = document.getElementById('match-liga-date-input');
  const venueInput = document.getElementById('match-liga-venue-input');
  if (nameInput && document.activeElement !== nameInput) nameInput.value = week ? (week.name || '') : '';
  if (dateInput && document.activeElement !== dateInput) dateInput.value = week ? (week.date || '') : '';
  if (venueInput && document.activeElement !== venueInput) venueInput.value = week ? (week.venue || '') : '';

  if (!week) return;

  const totalMatches = week.matches.length;
  const playedMatches = week.matches.filter((m) => m.played).length;
  const upcomingMatches = totalMatches - playedMatches;

  if (summaryBadgesEl) {
    summaryBadgesEl.innerHTML = `
      <span class="px-2.5 py-1 rounded-lg bg-kpr-elevated border border-kpr-border text-zinc-300 font-bold">
        <i class="fa-regular fa-calendar text-pink-400 mr-1"></i>${escapeHtml(week.date || 'Tanggal belum diatur')}
      </span>
      <span class="px-2.5 py-1 rounded-lg bg-kpr-elevated border border-kpr-border text-zinc-300 font-bold">
        <i class="fa-solid fa-location-dot text-pink-400 mr-1"></i>${escapeHtml(week.venue || 'Venue belum diatur')}
      </span>
      <span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-extrabold">
        ${playedMatches} Selesai / ${totalMatches} Match
      </span>
      ${isSuperAdmin() ? `
        <button type="button" onclick="toggleWeekMatchesLock('${week.id}')" class="px-3 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1.5 transition ${
          week.locked
            ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/45'
            : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/40'
        }" title="${week.locked ? 'Klik untuk membuka kunci semua match pekan ini (Dr Doom)' : 'Klik untuk mengunci semua match pekan ini agar Avengers tidak bisa mengedit'}">
          <i class="fa-solid ${week.locked ? 'fa-lock' : 'fa-lock-open'}"></i>
          <span>${week.locked ? 'Semua Match Terkunci (Dr Doom)' : 'Lock Semua Match'}</span>
        </button>
      ` : (week.locked ? `
        <span class="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 font-extrabold flex items-center gap-1.5">
          <i class="fa-solid fa-lock"></i>
          <span>Terkunci (Dr Doom)</span>
        </span>
      ` : '')}
    `;
  }

  if (totalPillEl) {
    totalPillEl.textContent = `${totalMatches} Match (${playedMatches} Selesai • ${upcomingMatches} Jadwal)`;
  }

  // Render bar Upload Poster Jadwal Match (khusus Admin & Super Admin) agar langsung tampil di News
  const posterBarEl = document.getElementById('match-schedule-poster-bar');
  if (posterBarEl) {
    if (!canManageLeague()) {
      posterBarEl.classList.add('hidden');
    } else {
      posterBarEl.classList.remove('hidden');
      const hasPoster = Boolean(week.schedulePoster);
      posterBarEl.innerHTML = `
        <div class="rounded-xl bg-kpr-elevated/80 border border-pink-500/25 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            ${hasPoster
              ? `<img src="${week.schedulePoster}" alt="Poster Jadwal" class="w-12 h-12 rounded-lg object-cover border border-white/15 shrink-0 bg-zinc-950" />`
              : `<div class="w-11 h-11 sm:w-12 sm:h-12 rounded-lg bg-zinc-900 border border-dashed border-pink-500/40 flex items-center justify-center text-pink-400 shrink-0"><i class="fa-regular fa-image text-base sm:text-lg"></i></div>`
            }
            <div class="min-w-0 flex-1">
              <div class="text-xs font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                <span>Poster Jadwal Match (Tampil di News)</span>
                ${hasPoster ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9.5px] font-black whitespace-nowrap">TERPASANG</span>` : ''}
              </div>
              <p class="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">Upload poster jadwal pertandingan pekan ini — otomatis tampil berdampingan dengan artikel Pre-Match di halaman <strong>News</strong>.</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 sm:shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/[0.06]">
            <button type="button" onclick="triggerWeekSchedulePosterUpload()" class="flex-1 sm:flex-initial justify-center px-3 py-2 sm:py-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-[11px] font-extrabold flex items-center gap-1.5 transition whitespace-nowrap">
              <i class="fa-solid fa-cloud-arrow-up"></i>
              <span>${hasPoster ? 'Ganti Poster' : 'Upload Poster'}</span>
            </button>
            ${hasPoster ? `
              <button type="button" onclick="removeWeekSchedulePoster()" class="w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-700/50 text-rose-300 text-[11px] font-bold flex items-center justify-center transition" title="Hapus poster jadwal">
                <i class="fa-solid fa-trash"></i>
              </button>
            ` : ''}
            <button type="button" onclick="switchTab('news')" class="px-3 py-2 sm:py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold transition whitespace-nowrap">
              Lihat di News →
            </button>
          </div>
        </div>
      `;
    }
  }

  document.querySelectorAll('.match-status-filter-btn').forEach((btn) => {
    const f = btn.getAttribute('data-mfilter');
    if (f === store.matchStatusFilter) {
      btn.className = 'match-status-filter-btn px-2.5 py-1 rounded-lg transition bg-pink-600 text-white';
    } else {
      btn.className = 'match-status-filter-btn px-2.5 py-1 rounded-lg transition text-zinc-400 hover:text-white';
    }
  });

  if (totalMatches === 0) {
    pillsContainer.innerHTML = `
      <div class="col-span-full py-5 text-center text-xs text-zinc-400 bg-kpr-elevated/40 rounded-xl border border-dashed border-kpr-border">
        Belum ada pertandingan di <strong class="text-white">${escapeHtml(week.name)}</strong>.
        ${canManageLeague() ? 'Klik <strong class="text-emerald-400">Setting / Input 12 Match</strong> untuk membuat 12 jadwal pertandingan sekaligus.' : ''}
      </div>
    `;
    boardContainer.innerHTML = `
      <div class="bg-kpr-card rounded-2xl border border-dashed border-kpr-border p-10 text-center space-y-3">
        <div class="w-14 h-14 rounded-2xl bg-pink-500/15 text-pink-400 flex items-center justify-center mx-auto text-xl">
          <i class="fa-solid fa-futbol"></i>
        </div>
        <h3 class="text-base font-extrabold text-white">Jadwal Pertandingan Pekan Ini Kosong</h3>
        <p class="text-xs text-zinc-400 max-w-md mx-auto">
          ${canManageLeague() ? 'Buat 12 match sekaligus untuk liga pekanan ini agar Papan Formasi dan Statistik siap diisi.' : 'Menunggu Admin membuat jadwal pertandingan untuk pekan ini.'}
        </p>
        ${canManageLeague() ? `
        <div class="flex items-center justify-center gap-2 pt-1">
          <button onclick="openBatchMatchModal()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold">
            <i class="fa-solid fa-layer-group mr-1.5"></i>Setting 12 Match Sekarang
          </button>
          <button onclick="openAddMatchModal()" class="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold">
            + 1 Match
          </button>
        </div>` : ''}
      </div>
    `;
    return;
  }

  if (!week.matches.some((m) => m.id === store.appState.activeMatchId)) {
    store.appState.activeMatchId = week.matches[0].id;
  }

  const filteredMatches = week.matches
    .map((m, originalIdx) => ({ m, originalIdx }))
    .filter(({ m }) => {
      if (store.matchStatusFilter === 'PLAYED') return Boolean(m.played);
      if (store.matchStatusFilter === 'UPCOMING') return !m.played;
      return true;
    });

  if (filteredMatches.length === 0) {
    pillsContainer.innerHTML = `<div class="col-span-full py-4 text-center text-xs text-zinc-400">Tidak ada match pada filter status ini.</div>`;
  } else {
    pillsContainer.innerHTML = filteredMatches.map(({ m, originalIdx }) => {
      const ht = getTeamById(week, m.homeTeamId);
      const at = getTeamById(week, m.awayTeamId);
      const { scores } = evaluateMatchRatingsAndMOTM(m, week);
      const isSelected = m.id === store.appState.activeMatchId;
      return `
        <button data-match-pill="${m.id}" onclick="selectMatch('${m.id}')" class="text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
          isSelected
            ? 'bg-pink-600/20 border-pink-500 text-white shadow-md shadow-pink-600/15'
            : 'bg-kpr-elevated/70 border-kpr-border text-zinc-300 hover:border-zinc-600'
        }">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 mb-1">
              <span class="px-2 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider ${isSelected ? 'bg-pink-600 text-white' : 'bg-zinc-800 text-zinc-300'}">
                #${originalIdx + 1}
              </span>
              <span class="px-1.5 py-0.2 rounded text-[9px] font-extrabold ${m.played ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}">
                ${m.played ? 'FT' : 'JADWAL'}
              </span>
              ${isSelected ? '<span class="px-1.5 py-0.2 rounded text-[9px] font-black bg-pink-500/25 text-pink-300">AKTIF</span>' : ''}
            </div>
            <div class="text-xs font-extrabold truncate flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${ht.color};"></span>
              <span class="truncate">${escapeHtml(ht.name)}</span>
              <span class="text-zinc-500 text-[10px]">vs</span>
              <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${at.color};"></span>
              <span class="truncate">${escapeHtml(at.name)}</span>
            </div>
          </div>
          <div class="px-2 py-1 rounded-lg bg-black/50 border border-white/10 text-xs font-black text-white shrink-0">
            ${scores.homeScore} : ${scores.awayScore}
          </div>
        </button>
      `;
    }).join('');
  }

  const activeMatchIdx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
  const match = week.matches[activeMatchIdx >= 0 ? activeMatchIdx : 0];
  const homeTeam = getTeamById(week, match.homeTeamId);
  const awayTeam = getTeamById(week, match.awayTeamId);
  const { scores, ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(match, week);
  const motmPlayer = motm ? getPlayerById(motm.playerId) : null;
  const motmTeam = motm ? (motm.side === 'home' ? homeTeam : awayTeam) : null;
  const allowScoreEdit = canEditMatch(match, week);
  const allowMatchManage = canManageMatch(match, week);
  const isLocked = Boolean(week.locked) || Boolean(match.locked);

  boardContainer.innerHTML = `
    <div class="bg-kpr-card rounded-2xl border border-kpr-border overflow-hidden shadow-xl">
      <!-- Scoreboard Header -->
      <div id="match-score-section" class="bg-gradient-to-r from-zinc-900 via-kpr-elevated to-zinc-900 p-4 sm:p-6 border-b border-kpr-border space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <div class="inline-flex items-center bg-zinc-900 border border-kpr-border rounded-xl p-0.5">
              <button type="button" onclick="stepActiveMatch(-1)" class="w-8 h-8 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center text-xs transition" title="Match Sebelumnya">
                <i class="fa-solid fa-chevron-left"></i>
              </button>
              <span class="px-2.5 text-[11px] font-black uppercase tracking-wider text-pink-400">
                ${escapeHtml(week.name)} • Match #${activeMatchIdx + 1} / ${totalMatches}
              </span>
              <button type="button" onclick="stepActiveMatch(1)" class="w-8 h-8 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center text-xs transition" title="Match Berikutnya">
                <i class="fa-solid fa-chevron-right"></i>
              </button>
            </div>

            ${allowScoreEdit ? `
            <button onclick="toggleMatchPlayed('${match.id}')" class="px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition ${
              match.played
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
            }">
              <i class="fa-solid ${match.played ? 'fa-circle-check' : 'fa-clock'}"></i>
              <span>${match.played ? 'Match Selesai (Masuk Rekap)' : 'Belum Selesai (Klik untuk Selesaikan)'}</span>
            </button>` : `
            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 ${
              match.played
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-zinc-800 text-zinc-400 border border-kpr-border'
            }">
              <i class="fa-solid ${match.played ? 'fa-circle-check' : 'fa-clock'}"></i>
              <span>${match.played ? 'FULL TIME' : 'BELUM MAIN'}</span>
            </span>`}
            ${isLocked ? `
            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1.5">
              <i class="fa-solid fa-lock"></i>
              <span>Terkunci (Dr Doom)</span>
            </span>` : ''}
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button onclick="shareMatchWhatsApp('${match.id}', true)" class="w-9 h-9 rounded-xl bg-green-600/20 hover:bg-green-600/30 border border-green-500/40 text-green-300 text-base flex items-center justify-center transition" title="Teruskan Rekap Skor Match ke WhatsApp" aria-label="Kirim ke WhatsApp">
              <i class="fa-brands fa-whatsapp"></i>
            </button>
            <button onclick="viewMatchInfografis('${match.id}')" class="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition">
              <i class="fa-solid fa-chart-pie"></i>
              <span>Statistic</span>
            </button>
            ${allowMatchManage ? `
            <button onclick="deleteMatch('${match.id}')" class="w-9 h-9 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/50 text-xs flex items-center justify-center transition" title="Hapus Match" aria-label="Hapus Match">
              <i class="fa-solid fa-trash-can"></i>
            </button>` : ''}
          </div>
        </div>

        <!-- Main Scoreline -->
        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-5 max-w-3xl mx-auto py-2">
          <div class="flex flex-col sm:flex-row items-center justify-end gap-1.5 sm:gap-2.5 text-center sm:text-right min-w-0">
            <div class="min-w-0">
              <div class="text-xs sm:text-lg font-black text-white leading-tight truncate">${escapeHtml(homeTeam.name)}</div>
              <div class="text-[10px] sm:text-[11px] text-zinc-400 mt-0.5 flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-1 leading-tight">
                <span class="whitespace-nowrap">${ratedHome.length} Pemain</span>
                <span class="hidden sm:inline">•</span>
                ${allowMatchManage
                  ? `<button type="button" onclick="toggleCleanSheetOverride('${match.id}', 'home')" class="whitespace-nowrap font-bold ${scores.homeCS ? 'text-emerald-400 hover:text-emerald-300' : 'text-zinc-400 hover:text-white'} underline decoration-dotted underline-offset-2 transition" title="Klik untuk ubah status Clean Sheet ${escapeHtml(homeTeam.name)}">${scores.homeCS ? 'Clean Sheet' : `Kebobolan ${scores.awayScore}`}</button>`
                  : (scores.homeCS ? '<span class="text-emerald-400 font-bold whitespace-nowrap">Clean Sheet</span>' : `<span class="whitespace-nowrap">Kebobolan ${scores.awayScore}</span>`)}
              </div>
            </div>
            ${renderTeamCrestHTML(homeTeam, 'w-10 h-10 sm:w-11 sm:h-11 rounded-2xl shadow-lg shrink-0', 'text-xs sm:text-sm')}
          </div>

          <div class="flex flex-col items-center justify-center shrink-0">
            <div class="px-3.5 sm:px-6 py-2 sm:py-2.5 rounded-2xl bg-black/70 border border-white/10 flex items-center gap-2.5 sm:gap-4 shadow-inner whitespace-nowrap tabular-nums">
              <div class="flex flex-col items-center gap-1">
                <span class="text-2xl sm:text-4xl font-black text-white">${scores.homeScore}</span>
                ${allowMatchManage ? `
                  <div class="flex items-center gap-1">
                    <button type="button" onclick="adjustManualMatchScore('${match.id}', 'home', -1)" class="w-5 h-5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black flex items-center justify-center transition" title="Kurangi Skor Manual Home">-</button>
                    <button type="button" onclick="adjustManualMatchScore('${match.id}', 'home', 1)" class="w-5 h-5 rounded bg-zinc-800 hover:bg-pink-600 text-zinc-200 text-[10px] font-black flex items-center justify-center transition" title="Tambah Skor Manual Home">+</button>
                  </div>
                ` : ''}
              </div>
              <span class="text-sm sm:text-lg font-bold text-zinc-500">:</span>
              <div class="flex flex-col items-center gap-1">
                <span class="text-2xl sm:text-4xl font-black text-white">${scores.awayScore}</span>
                ${allowMatchManage ? `
                  <div class="flex items-center gap-1">
                    <button type="button" onclick="adjustManualMatchScore('${match.id}', 'away', -1)" class="w-5 h-5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-black flex items-center justify-center transition" title="Kurangi Skor Manual Away">-</button>
                    <button type="button" onclick="adjustManualMatchScore('${match.id}', 'away', 1)" class="w-5 h-5 rounded bg-zinc-800 hover:bg-pink-600 text-zinc-200 text-[10px] font-black flex items-center justify-center transition" title="Tambah Skor Manual Away">+</button>
                  </div>
                ` : ''}
              </div>
            </div>
            <div class="text-[9.5px] sm:text-[10px] text-zinc-500 mt-1.5 font-semibold text-center whitespace-nowrap flex items-center gap-1.5">
              ${(scores.isManualHome || scores.isManualAway)
                ? `<span class="text-amber-300 font-bold">Skor Manual Aktif</span>${allowMatchManage ? `<button type="button" onclick="resetManualMatchScore('${match.id}')" class="text-zinc-400 hover:text-white underline" title="Kembalikan ke hitungan otomatis Goal &amp; OG">Reset Otomatis</button>` : ''}`
                : `<span>Otomatis dari Goal &amp; OG</span>`
              }
            </div>
          </div>

          <div class="flex flex-col-reverse sm:flex-row items-center justify-start gap-1.5 sm:gap-2.5 text-center sm:text-left min-w-0">
            ${renderTeamCrestHTML(awayTeam, 'w-10 h-10 sm:w-11 sm:h-11 rounded-2xl shadow-lg shrink-0', 'text-xs sm:text-sm')}
            <div class="min-w-0">
              <div class="text-xs sm:text-lg font-black text-white leading-tight truncate">${escapeHtml(awayTeam.name)}</div>
              <div class="text-[10px] sm:text-[11px] text-zinc-400 mt-0.5 flex flex-col sm:flex-row sm:items-center sm:justify-start sm:gap-1 leading-tight">
                <span class="whitespace-nowrap">${ratedAway.length} Pemain</span>
                <span class="hidden sm:inline">•</span>
                ${allowMatchManage
                  ? `<button type="button" onclick="toggleCleanSheetOverride('${match.id}', 'away')" class="whitespace-nowrap font-bold ${scores.awayCS ? 'text-emerald-400 hover:text-emerald-300' : 'text-zinc-400 hover:text-white'} underline decoration-dotted underline-offset-2 transition" title="Klik untuk ubah status Clean Sheet ${escapeHtml(awayTeam.name)}">${scores.awayCS ? 'Clean Sheet' : `Kebobolan ${scores.homeScore}`}</button>`
                  : (scores.awayCS ? '<span class="text-emerald-400 font-bold whitespace-nowrap">Clean Sheet</span>' : `<span class="whitespace-nowrap">Kebobolan ${scores.homeScore}</span>`)}
              </div>
            </div>
          </div>
        </div>

        <!-- MOTM Banner -->
        ${motm && motmPlayer ? `
          <div onclick="openPlayerProfileModal('${motmPlayer.id}')" class="cursor-pointer max-w-2xl mx-auto rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/20 to-amber-500/15 border border-amber-400/40 px-4 py-3 flex items-center justify-between gap-3 motm-glow hover:border-amber-300 transition">
            <div class="flex items-center gap-3 min-w-0 flex-1">
              <div class="relative shrink-0">
                <img src="${getPlayerPhotoForTeam(motmPlayer, motmTeam, week, motm.pos) || buildAvatarDataUri(motmPlayer.name, motmTeam.color)}" alt="${escapeHtml(motmPlayer.name)}" class="w-11 h-11 rounded-full object-cover border-2 border-amber-400" />
                <span class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-400 text-black flex items-center justify-center text-[10px] font-black shadow">
                  <i class="fa-solid fa-crown"></i>
                </span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-[10px] font-black uppercase tracking-wider text-amber-300">MOTM</span>
                  <span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-black/40 text-zinc-200 whitespace-nowrap">${escapeHtml(motmTeam.name)}</span>
                </div>
                <div class="text-sm font-extrabold text-white truncate">${escapeHtml(motmPlayer.name)} <span class="text-xs font-normal text-zinc-300">(${motm.pos})</span></div>
              </div>
            </div>
            <div class="text-right shrink-0">
              <div class="text-lg sm:text-xl font-black text-amber-300 leading-none">${formatRatingComma(motm.rating)}</div>
              <div class="text-[10px] text-amber-200/80 font-semibold whitespace-nowrap mt-1">${motm.goals}G • ${motm.assists}A${motm.csEligible ? ' • CS' : ''}</div>
            </div>
          </div>
        ` : ''}

        <!-- Input Cepat Kejadian Match (Tanpa Scroll) & Ringkasan Kejadian -->
        ${allowScoreEdit ? renderQuickEventInputPanel(match, homeTeam, awayTeam, ratedHome, ratedAway, activeMatchIdx, totalMatches) : ''}
        ${renderQuickMatchEventsSummary(match, homeTeam, awayTeam, ratedHome, ratedAway, allowScoreEdit)}
      </div>

      <!-- Pengganti Board Formasi: Tabel Statistik Pemain Pekan Ini + Tabel Kebobolan Kiper -->
      <div id="match-stats-section" class="p-3 sm:p-5 space-y-5 bg-zinc-950/40">
        ${renderMatchWeekStatsSections(week, match, homeTeam, awayTeam)}
      </div>
    </div>
  `;
  applyMatchSubViewVisibility();
  bindTableScrollEndHints(boardContainer);
  document.dispatchEvent(new CustomEvent('kpr:sync-selects'));
}

function renderMatchWeekStatsSections(week, match, homeTeam, awayTeam) {
  const statsBundle = getMatchWeekFilteredStats(week, match);
  const { filterValue, filterLabel, sortBy, players, goalkeepers } = statsBundle;
  const perPage = 7;
  const totalPlayers = players.length;
  const totalPages = Math.max(1, Math.ceil(totalPlayers / perPage));
  const currentPage = Math.min(totalPages, Math.max(1, Number(store.matchStatsPage) || 1));
  store.matchStatsPage = currentPage;
  const startIdx = (currentPage - 1) * perPage;
  const visiblePlayers = players.slice(startIdx, startIdx + perPage);
  const showStart = totalPlayers === 0 ? 0 : startIdx + 1;
  const showEnd = Math.min(totalPlayers, startIdx + visiblePlayers.length);

  const teamOptionsHtml = [
    `<option value="ALL_WEEK" ${filterValue === 'ALL_WEEK' ? 'selected' : ''}>Semua Pemain Pekan Ini</option>`,
    `<option value="MATCH_TEAMS" ${filterValue === 'MATCH_TEAMS' ? 'selected' : ''}>Tim Match Ini (${escapeHtml(homeTeam.name)} &amp; ${escapeHtml(awayTeam.name)})</option>`,
    ...(week.teams || []).map(
      (t) => `<option value="${escapeHtml(t.id)}" ${String(filterValue) === String(t.id) ? 'selected' : ''}>Hanya ${escapeHtml(t.name)}</option>`
    )
  ].join('');

  return `
    <!-- Bagian 1: Tabel Statistik Akumulasi Pemain Pekan Ini -->
    <div class="bg-kpr-card rounded-2xl border border-kpr-border overflow-hidden shadow-lg">
      <div class="px-4 sm:px-5 py-3.5 border-b border-kpr-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div class="min-w-0">
          <h3 class="text-sm font-extrabold text-white flex items-center gap-2">
            <i class="fa-solid fa-chart-line text-pink-500"></i>
            <span class="truncate">Statistik Pemain — ${escapeHtml(week.name)}</span>
          </h3>
          <p class="text-[11px] text-zinc-400 mt-0.5">Filter: <strong class="text-zinc-200">${escapeHtml(filterLabel)}</strong> • Menang = 3 Poin • Imbang = 1 Poin${!match.played ? ' • Termasuk Match Aktif' : ''}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select id="match-stats-team-filter" onchange="setMatchStatsTeamFilter(this.value)" class="flex-1 sm:flex-initial min-w-0 bg-kpr-elevated border border-kpr-border text-white text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:border-pink-500 cursor-pointer">
            ${teamOptionsHtml}
          </select>
          <select id="match-stats-sort-by" onchange="setMatchStatsSortBy(this.value)" class="flex-1 sm:flex-initial min-w-0 bg-kpr-elevated border border-kpr-border text-white text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:border-pink-500 cursor-pointer">
            <option value="points" ${sortBy === 'points' ? 'selected' : ''}>Urut: Total Poin</option>
            <option value="avgRating" ${sortBy === 'avgRating' ? 'selected' : ''}>Urut: Rata-Rata Rating</option>
            <option value="goals" ${sortBy === 'goals' ? 'selected' : ''}>Urut: Top Skor (Goal)</option>
            <option value="assists" ${sortBy === 'assists' ? 'selected' : ''}>Urut: Top Assist</option>
            <option value="cleanSheets" ${sortBy === 'cleanSheets' ? 'selected' : ''}>Urut: Clean Sheet</option>
            <option value="motm" ${sortBy === 'motm' ? 'selected' : ''}>Urut: MOTM</option>
          </select>
          <div class="flex items-center gap-1.5 shrink-0">
            <button id="btn-preview-match-players-png" type="button" onclick="previewMatchPlayersTablePNG()" class="w-9 h-9 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 text-xs flex items-center justify-center transition disabled:opacity-60" title="Preview PNG Statistik Pemain" aria-label="Preview PNG Statistik Pemain">
              <i class="fa-solid fa-eye"></i>
            </button>
            <button id="btn-download-match-players-png" type="button" onclick="downloadMatchPlayersTablePNG()" class="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 text-xs flex items-center justify-center transition disabled:opacity-60" title="Unduh Statistik Pemain (PNG)" aria-label="Unduh Statistik Pemain PNG">
              <i class="fa-solid fa-download"></i>
            </button>
            <button id="btn-share-match-players-wa" type="button" onclick="shareMatchPlayersTableToWA()" class="w-9 h-9 rounded-xl bg-green-500/15 hover:bg-green-500/25 border border-green-400/35 text-green-300 text-sm flex items-center justify-center transition disabled:opacity-60" title="Kirim Gambar Statistik Pemain ke WhatsApp" aria-label="Kirim ke WhatsApp">
              <i class="fa-brands fa-whatsapp"></i>
            </button>
          </div>
        </div>
      </div>

      <div class="relative" data-scroll-hint-wrap>
        <div class="overflow-x-auto" data-scroll-hint-scroller>
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="bg-[#202024] text-zinc-300 uppercase text-[10px] sm:text-[10.5px] font-extrabold tracking-wider border-b border-kpr-border">
                <th class="sticky left-0 z-30 bg-[#202024] py-3 px-3 min-w-[148px] max-w-[175px] sm:max-w-none border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">Pemain</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap">Main</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-emerald-400">Menang</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap">Seri</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-rose-400">Kalah</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-emerald-300">Goal</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-sky-400">Assist</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-teal-300">CS</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap">KK/KM</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-amber-400">MOTM</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap text-sky-300">Rating</th>
                <th class="py-3 px-3.5 text-center whitespace-nowrap text-pink-400">Total Poin</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-kpr-border/60">
              ${visiblePlayers.length === 0 ? `
                <tr><td colspan="12" class="py-6 text-center text-zinc-500">Belum ada catatan statistik pemain untuk filter ini.</td></tr>
              ` : visiblePlayers.map((rec) => `
                <tr onclick="openPlayerProfileModal('${rec.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil &amp; Statistik Karier">
                  <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-2.5 px-3 border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
                    <div class="flex items-center gap-2 min-w-0 max-w-[140px] sm:max-w-[220px]">
                      <img src="${getPlayerPhotoForTeam(rec.player, { name: rec.weekTeamName, color: rec.weekTeamColor }, week, rec.primaryPos) || buildAvatarDataUri(rec.player.name, rec.weekTeamColor)}" alt="${escapeHtml(rec.player.name)}" class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 border border-white/10" />
                      <div class="min-w-0">
                        <div class="font-extrabold text-white hover:text-pink-400 truncate">${escapeHtml(rec.player.name)}</div>
                        <div class="text-[10px] text-zinc-400 flex items-center gap-1 truncate">
                          <span class="font-bold text-zinc-300 shrink-0">${escapeHtml(rec.primaryPos)}</span>
                          ${rec.weekTeamName ? `<span>•</span><span class="inline-flex items-center gap-1 truncate"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color:${rec.weekTeamColor};"></span><span class="truncate">${escapeHtml(rec.weekTeamName)}</span></span>` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                <td class="py-2.5 px-2.5 text-center font-bold text-zinc-300 tabular-nums">${rec.matches}</td>
                <td class="py-2.5 px-2 text-center font-extrabold text-emerald-400 tabular-nums">${rec.wins}</td>
                <td class="py-2.5 px-2 text-center font-bold text-zinc-400 tabular-nums">${rec.draws}</td>
                <td class="py-2.5 px-2 text-center font-bold text-rose-400 tabular-nums">${rec.losses}</td>
                <td class="py-2.5 px-2 text-center font-extrabold text-emerald-300 tabular-nums">${rec.goals}</td>
                <td class="py-2.5 px-2 text-center font-extrabold text-sky-400 tabular-nums">${rec.assists}</td>
                <td class="py-2.5 px-2 text-center font-bold text-teal-300 tabular-nums">${rec.cleanSheets}</td>
                <td class="py-2.5 px-2 text-center text-[11px] whitespace-nowrap">
                  <span class="text-yellow-400 font-bold">${rec.yellowCards}</span>/<span class="text-rose-400 font-bold">${rec.redCards}</span>
                  ${rec.ownGoals > 0 ? `<span class="text-rose-300 font-bold ml-0.5">(OG:${rec.ownGoals})</span>` : ''}
                </td>
                <td class="py-2.5 px-2 text-center font-black text-amber-400 tabular-nums">${rec.motmCount}</td>
                <td class="py-2.5 px-2 text-center">
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-black text-white tabular-nums" style="background-color:${getRatingBadgeHex(rec.avgRating)};">${formatRatingComma(rec.avgRating)}</span>
                </td>
                <td class="py-2.5 px-4 text-center font-black text-pink-400 text-sm tabular-nums">${rec.points}</td>
              </tr>
            `).join('')}
            </tbody>
          </table>
        </div>
        <button type="button" data-scroll-back-btn class="hidden absolute right-2.5 bottom-2.5 z-40 px-3 py-1.5 rounded-full bg-pink-600/95 hover:bg-pink-500 text-white text-[11px] font-extrabold shadow-lg border border-white/20 flex items-center gap-1.5 transition">
          <i class="fa-solid fa-arrow-left"></i>
          <span>Geser ke kiri</span>
        </button>
      </div>
      ${totalPlayers > 0 ? `
        <div class="px-4 py-3 border-t border-kpr-border bg-[#141418] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="text-[11px] text-zinc-400 font-semibold">
            Menampilkan <strong class="text-white tabular-nums">${showStart}–${showEnd}</strong> dari <strong class="text-white tabular-nums">${totalPlayers}</strong> pemain
          </span>
          <div class="flex items-center gap-2">
            <button type="button" onclick="stepMatchStatsPage(-1)" ${currentPage <= 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
              <i class="fa-solid fa-chevron-left text-[10px]"></i>
              <span>Back</span>
            </button>
            <span class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-extrabold text-pink-300 tabular-nums">
              ${currentPage} / ${totalPages}
            </span>
            <button type="button" onclick="stepMatchStatsPage(1)" ${currentPage >= totalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
              <span>Next</span>
              <i class="fa-solid fa-chevron-right text-[10px]"></i>
            </button>
          </div>
        </div>
      ` : ''}
    </div>

    <!-- Bagian 2: Tabel Kebobolan & Clean Sheet Kiper Pekan Ini -->
    <div class="bg-kpr-card rounded-2xl border border-kpr-border overflow-hidden shadow-lg">
      <div class="px-4 sm:px-5 py-3.5 border-b border-kpr-border flex flex-wrap items-center justify-between gap-2.5">
        <div class="min-w-0">
          <h3 class="text-sm font-extrabold text-white flex items-center gap-2">
            <i class="fa-solid fa-hand text-cyan-400"></i>
            <span>Tabel Kebobolan Kiper — ${escapeHtml(week.name)}</span>
          </h3>
          <p class="text-[11px] text-zinc-400 mt-0.5">Khusus catatan kebobolan &amp; clean sheet saat bermain sebagai posisi <strong>GK</strong> (${escapeHtml(filterLabel)})</p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button id="btn-preview-match-gk-png" type="button" onclick="previewMatchGoalkeepersTablePNG()" class="w-9 h-9 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 text-xs flex items-center justify-center transition disabled:opacity-60" title="Preview PNG Tabel Kebobolan Kiper" aria-label="Preview PNG Kebobolan Kiper">
            <i class="fa-solid fa-eye"></i>
          </button>
          <button id="btn-download-match-gk-png" type="button" onclick="downloadMatchGoalkeepersTablePNG()" class="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 text-xs flex items-center justify-center transition disabled:opacity-60" title="Unduh Tabel Kebobolan Kiper (PNG)" aria-label="Unduh Kebobolan Kiper PNG">
            <i class="fa-solid fa-download"></i>
          </button>
          <button id="btn-share-match-gk-wa" type="button" onclick="shareMatchGoalkeepersTableToWA()" class="w-9 h-9 rounded-xl bg-green-500/15 hover:bg-green-500/25 border border-green-400/35 text-green-300 text-sm flex items-center justify-center transition disabled:opacity-60" title="Kirim Gambar Tabel Kebobolan Kiper ke WhatsApp" aria-label="Kirim ke WhatsApp">
            <i class="fa-brands fa-whatsapp"></i>
          </button>
        </div>
      </div>

      <div class="relative" data-scroll-hint-wrap>
        <div class="overflow-x-auto" data-scroll-hint-scroller>
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="bg-[#202024] text-zinc-300 uppercase text-[10px] sm:text-[10.5px] font-extrabold tracking-wider border-b border-kpr-border">
                <th class="sticky left-0 z-30 bg-[#202024] py-3 px-3 min-w-[148px] max-w-[175px] sm:max-w-none border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">Kiper (GK)</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap">Main GK</th>
                <th class="py-3 px-2.5 text-center whitespace-nowrap">M-S-K</th>
                <th class="py-3 px-3 text-center whitespace-nowrap text-rose-400">Kebobolan</th>
                <th class="py-3 px-3 text-center whitespace-nowrap text-amber-300">Rata2/Laga</th>
                <th class="py-3 px-3 text-center whitespace-nowrap text-emerald-400">Clean Sheet</th>
                <th class="py-3 px-4 text-center whitespace-nowrap text-cyan-300">Avg Rating GK</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-kpr-border/60">
              ${goalkeepers.length === 0 ? `
                <tr><td colspan="7" class="py-6 text-center text-zinc-500">Belum ada pemain yang tercatat bermain sebagai Kiper (GK) untuk filter ini.</td></tr>
              ` : goalkeepers.map((gk) => `
                <tr onclick="openPlayerProfileModal('${gk.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil ${escapeHtml(gk.player.name)}">
                  <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-2.5 px-3 border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
                    <div class="flex items-center gap-2 min-w-0 max-w-[140px] sm:max-w-[220px]">
                      <img src="${getPlayerPhotoForTeam(gk.player, { name: gk.weekTeamName, color: gk.weekTeamColor }, week, 'GK') || buildAvatarDataUri(gk.player.name, gk.weekTeamColor)}" alt="${escapeHtml(gk.player.name)}" class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 border border-cyan-400/35" />
                      <div class="min-w-0">
                        <div class="font-extrabold text-white hover:text-cyan-300 truncate">${escapeHtml(gk.player.name)}</div>
                        <div class="text-[10px] text-zinc-400 flex items-center gap-1 truncate">
                          <span class="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 font-black text-[9px] shrink-0">GK</span>
                          ${gk.weekTeamName ? `<span class="inline-flex items-center gap-1 truncate"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color:${gk.weekTeamColor};"></span><span class="truncate">${escapeHtml(gk.weekTeamName)}</span></span>` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td class="py-2.5 px-2.5 text-center font-bold text-zinc-200 tabular-nums">${gk.gkMatches}</td>
                  <td class="py-2.5 px-2.5 text-center text-zinc-300 font-semibold whitespace-nowrap tabular-nums">${gk.gkWins}-${gk.gkDraws}-${gk.gkLosses}</td>
                  <td class="py-2.5 px-3 text-center font-black text-rose-400 text-sm tabular-nums">${gk.gkConceded}</td>
                  <td class="py-2.5 px-3 text-center font-bold text-amber-300 tabular-nums">${gk.gkAvgConceded.toFixed(2).replace('.', ',')}</td>
                  <td class="py-2.5 px-3 text-center font-black text-emerald-400 text-sm tabular-nums">${gk.gkCleanSheets}</td>
                  <td class="py-2.5 px-4 text-center">
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black text-white tabular-nums" style="background-color:${getRatingBadgeHex(gk.gkAvgRating)};">${formatRatingComma(gk.gkAvgRating)}</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <button type="button" data-scroll-back-btn class="hidden absolute right-2.5 bottom-2.5 z-40 px-3 py-1.5 rounded-full bg-cyan-600/95 hover:bg-cyan-500 text-white text-[11px] font-extrabold shadow-lg border border-white/20 flex items-center gap-1.5 transition">
          <i class="fa-solid fa-arrow-left"></i>
          <span>Geser ke kiri</span>
        </button>
      </div>
    </div>
  `;
}

export function setMatchSubView(view) {
  store.matchSubView = view || 'ALL';
  applyMatchSubViewVisibility();
}

function applyMatchSubViewVisibility() {
  const canSeeInfo = typeof canAccessFinance === 'function' ? canAccessFinance() : false;
  let view = store.matchSubView || 'ALL';
  if (view === 'LIGA' || (view === 'INFO' && !canSeeInfo)) {
    view = 'ALL';
    store.matchSubView = 'ALL';
  }
  const cardEl = document.getElementById('match-liga-meta-card');
  const pickerEl = document.getElementById('match-week-picker-panel');
  const summaryEl = document.getElementById('match-week-summary-row');
  const infoEl = document.getElementById('match-liga-meta-collapse');
  const navEl = document.getElementById('match-navigator-panel');
  const boardWrapEl = document.getElementById('active-match-board-container');
  const scoreEl = document.getElementById('match-score-section');
  const statsEl = document.getElementById('match-stats-section');

  const showCard = view === 'ALL' || (view === 'INFO' && canSeeInfo);
  if (cardEl) cardEl.classList.toggle('hidden', !showCard);
  if (pickerEl) pickerEl.classList.toggle('hidden', !(view === 'ALL' && canSeeInfo));
  if (summaryEl) summaryEl.classList.toggle('hidden', view !== 'ALL');
  if (infoEl) infoEl.classList.toggle('hidden', !(view === 'INFO' && canSeeInfo));
  if (navEl) navEl.classList.toggle('hidden', !(view === 'ALL' || view === 'MATCHES'));
  if (boardWrapEl) boardWrapEl.classList.toggle('hidden', !(view === 'ALL' || view === 'SCORE' || view === 'STATS'));
  if (scoreEl) scoreEl.classList.toggle('hidden', !(view === 'ALL' || view === 'SCORE'));
  if (statsEl) statsEl.classList.toggle('hidden', !(view === 'ALL' || view === 'STATS'));

  document.querySelectorAll('.match-subview-btn').forEach((btn) => {
    const active = btn.dataset.msubview === view;
    const isRestricted = btn.dataset.msubview === 'INFO';
    const restrictedCls = isRestricted ? (canSeeInfo ? ' admin-or-super-only' : ' admin-or-super-only hidden') : '';
    btn.className = `match-subview-btn shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition${restrictedCls} ${
      active
        ? 'bg-pink-600 text-white border-pink-400 shadow-md shadow-pink-600/25'
        : 'bg-kpr-elevated text-zinc-300 border-kpr-border hover:bg-zinc-800 hover:text-white'
    }`;
  });
}

export function selectMatch(matchId) {
  store.appState.activeMatchId = matchId;
  if (store.matchSubView === 'MATCHES') {
    store.matchSubView = 'SCORE';
  }
  saveState();
  renderMatchTab();
  const board = document.getElementById('active-match-board-container');
  if (board && typeof board.scrollIntoView === 'function') {
    board.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

export function toggleMatchLigaMetaPanel() {
  const panel = document.getElementById('match-liga-meta-collapse');
  const chev = document.getElementById('match-liga-meta-chevron');
  if (!panel) return;
  const isHidden = panel.classList.toggle('hidden');
  if (chev) chev.style.transform = isHidden ? '' : 'rotate(180deg)';
}

export function finishAndNextMatch(matchId) {
  const week = getActiveWeek();
  const matches = (week && Array.isArray(week.matches)) ? week.matches : [];
  const idx = matches.findIndex((m) => m.id === matchId);
  const match = idx >= 0 ? matches[idx] : null;
  if (!match) return;
  if (!canEditMatch(match, week)) {
    if ((week.locked || match.locked) && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  const wasPlayed = Boolean(match.played);
  if (!wasPlayed) {
    match.played = true;
  }
  let nextMatch = null;
  if (matches.length > 1) {
    nextMatch = matches.slice(idx + 1).find((m) => m && !m.played) || matches[(idx + 1) % matches.length];
    if (nextMatch) store.appState.activeMatchId = nextMatch.id;
  }
  saveState();
  renderMatchTab();
  if (nextMatch && nextMatch.id !== match.id) {
    const nextIdx = matches.findIndex((m) => m.id === nextMatch.id);
    showToast(`${wasPlayed ? 'Pindah' : `Match #${idx + 1} FT! Lanjut`} ke Match #${nextIdx + 1}`);
  } else if (!wasPlayed) {
    showToast(`Match #${idx + 1} ditandai Selesai (FT)!`);
  }
}

export function viewMatchInfografis(matchId) {
  store.appState.activeMatchId = matchId;
  store.infografisMode = 'match';
  store.infografisTemplate = 'pitch';
  saveState();
  if (typeof window.switchTab === 'function') window.switchTab('infografis');
}

export function updatePlayerMatchStat(matchId, side, playerId, field, delta) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canEditMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  const entry = match.lineups[side].find((x) => String(x.playerId) === String(playerId));
  if (!entry) return;
  const maxVal = field === 'redCards' ? 1 : field === 'yellowCards' ? 2 : 99;
  entry[field] = Math.min(maxVal, Math.max(0, (Number(entry[field]) || 0) + delta));
  if (delta < 0 && (field === 'goals' || field === 'assists') && Array.isArray(match.goalAssistLinks)) {
    const sPid = String(playerId);
    for (let idx = match.goalAssistLinks.length - 1; idx >= 0; idx--) {
      const link = match.goalAssistLinks[idx];
      if (!link || link.side !== side) continue;
      if ((field === 'goals' && String(link.scorerId) === sPid) || (field === 'assists' && String(link.assistId) === sPid)) {
        match.goalAssistLinks.splice(idx, 1);
        break;
      }
    }
  }
  saveState();
  renderMatchTab();
}

export function updatePlayerMatchPos(matchId, side, playerId, newPos) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  const entry = match.lineups[side].find((x) => String(x.playerId) === String(playerId));
  if (!entry) return;
  entry.pos = newPos;
  saveState();
  renderMatchTab();
}

export function removePlayerFromMatchLineup(matchId, side, playerId) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  const sPid = String(playerId);
  match.lineups[side] = match.lineups[side].filter((x) => String(x.playerId) !== sPid);
  if (side === 'home') {
    if (!Array.isArray(match.excludedHomeIds)) match.excludedHomeIds = [];
    if (!match.excludedHomeIds.includes(sPid)) match.excludedHomeIds.push(sPid);
  } else {
    if (!Array.isArray(match.excludedAwayIds)) match.excludedAwayIds = [];
    if (!match.excludedAwayIds.includes(sPid)) match.excludedAwayIds.push(sPid);
  }
  saveState();
  renderMatchTab();
}

export function addPlayerToMatchLineup(matchId, side) {
  const sel = document.getElementById(`add-lineup-sel-${side}`);
  if (!sel || !sel.value) return;
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  const sPid = String(sel.value);
  const teamId = side === 'home' ? match.homeTeamId : match.awayTeamId;
  const team = week.teams.find((t) => t.id === teamId);
  const master = getPlayerById(sPid);
  const isAlreadyInTeam = Boolean(team && Array.isArray(team.playerIds) && team.playerIds.some((id) => String(id) === sPid));
  const isHadir = Boolean(week.attendance && week.attendance[sPid] === 'HADIR');
  if (!isHadir && !isAlreadyInTeam) {
    showToast(`${master.name} belum tercatat Hadir pekan ini. Tandai Hadir di tab Tim & RSVP terlebih dahulu.`, 'error');
    renderMatchTab();
    return;
  }
  const defaultPos = (team && team.playerPositions && team.playerPositions[sPid]) || master.preferredPos || 'MID';

  if (side === 'home' && Array.isArray(match.excludedHomeIds)) {
    match.excludedHomeIds = match.excludedHomeIds.filter((id) => id !== sPid);
  }
  if (side === 'away' && Array.isArray(match.excludedAwayIds)) {
    match.excludedAwayIds = match.excludedAwayIds.filter((id) => id !== sPid);
  }

  if (team) {
    if (!Array.isArray(team.playerIds)) team.playerIds = [];
    if (!team.playerIds.some((id) => String(id) === sPid)) team.playerIds.push(sPid);
    if (!team.playerPositions) team.playerPositions = {};
    if (!team.playerPositions[sPid]) team.playerPositions[sPid] = defaultPos;
  }

  if (!match.lineups[side].some((x) => String(x.playerId) === sPid)) {
    match.lineups[side].push({
      playerId: sPid,
      pos: defaultPos,
      goals: 0,
      assists: 0,
      saves: 0,
      ownGoals: 0,
      yellowCards: 0,
      redCards: 0
    });
  }
  saveState();
  renderMatchTab();
}

export function adjustManualMatchScore(matchId, side, delta) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match, week)) {
    if (match && (match.locked || (week && week.locked)) && !isSuperAdmin()) {
      showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    }
    return;
  }
  const scores = getMatchEffectiveScores(match);
  if (side === 'home') {
    const cur = match.manualHomeScore !== null && match.manualHomeScore !== undefined ? Number(match.manualHomeScore) : scores.homeScore;
    match.manualHomeScore = Math.max(0, (Number(cur) || 0) + delta);
  } else {
    const cur = match.manualAwayScore !== null && match.manualAwayScore !== undefined ? Number(match.manualAwayScore) : scores.awayScore;
    match.manualAwayScore = Math.max(0, (Number(cur) || 0) + delta);
  }
  saveState();
  triggerRenderAll();
}

export function resetManualMatchScore(matchId) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match, week)) {
    if (match && (match.locked || (week && week.locked)) && !isSuperAdmin()) {
      showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    }
    return;
  }
  match.manualHomeScore = null;
  match.manualAwayScore = null;
  saveState();
  triggerRenderAll();
  showToast('Skor dikembalikan ke hitungan otomatis Goal & OG.');
}

export function toggleCleanSheetOverride(matchId, side) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  const scores = getMatchEffectiveScores(match);
  if (side === 'home') match.homeCleanSheetOverride = !scores.homeCS;
  else match.awayCleanSheetOverride = !scores.awayCS;
  saveState();
  renderMatchTab();
}

export function toggleMatchPlayed(matchId) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canEditMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  match.played = !match.played;
  if (!match.played) match.locked = false;
  saveState();
  renderMatchTab();
  showToast(match.played ? 'Match ditandai Selesai & masuk statistik!' : 'Status match diubah menjadi Belum Selesai.');
}

export function openAddMatchModal() {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (week && week.locked && !isSuperAdmin()) {
    showToast('Semua match pekan ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  if (!week || week.teams.length < 1) {
    showToast('Minimal harus ada 1 tim di pekan ini untuk membuat match.', 'error');
    return;
  }
  const optionsHtml = week.teams.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  document.getElementById('match-home-team-select').innerHTML = optionsHtml;
  const awaySel = document.getElementById('match-away-team-select');
  awaySel.innerHTML = optionsHtml + `<option value="__SPARING_CUSTOM__">➕ Ketik Nama Tim Lawan (Sparing)...</option>`;
  if (week.teams.length >= 2) {
    awaySel.selectedIndex = 1;
  } else {
    awaySel.value = '__SPARING_CUSTOM__';
  }
  const customInput = document.getElementById('match-away-custom-name');
  if (customInput) customInput.value = '';
  toggleCustomAwayTeamInput();
  openModal('modal-add-match');
}

export function toggleCustomAwayTeamInput() {
  const awaySel = document.getElementById('match-away-team-select');
  const wrap = document.getElementById('match-away-custom-wrap');
  if (!awaySel || !wrap) return;
  if (awaySel.value === '__SPARING_CUSTOM__') {
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }
}

export function handleCreateMatch(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const homeTeamId = document.getElementById('match-home-team-select').value;
  let awayTeamId = document.getElementById('match-away-team-select').value;
  if (awayTeamId === '__SPARING_CUSTOM__') {
    const customName = (document.getElementById('match-away-custom-name')?.value || '').trim();
    if (!customName) {
      showToast('Masukkan nama Tim Lawan (Sparing).', 'error');
      return;
    }
    const existing = (week.teams || []).find((t) => String(t.name || '').trim().toLowerCase() === customName.toLowerCase());
    if (existing) {
      awayTeamId = existing.id;
    } else {
      const newTeamId = `${week.id}_sp_${Date.now()}`;
      week.teams.push({
        id: newTeamId,
        name: customName,
        color: '#64748b',
        logo: '',
        playerIds: [],
        playerPositions: {}
      });
      awayTeamId = newTeamId;
    }
  }
  if (homeTeamId === awayTeamId) {
    showToast('Tim Home dan Tim Away tidak boleh sama!', 'error');
    return;
  }
  const homeTeam = getTeamById(week, homeTeamId);
  const awayTeam = getTeamById(week, awayTeamId);
  const newMatchId = `${week.id}_m_${Date.now()}`;

  const buildLineup = (team) => {
    const posMap = team.playerPositions || {};
    return team.playerIds.map((pid) => ({
      playerId: String(pid),
      pos: posMap[pid] || 'MID',
      goals: 0,
      assists: 0,
      saves: 0,
      ownGoals: 0,
      yellowCards: 0,
      redCards: 0
    }));
  };

  week.matches.push({
    id: newMatchId,
    title: `Match #${week.matches.length + 1}`,
    homeTeamId,
    awayTeamId,
    played: true,
    homeCleanSheetOverride: null,
    awayCleanSheetOverride: null,
    lineups: {
      home: buildLineup(homeTeam),
      away: buildLineup(awayTeam)
    }
  });

  store.appState.activeMatchId = newMatchId;
  saveState();
  closeModal('modal-add-match');
  renderMatchTab();
  showToast('Match baru berhasil dibuat!');
}

export function openBatchMatchModal() {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (week && week.locked && !isSuperAdmin()) {
    showToast('Semua match pekan ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  if (!week || week.teams.length < 2) {
    showToast('Minimal harus ada 2 tim di pekan ini.', 'error');
    return;
  }
  document.getElementById('batch-modal-week-name').textContent = week.name;
  const optionsHtml = week.teams.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  document.getElementById('batch-team-a-select').innerHTML = optionsHtml;
  document.getElementById('batch-team-b-select').innerHTML = optionsHtml;
  if (week.teams.length >= 2) document.getElementById('batch-team-b-select').selectedIndex = 1;
  document.getElementById('batch-match-count').value = 12;
  document.getElementById('batch-match-mode').value = 'ROTATE';
  toggleBatchPairBox();
  resetManual12Rows();
  switchBatchSetupMode('AUTO');
  openModal('modal-batch-match');
}

export function switchBatchSetupMode(mode) {
  document.getElementById('batch-setup-type').value = mode;
  const autoBtn = document.getElementById('batch-tab-auto-btn');
  const manualBtn = document.getElementById('batch-tab-manual-btn');
  const autoPanel = document.getElementById('batch-auto-panel');
  const manualPanel = document.getElementById('batch-manual-panel');

  if (mode === 'AUTO') {
    autoBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-extrabold transition bg-emerald-600 text-white';
    manualBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-extrabold transition text-zinc-400 hover:text-white';
    autoPanel.classList.remove('hidden');
    manualPanel.classList.add('hidden');
  } else {
    manualBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-extrabold transition bg-pink-600 text-white';
    autoBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-extrabold transition text-zinc-400 hover:text-white';
    manualPanel.classList.remove('hidden');
    autoPanel.classList.add('hidden');
  }
}

export function resetManual12Rows() {
  const container = document.getElementById('batch-manual-rows-container');
  if (!container) return;
  container.innerHTML = '';
  for (let i = 0; i < 12; i++) appendManualMatchRow(i);
}

export function appendManualMatchRow(indexOverride = null) {
  const week = getActiveWeek();
  const container = document.getElementById('batch-manual-rows-container');
  if (!week || !container) return;

  const rowIdx = indexOverride !== null ? indexOverride : container.children.length;
  const teams = week.teams;
  const defaultHomeIdx = rowIdx % teams.length;
  const defaultAwayIdx = (rowIdx + 1) % teams.length;

  const buildOptions = (selectedIdx) =>
    teams.map((t, idx) => `<option value="${t.id}" ${idx === selectedIdx ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('');

  const rowEl = document.createElement('div');
  rowEl.className = 'manual-match-row grid grid-cols-12 items-center gap-2 bg-kpr-elevated/80 border border-kpr-border rounded-xl px-2.5 py-2';
  rowEl.innerHTML = `
    <span class="col-span-2 text-[11px] font-black text-pink-400">Match #${rowIdx + 1}</span>
    <select class="manual-home-sel col-span-4 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs font-bold text-white">
      ${buildOptions(defaultHomeIdx)}
    </select>
    <span class="col-span-1 text-center text-[10px] font-black text-zinc-500">VS</span>
    <select class="manual-away-sel col-span-4 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs font-bold text-white">
      ${buildOptions(defaultAwayIdx)}
    </select>
    <button type="button" onclick="this.parentElement.remove()" class="col-span-1 text-zinc-500 hover:text-rose-400 text-xs text-center" title="Hapus Baris">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;
  container.appendChild(rowEl);
}

export function setBatchCountPreset(count) {
  document.getElementById('batch-match-count').value = count;
}

export function toggleBatchPairBox() {
  const mode = document.getElementById('batch-match-mode').value;
  const box = document.getElementById('batch-specific-pair-box');
  if (mode === 'PAIR') box.classList.remove('hidden');
  else box.classList.add('hidden');
}

export function handleCreateBatchMatches(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week || week.teams.length < 2) return;

  const setupType = document.getElementById('batch-setup-type').value;
  const replaceOld = document.getElementById('batch-replace-existing').checked;
  const markPlayed = document.getElementById('batch-mark-played').checked;

  const buildLineup = (team) => {
    const posMap = team.playerPositions || {};
    return team.playerIds.map((pid) => ({
      playerId: String(pid),
      pos: posMap[pid] || 'MID',
      goals: 0,
      assists: 0,
      saves: 0,
      ownGoals: 0,
      yellowCards: 0,
      redCards: 0
    }));
  };

  let matchPairs = [];

  if (setupType === 'MANUAL') {
    const rows = document.querySelectorAll('.manual-match-row');
    if (rows.length === 0) {
      showToast('Tambahkan minimal 1 baris match.', 'error');
      return;
    }
    rows.forEach((row) => {
      const hId = row.querySelector('.manual-home-sel').value;
      const aId = row.querySelector('.manual-away-sel').value;
      if (hId && aId && hId !== aId) matchPairs.push([hId, aId]);
    });
    if (matchPairs.length === 0) {
      showToast('Tim Home dan Away pada daftar match tidak boleh sama!', 'error');
      return;
    }
  } else {
    const count = Math.min(50, Math.max(1, parseInt(document.getElementById('batch-match-count').value, 10) || 12));
    const mode = document.getElementById('batch-match-mode').value;
    const basePairs = [];

    if (mode === 'PAIR') {
      const tA = document.getElementById('batch-team-a-select').value;
      const tB = document.getElementById('batch-team-b-select').value;
      if (tA === tB) {
        showToast('Tim A dan Tim B tidak boleh sama!', 'error');
        return;
      }
      basePairs.push([tA, tB]);
    } else {
      for (let i = 0; i < week.teams.length; i++) {
        for (let j = i + 1; j < week.teams.length; j++) {
          basePairs.push([week.teams[i].id, week.teams[j].id]);
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const pair = basePairs[i % basePairs.length];
      const round = Math.floor(i / basePairs.length);
      const swap = round % 2 === 1;
      matchPairs.push(swap ? [pair[1], pair[0]] : [pair[0], pair[1]]);
    }
  }

  if (replaceOld) week.matches = [];

  const startNumber = week.matches.length + 1;
  const now = Date.now();

  matchPairs.forEach(([homeId, awayId], idx) => {
    const homeTeam = getTeamById(week, homeId);
    const awayTeam = getTeamById(week, awayId);
    week.matches.push({
      id: `${week.id}_m_${now}_${idx}`,
      title: `Match #${startNumber + idx}`,
      homeTeamId: homeId,
      awayTeamId: awayId,
      played: markPlayed,
      homeCleanSheetOverride: null,
      awayCleanSheetOverride: null,
      lineups: {
        home: buildLineup(homeTeam),
        away: buildLineup(awayTeam)
      }
    });
  });

  if (week.matches.length > 0) store.appState.activeMatchId = week.matches[0].id;

  saveState();
  closeModal('modal-batch-match');
  triggerRenderAll();
  showToast(`${matchPairs.length} Match berhasil disimpan untuk ${week.name}!`);
}

export function deleteMatch(matchId) {
  const week = getActiveWeek();
  const match = week && week.matches ? week.matches.find((m) => m.id === matchId) : null;
  if (!canManageMatch(match)) {
    if (match && match.locked && !isSuperAdmin()) showToast('Match ini sudah di-Lock oleh Dr Doom.', 'error');
    return;
  }
  openConfirmModal('Hapus Pertandingan?', 'Data gol, assist, dan rating pada match ini akan dihapus.', () => {
    week.matches = week.matches.filter((m) => m.id !== matchId);
    store.appState.activeMatchId = week.matches.length > 0 ? week.matches[0].id : '';
    saveState();
    renderMatchTab();
    showToast('Pertandingan dihapus.');
  });
}

function getWeightsTargetWeek() {
  const sel = document.getElementById('weight-week-select');
  const pickedId = sel ? String(sel.value || '') : '';
  const weeks = (store.appState && store.appState.weeks) || [];
  return weeks.find((w) => String(w.id) === pickedId) || getActiveWeek();
}

export function loadRatingWeightsForWeek(weekId) {
  const weeks = (store.appState && store.appState.weeks) || [];
  const targetWeek = weeks.find((w) => String(w.id) === String(weekId)) || getActiveWeek();
  const w = getWeekRatingWeights(targetWeek);
  const fallbackBase = w.base !== undefined ? w.base : 6.0;
  document.getElementById('weight-base-gk').value = w.baseGK !== undefined ? w.baseGK : fallbackBase;
  document.getElementById('weight-base-def').value = w.baseDEF !== undefined ? w.baseDEF : fallbackBase;
  document.getElementById('weight-base-mid').value = w.baseMID !== undefined ? w.baseMID : fallbackBase;
  document.getElementById('weight-base-fwd').value = w.baseFWD !== undefined ? w.baseFWD : fallbackBase;
  document.getElementById('weight-win-bonus').value = w.winBonus !== undefined ? w.winBonus : 0.5;
  document.getElementById('weight-goal').value = w.goal;
  document.getElementById('weight-assist').value = w.assist;
  document.getElementById('weight-cs-gk').value = w.csGK;
  document.getElementById('weight-cs-def').value = w.csDEF;
  document.getElementById('weight-cs-mid').value = w.csMID;
  document.getElementById('weight-own-goal').value = w.ownGoal !== undefined ? w.ownGoal : DEFAULT_RATING_WEIGHTS.ownGoal;
  document.getElementById('weight-yellow-card').value = w.yellowCard !== undefined ? w.yellowCard : DEFAULT_RATING_WEIGHTS.yellowCard;
  document.getElementById('weight-red-card').value = w.redCard !== undefined ? w.redCard : DEFAULT_RATING_WEIGHTS.redCard;
}

export function openRatingWeightsModal() {
  if (!canManageLeague()) return;
  const weeks = (store.appState && store.appState.weeks) || [];
  const activeWeek = getActiveWeek();
  const sel = document.getElementById('weight-week-select');
  if (sel) {
    sel.innerHTML = weeks
      .map((wk) => `<option value="${wk.id}" ${activeWeek && String(wk.id) === String(activeWeek.id) ? 'selected' : ''}>${escapeHtml(wk.name)}</option>`)
      .join('');
  }
  loadRatingWeightsForWeek(activeWeek ? activeWeek.id : '');
  document.dispatchEvent(new CustomEvent('kpr:sync-selects'));
  openModal('modal-rating-weights');
}

export function handleSaveRatingWeights(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const targetWeek = getWeightsTargetWeek();
  const newWeights = {
    baseGK: parseFloat(document.getElementById('weight-base-gk').value) || 6.0,
    baseDEF: parseFloat(document.getElementById('weight-base-def').value) || 6.0,
    baseMID: parseFloat(document.getElementById('weight-base-mid').value) || 6.0,
    baseFWD: parseFloat(document.getElementById('weight-base-fwd').value) || 6.0,
    winBonus: parseFloat(document.getElementById('weight-win-bonus').value) || 0,
    goal: parseFloat(document.getElementById('weight-goal').value) || 0,
    assist: parseFloat(document.getElementById('weight-assist').value) || 0,
    csGK: parseFloat(document.getElementById('weight-cs-gk').value) || 0,
    csDEF: parseFloat(document.getElementById('weight-cs-def').value) || 0,
    csMID: parseFloat(document.getElementById('weight-cs-mid').value) || 0,
    saveGK: 0,
    ownGoal: parseFloat(document.getElementById('weight-own-goal').value) || 0,
    yellowCard: parseFloat(document.getElementById('weight-yellow-card').value) || 0,
    redCard: parseFloat(document.getElementById('weight-red-card').value) || 0
  };
  if (targetWeek) {
    targetWeek.ratingWeights = newWeights;
  } else {
    store.appState.ratingWeights = newWeights;
  }
  saveState();
  closeModal('modal-rating-weights');
  triggerRenderAll();
  showToast(
    targetWeek
      ? `Bobot rating khusus "${targetWeek.name}" berhasil disimpan!`
      : 'Bobot perhitungan rating diperbarui!'
  );
}

export function resetDefaultRatingWeights() {
  if (!canManageLeague()) return;
  const targetWeek = getWeightsTargetWeek();
  if (targetWeek) {
    targetWeek.ratingWeights = { ...DEFAULT_RATING_WEIGHTS };
  } else {
    store.appState.ratingWeights = { ...DEFAULT_RATING_WEIGHTS };
  }
  saveState();
  loadRatingWeightsForWeek(targetWeek ? targetWeek.id : '');
  triggerRenderAll();
  showToast(
    targetWeek
      ? `Bobot rating "${targetWeek.name}" dikembalikan ke default.`
      : 'Bobot rating dikembalikan ke default.'
  );
}
