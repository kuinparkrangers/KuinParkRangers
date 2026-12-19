// =========================================================
// TAB 5: REKAP AKUMULASI LINTAS PEKAN (+ EXTRA STATS & WA)
// =========================================================

import { store, getActiveWeek, getPlayerPhotoForTeam } from '../state.js';
import { computeStandings, computePlayersStats, computeGoalkeeperStats, computePlayerPlacements } from '../rating.js?v=2.83';
import {
  buildAvatarDataUri,
  renderTeamCrestHTML,
  formatRatingComma,
  getRatingBadgeHex,
  escapeHtml,
  bindTableScrollEndHints,
  getWeekLeagueGroup,
  resolveRecapScopeWeeks
} from '../utils.js';

let lastRecapFilterKey = '';

export function stepRecapStatsPage(delta) {
  store.recapStatsPage = Math.max(1, (Number(store.recapStatsPage) || 1) + delta);
  renderRecapTab();
}

export function stepRecapGkPage(delta) {
  store.recapGkPage = Math.max(1, (Number(store.recapGkPage) || 1) + delta);
  renderRecapTab();
}

export function stepRecapPlacementsPage(delta) {
  store.recapPlacementsPage = Math.max(1, (Number(store.recapPlacementsPage) || 1) + delta);
  renderRecapTab();
}

export function renderRecapTab() {
  const weekFilterSel = document.getElementById('recap-week-filter');
  const currentVal = weekFilterSel.value || 'ALL';
  const weeks = store.appState.weeks || [];
  const groupCounts = new Map();
  weeks.forEach((w) => {
    const g = getWeekLeagueGroup(w);
    groupCounts.set(g, (groupCounts.get(g) || 0) + 1);
  });

  const groupOptionsHtml = Array.from(groupCounts.entries())
    .map(([g, cnt]) => {
      const val = `GROUP:${g}`;
      return `<option value="${escapeHtml(val)}" ${val === currentVal ? 'selected' : ''}>Liga ${escapeHtml(g)} (${cnt} Pekan)</option>`;
    })
    .join('');

  const weekOptionsHtml = weeks
    .map((w) => `<option value="${w.id}" ${w.id === currentVal ? 'selected' : ''}>Hanya ${escapeHtml(w.name)}</option>`)
    .join('');

  weekFilterSel.innerHTML = `<option value="ALL" ${currentVal === 'ALL' ? 'selected' : ''}>Semua Pekan (Akumulasi Total)</option>` +
    (groupOptionsHtml ? `<optgroup label="Filter per Bulan / Event">${groupOptionsHtml}</optgroup>` : '') +
    (weekOptionsHtml ? `<optgroup label="Filter per Pekan">${weekOptionsHtml}</optgroup>` : '');

  const scope = weekFilterSel.value;
  const sortBy = document.getElementById('recap-sort-by').value;
  const filterKey = `${scope}__${sortBy}`;
  if (lastRecapFilterKey && lastRecapFilterKey !== filterKey) {
    store.recapStatsPage = 1;
    store.recapGkPage = 1;
    store.recapPlacementsPage = 1;
  }
  lastRecapFilterKey = filterKey;
  const { targetWeeks, scopeLabel, isMultiWeek } = resolveRecapScopeWeeks(weeks, scope);

  document.getElementById('recap-standings-scope').textContent = scopeLabel;
  const gkScopeEl = document.getElementById('recap-gk-scope');
  if (gkScopeEl) gkScopeEl.textContent = scopeLabel;
  const plScopeEl = document.getElementById('recap-placements-scope');
  if (plScopeEl) plScopeEl.textContent = scopeLabel;

  let standingsList = computeStandings(targetWeeks);
  if (isMultiWeek) {
    standingsList = standingsList.filter((s) => s.p > 0);
  }

  document.getElementById('recap-standings-tbody').innerHTML = standingsList.length === 0
    ? `<tr><td colspan="10" class="py-6 text-center text-zinc-500">Belum ada data pertandingan selesai.</td></tr>`
    : standingsList.map((s, idx) => `
      <tr class="group hover:bg-white/[0.02]">
        <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#1f1f24] py-3 px-2.5 font-black text-zinc-400 whitespace-nowrap w-9 min-w-[36px]">${idx + 1}</td>
        <td class="sticky left-9 z-20 bg-[#18181b] group-hover:bg-[#1f1f24] py-3 px-3 border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
          <div class="flex items-center gap-2 min-w-0 max-w-[125px] sm:max-w-none">
            ${renderTeamCrestHTML(s, 'w-6 h-6 rounded-lg shrink-0', 'text-[9px]')}
            <span class="font-extrabold text-white truncate">${escapeHtml(s.name)}</span>
          </div>
        </td>
        <td class="py-3 px-3 text-center font-bold text-zinc-300">${s.p}</td>
        <td class="py-3 px-3 text-center text-emerald-400 font-bold">${s.w}</td>
        <td class="py-3 px-3 text-center text-zinc-400 font-bold">${s.d}</td>
        <td class="py-3 px-3 text-center text-rose-400 font-bold">${s.l}</td>
        <td class="py-3 px-3 text-center text-zinc-300">${s.gf}</td>
        <td class="py-3 px-3 text-center text-zinc-300">${s.ga}</td>
        <td class="py-3 px-3 text-center font-bold ${s.gf - s.ga >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${s.gf - s.ga > 0 ? '+' : ''}${s.gf - s.ga}</td>
        <td class="py-3 px-4 text-center font-black text-pink-400 text-sm">${s.pts}</td>
      </tr>
    `).join('');

  let statsList = computePlayersStats(targetWeeks);
  if (isMultiWeek) {
    statsList = statsList.filter((rec) => rec.matches > 0);
  }

  statsList.sort((a, b) => {
    if (sortBy === 'avgRating') return b.avgRating - a.avgRating || b.points - a.points;
    if (sortBy === 'goals') return b.goals - a.goals || b.assists - a.assists;
    if (sortBy === 'assists') return b.assists - a.assists || b.goals - a.goals;
    if (sortBy === 'cleanSheets') return b.cleanSheets - a.cleanSheets || b.avgRating - a.avgRating;
    if (sortBy === 'motm') return b.motmCount - a.motmCount || b.points - a.points;
    return b.points - a.points || b.avgRating - a.avgRating || b.goals - a.goals;
  });

  const topPoints = [...statsList].sort((a, b) => b.points - a.points || b.avgRating - a.avgRating)[0];
  const topScorer = [...statsList].sort((a, b) => b.goals - a.goals)[0];
  const topAssist = [...statsList].sort((a, b) => b.assists - a.assists)[0];
  const topMotm = [...statsList].sort((a, b) => b.motmCount - a.motmCount)[0];

  const highlightCards = [
    { title: 'MVP / Total Poin Tertinggi', icon: 'fa-star', color: 'text-pink-400', item: topPoints, val: topPoints ? `${topPoints.points} Poin (${topPoints.wins}M • ${topPoints.draws}S)` : '-' },
    { title: 'Top Skor (Golden Boot)', icon: 'fa-futbol', color: 'text-emerald-400', item: topScorer, val: topScorer ? `${topScorer.goals} Goal` : '-' },
    { title: 'Top Assist (Playmaker)', icon: 'fa-shoe-prints', color: 'text-sky-400', item: topAssist, val: topAssist ? `${topAssist.assists} Assist` : '-' },
    { title: 'Kolektor MOTM Terbanyak', icon: 'fa-crown', color: 'text-amber-400', item: topMotm, val: topMotm ? `${topMotm.motmCount}x MOTM` : '-' }
  ];

  const photoWeek = scope !== 'ALL' ? targetWeeks[0] : getActiveWeek();

  document.getElementById('recap-highlights-grid').innerHTML = highlightCards.map((c) => {
    const resolvedPhoto = c.item ? (getPlayerPhotoForTeam(c.item.player, null, photoWeek) || buildAvatarDataUri(c.item.player.name)) : buildAvatarDataUri('KP');
    return `
    <div ${c.item ? `onclick="openPlayerProfileModal('${c.item.player.id}')"` : ''} class="bg-kpr-card rounded-2xl border border-kpr-border hover:border-pink-500/40 p-4 flex items-center gap-3.5 ${c.item ? 'cursor-pointer' : ''} transition">
      <img src="${resolvedPhoto}" alt="Leader" class="w-12 h-12 rounded-full object-cover border border-white/15 shrink-0" />
      <div class="min-w-0">
        <div class="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
          <i class="fa-solid ${c.icon} ${c.color}"></i>
          <span class="truncate">${c.title}</span>
        </div>
        <div class="text-sm font-extrabold text-white truncate mt-0.5">${c.item ? escapeHtml(c.item.player.name) : '-'}</div>
        <div class="text-xs font-black ${c.color}">${c.val}</div>
      </div>
    </div>
  `;
  }).join('');

  const perPage = 7;
  const totalPlayers = statsList.length;
  const totalPages = Math.max(1, Math.ceil(totalPlayers / perPage));
  const currentPage = Math.min(totalPages, Math.max(1, Number(store.recapStatsPage) || 1));
  store.recapStatsPage = currentPage;
  const startIdx = (currentPage - 1) * perPage;
  const visibleStatsList = statsList.slice(startIdx, startIdx + perPage);
  const showStart = totalPlayers === 0 ? 0 : startIdx + 1;
  const showEnd = Math.min(totalPlayers, startIdx + visibleStatsList.length);

  const pagEl = document.getElementById('recap-players-pagination');
  if (pagEl) {
    if (totalPlayers === 0) {
      pagEl.className = 'hidden';
      pagEl.innerHTML = '';
    } else {
      pagEl.className = 'px-4 py-3 border-t border-kpr-border bg-[#141418] flex flex-wrap items-center justify-between gap-2 text-xs';
      pagEl.innerHTML = `
        <span class="text-[11px] text-zinc-400 font-semibold">
          Menampilkan <strong class="text-white tabular-nums">${showStart}–${showEnd}</strong> dari <strong class="text-white tabular-nums">${totalPlayers}</strong> pemain
        </span>
        <div class="flex items-center gap-2">
          <button type="button" onclick="stepRecapStatsPage(-1)" ${currentPage <= 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
            <i class="fa-solid fa-chevron-left text-[10px]"></i>
            <span>Back</span>
          </button>
          <span class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-extrabold text-pink-300 tabular-nums">
            ${currentPage} / ${totalPages}
          </span>
          <button type="button" onclick="stepRecapStatsPage(1)" ${currentPage >= totalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
            <span>Next</span>
            <i class="fa-solid fa-chevron-right text-[10px]"></i>
          </button>
        </div>
      `;
    }
  }

  document.getElementById('recap-players-tbody').innerHTML = visibleStatsList.length === 0
    ? `<tr><td colspan="12" class="py-6 text-center text-zinc-500">Belum ada pemain dengan catatan pertandingan selesai.</td></tr>`
    : visibleStatsList.map((rec) => {
      const playedRoles = ['GK', 'DEF', 'MID', 'FWD'].filter((pos) => rec.posCounts && rec.posCounts[pos] > 0);
      const roleSummary = playedRoles.length > 1 ? playedRoles.join('/') : rec.primaryPos;
      const pPhoto = getPlayerPhotoForTeam(rec.player, null, photoWeek, rec.primaryPos) || buildAvatarDataUri(rec.player.name);
      return `
      <tr onclick="openPlayerProfileModal('${rec.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil Pemain">
        <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-3 px-3 border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
          <div class="flex items-center gap-2 min-w-0 max-w-[140px] sm:max-w-[220px]">
            <img src="${pPhoto}" alt="${escapeHtml(rec.player.name)}" class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0" />
            <div class="min-w-0">
              <div class="font-extrabold text-white hover:text-pink-400 truncate">${escapeHtml(rec.player.name)}</div>
              <div class="text-[10px] text-zinc-400 truncate">${rec.player.number ? '#' + escapeHtml(rec.player.number) + ' • ' : ''}${escapeHtml(roleSummary)}</div>
            </div>
          </div>
        </td>
        <td class="py-3 px-2.5 text-center font-bold text-zinc-300">${rec.matches}</td>
        <td class="py-3 px-2 text-center font-extrabold text-emerald-400">${rec.wins}</td>
        <td class="py-3 px-2 text-center font-bold text-zinc-400">${rec.draws}</td>
        <td class="py-3 px-2 text-center font-bold text-rose-400">${rec.losses}</td>
        <td class="py-3 px-2 text-center font-extrabold text-emerald-300">${rec.goals}</td>
        <td class="py-3 px-2 text-center font-extrabold text-sky-400">${rec.assists}</td>
        <td class="py-3 px-2 text-center font-bold text-teal-300">${rec.cleanSheets}</td>
        <td class="py-3 px-2 text-center text-[11px]">
          <span class="text-yellow-400 font-bold">${rec.yellowCards}</span>/<span class="text-rose-400 font-bold">${rec.redCards}</span>
          ${rec.ownGoals > 0 ? `<span class="text-rose-300 font-bold ml-0.5">(OG:${rec.ownGoals})</span>` : ''}
        </td>
        <td class="py-3 px-2 text-center font-black text-amber-400">${rec.motmCount}</td>
        <td class="py-3 px-2 text-center">
          ${rec.matches > 0 ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-black text-white" style="background-color:${getRatingBadgeHex(rec.avgRating)};">${formatRatingComma(rec.avgRating)}</span>` : '<span class="text-zinc-500">-</span>'}
        </td>
        <td class="py-3 px-4 text-center font-black text-pink-400 text-sm">${rec.points}</td>
      </tr>
    `;
    }).join('');

  // Tabel Kebobolan & Clean Sheet Kiper (akurat per pekan saat bermain di posisi GK)
  const gkTbody = document.getElementById('recap-gk-tbody');
  if (gkTbody) {
    const gkList = computeGoalkeeperStats(targetWeeks);
    const gkTotal = gkList.length;
    const gkTotalPages = Math.max(1, Math.ceil(gkTotal / perPage));
    const gkPage = Math.min(gkTotalPages, Math.max(1, Number(store.recapGkPage) || 1));
    store.recapGkPage = gkPage;
    const gkStart = (gkPage - 1) * perPage;
    const visibleGkList = gkList.slice(gkStart, gkStart + perPage);
    const gkShowStart = gkTotal === 0 ? 0 : gkStart + 1;
    const gkShowEnd = Math.min(gkTotal, gkStart + visibleGkList.length);

    const gkPagEl = document.getElementById('recap-gk-pagination');
    if (gkPagEl) {
      if (gkTotal === 0) {
        gkPagEl.className = 'hidden';
        gkPagEl.innerHTML = '';
      } else {
        gkPagEl.className = 'px-4 py-3 border-t border-kpr-border bg-[#141418] flex flex-wrap items-center justify-between gap-2 text-xs';
        gkPagEl.innerHTML = `
          <span class="text-[11px] text-zinc-400 font-semibold">
            Menampilkan <strong class="text-white tabular-nums">${gkShowStart}–${gkShowEnd}</strong> dari <strong class="text-white tabular-nums">${gkTotal}</strong> kiper
          </span>
          <div class="flex items-center gap-2">
            <button type="button" onclick="stepRecapGkPage(-1)" ${gkPage <= 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
              <i class="fa-solid fa-chevron-left text-[10px]"></i>
              <span>Back</span>
            </button>
            <span class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-extrabold text-cyan-300 tabular-nums">
              ${gkPage} / ${gkTotalPages}
            </span>
            <button type="button" onclick="stepRecapGkPage(1)" ${gkPage >= gkTotalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
              <span>Next</span>
              <i class="fa-solid fa-chevron-right text-[10px]"></i>
            </button>
          </div>
        `;
      }
    }

    gkTbody.innerHTML = visibleGkList.length === 0
      ? `<tr><td colspan="7" class="py-6 text-center text-zinc-500">Belum ada pemain yang tercatat bermain sebagai Kiper (GK) pada cakupan ini.</td></tr>`
      : visibleGkList.map((gk) => `
        <tr onclick="openPlayerProfileModal('${gk.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil ${escapeHtml(gk.player.name)}">
          <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-3 px-3 border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
            <div class="flex items-center gap-2 min-w-0 max-w-[140px] sm:max-w-[220px]">
              <img src="${getPlayerPhotoForTeam(gk.player, null, photoWeek, 'GK') || buildAvatarDataUri(gk.player.name)}" alt="${escapeHtml(gk.player.name)}" class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 border border-cyan-400/35" />
              <div class="min-w-0">
                <div class="font-extrabold text-white hover:text-cyan-300 truncate">${escapeHtml(gk.player.name)}</div>
                <div class="text-[10px] text-zinc-400 flex items-center gap-1">
                  <span class="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 font-black text-[9px] shrink-0">GK</span>
                </div>
              </div>
            </div>
          </td>
          <td class="py-3 px-2.5 text-center font-bold text-zinc-200 tabular-nums">${gk.gkMatches}</td>
          <td class="py-3 px-2.5 text-center text-zinc-300 font-semibold whitespace-nowrap tabular-nums">${gk.gkWins}-${gk.gkDraws}-${gk.gkLosses}</td>
          <td class="py-3 px-3 text-center font-black text-rose-400 text-sm tabular-nums">${gk.gkConceded}</td>
          <td class="py-3 px-3 text-center font-bold text-amber-300 tabular-nums">${gk.gkAvgConceded.toFixed(2).replace('.', ',')}</td>
          <td class="py-3 px-3 text-center font-black text-emerald-400 text-sm tabular-nums">${gk.gkCleanSheets}</td>
          <td class="py-3 px-4 text-center">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black text-white tabular-nums" style="background-color:${getRatingBadgeHex(gk.gkAvgRating)};">${formatRatingComma(gk.gkAvgRating)}</span>
          </td>
        </tr>
      `).join('');
  }

  // Tabel Rekor Peringkat Tim Pemain (1st, 2nd, 3rd, 4th)
  const plTbody = document.getElementById('recap-placements-tbody');
  if (plTbody) {
    const plList = computePlayerPlacements(targetWeeks);
    const plTotal = plList.length;
    const plTotalPages = Math.max(1, Math.ceil(plTotal / perPage));
    const plPage = Math.min(plTotalPages, Math.max(1, Number(store.recapPlacementsPage) || 1));
    store.recapPlacementsPage = plPage;
    const plStart = (plPage - 1) * perPage;
    const visiblePl = plList.slice(plStart, plStart + perPage);
    const plShowStart = plTotal === 0 ? 0 : plStart + 1;
    const plShowEnd = Math.min(plTotal, plStart + visiblePl.length);

    const plPagEl = document.getElementById('recap-placements-pagination');
    if (plPagEl) {
      if (plTotal === 0) {
        plPagEl.className = 'hidden';
        plPagEl.innerHTML = '';
      } else {
        plPagEl.className = 'px-4 py-3 border-t border-kpr-border bg-[#141418] flex flex-wrap items-center justify-between gap-2 text-xs';
        plPagEl.innerHTML = `
          <span class="text-[11px] text-zinc-400 font-semibold">
            Menampilkan <strong class="text-white tabular-nums">${plShowStart}–${plShowEnd}</strong> dari <strong class="text-white tabular-nums">${plTotal}</strong> pemain
          </span>
          <div class="flex items-center gap-2">
            <button type="button" onclick="stepRecapPlacementsPage(-1)" ${plPage <= 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
              <i class="fa-solid fa-chevron-left text-[10px]"></i>
              <span>Back</span>
            </button>
            <span class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-extrabold text-amber-300 tabular-nums">
              ${plPage} / ${plTotalPages}
            </span>
            <button type="button" onclick="stepRecapPlacementsPage(1)" ${plPage >= plTotalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-kpr-elevated hover:bg-zinc-800 border border-kpr-border text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed">
              <span>Next</span>
              <i class="fa-solid fa-chevron-right text-[10px]"></i>
            </button>
          </div>
        `;
      }
    }

    plTbody.innerHTML = visiblePl.length === 0
      ? `<tr><td colspan="6" class="py-6 text-center text-zinc-500">Belum ada data peringkat liga pekanan pada cakupan ini.</td></tr>`
      : visiblePl.map((item) => {
        const pPhoto = getPlayerPhotoForTeam(item.player, null, photoWeek, item.player.preferredPos) || buildAvatarDataUri(item.player.name);
        return `
          <tr onclick="openPlayerProfileModal('${item.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil ${escapeHtml(item.player.name)}">
            <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-3 px-3 border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
              <div class="flex items-center gap-2 min-w-0 max-w-[140px] sm:max-w-[220px]">
                <img src="${pPhoto}" alt="${escapeHtml(item.player.name)}" class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 border border-amber-400/25" />
                <div class="min-w-0">
                  <div class="font-extrabold text-white hover:text-amber-300 truncate">${escapeHtml(item.player.name)}</div>
                  <div class="text-[10px] text-zinc-400 truncate">${escapeHtml(item.player.preferredPos || 'MID')}</div>
                </div>
              </div>
            </td>
            <td class="py-3 px-3 text-center font-black ${item.first > 0 ? 'text-amber-300' : 'text-zinc-600'} tabular-nums">${item.first}x</td>
            <td class="py-3 px-3 text-center font-extrabold ${item.second > 0 ? 'text-zinc-100' : 'text-zinc-600'} tabular-nums">${item.second}x</td>
            <td class="py-3 px-3 text-center font-extrabold ${item.third > 0 ? 'text-orange-300' : 'text-zinc-600'} tabular-nums">${item.third}x</td>
            <td class="py-3 px-3 text-center font-bold ${item.fourth > 0 ? 'text-zinc-400' : 'text-zinc-600'} tabular-nums">${item.fourth}x</td>
            <td class="py-3 px-4 text-center font-black text-pink-400 tabular-nums">${item.total}</td>
          </tr>
        `;
      }).join('');
  }

  const recapSec = document.getElementById('tab-recap');
  if (recapSec) bindTableScrollEndHints(recapSec);
}
