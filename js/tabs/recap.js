// =========================================================
// TAB 5: REKAP AKUMULASI LINTAS PEKAN (+ EXTRA STATS & WA)
// =========================================================

import { store, getActiveWeek, getPlayerPhotoForTeam } from '../state.js';
import { computeStandings, computePlayersStats, computeGoalkeeperStats } from '../rating.js';
import {
  buildAvatarDataUri,
  renderTeamCrestHTML,
  formatRatingComma,
  getRatingBadgeHex,
  escapeHtml,
  bindTableScrollEndHints
} from '../utils.js';

export function renderRecapTab() {
  const weekFilterSel = document.getElementById('recap-week-filter');
  const currentVal = weekFilterSel.value || 'ALL';
  weekFilterSel.innerHTML = `<option value="ALL" ${currentVal === 'ALL' ? 'selected' : ''}>Semua Pekan (Akumulasi Total)</option>` +
    store.appState.weeks.map((w) => `<option value="${w.id}" ${w.id === currentVal ? 'selected' : ''}>Hanya ${escapeHtml(w.name)}</option>`).join('');

  const scope = weekFilterSel.value;
  const sortBy = document.getElementById('recap-sort-by').value;
  const targetWeeks = scope === 'ALL' ? store.appState.weeks : store.appState.weeks.filter((w) => w.id === scope);

  const scopeLabel = scope === 'ALL'
    ? 'Semua Pekan'
    : (targetWeeks[0] ? targetWeeks[0].name : '');
  document.getElementById('recap-standings-scope').textContent = scopeLabel;
  const gkScopeEl = document.getElementById('recap-gk-scope');
  if (gkScopeEl) gkScopeEl.textContent = scopeLabel;

  let standingsList = computeStandings(targetWeeks);
  if (scope === 'ALL') {
    standingsList = standingsList.filter((s) => s.p > 0);
  }

  document.getElementById('recap-standings-tbody').innerHTML = standingsList.length === 0
    ? `<tr><td colspan="10" class="py-6 text-center text-zinc-500">Belum ada data pertandingan selesai.</td></tr>`
    : standingsList.map((s, idx) => `
      <tr class="group hover:bg-white/[0.02]">
        <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#1f1f24] py-3 px-2.5 font-black text-zinc-400 whitespace-nowrap w-9 min-w-[36px]">${idx + 1}</td>
        <td class="sticky left-9 z-20 bg-[#18181b] group-hover:bg-[#1f1f24] py-3 px-3 min-w-[135px] max-w-[165px] sm:max-w-none border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
          <div class="flex items-center gap-2 min-w-0">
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
  if (scope === 'ALL') {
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
    { title: 'Top Skor (Golden Boot)', icon: 'fa-futbol', color: 'text-emerald-400', item: topScorer, val: topScorer ? `${topScorer.goals} Gol` : '-' },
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

  const limitEl = document.getElementById('recap-stats-limit');
  const limitVal = limitEl ? String(limitEl.value || 'ALL') : 'ALL';
  const limitNum = limitVal === 'ALL' ? 0 : parseInt(limitVal, 10) || 0;
  const visibleStatsList = limitNum > 0 ? statsList.slice(0, limitNum) : statsList;

  document.getElementById('recap-players-tbody').innerHTML = visibleStatsList.length === 0
    ? `<tr><td colspan="12" class="py-6 text-center text-zinc-500">Belum ada pemain dengan catatan pertandingan selesai.</td></tr>`
    : visibleStatsList.map((rec) => {
      const playedRoles = ['GK', 'DEF', 'MID', 'FWD'].filter((pos) => rec.posCounts && rec.posCounts[pos] > 0);
      const roleSummary = playedRoles.length > 1 ? playedRoles.join('/') : rec.primaryPos;
      const pPhoto = getPlayerPhotoForTeam(rec.player, null, photoWeek, rec.primaryPos) || buildAvatarDataUri(rec.player.name);
      return `
      <tr onclick="openPlayerProfileModal('${rec.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil Pemain">
        <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-3 px-3 min-w-[148px] max-w-[175px] sm:max-w-none border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
          <div class="flex items-center gap-2 min-w-0">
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
    gkTbody.innerHTML = gkList.length === 0
      ? `<tr><td colspan="7" class="py-6 text-center text-zinc-500">Belum ada pemain yang tercatat bermain sebagai Kiper (GK) pada cakupan ini.</td></tr>`
      : gkList.map((gk) => `
        <tr onclick="openPlayerProfileModal('${gk.player.id}')" class="group hover:bg-white/[0.04] cursor-pointer transition" title="Klik untuk lihat Kartu Profil ${escapeHtml(gk.player.name)}">
          <td class="sticky left-0 z-20 bg-[#18181b] group-hover:bg-[#222226] py-3 px-3 min-w-[148px] max-w-[175px] sm:max-w-none border-r border-kpr-border/80 shadow-[4px_0_10px_rgba(0,0,0,0.35)]">
            <div class="flex items-center gap-2 min-w-0">
              <img src="${getPlayerPhotoForTeam(gk.player, null, photoWeek, 'GK') || buildAvatarDataUri(gk.player.name)}" alt="${escapeHtml(gk.player.name)}" class="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 border border-cyan-400/35" />
              <div class="min-w-0">
                <div class="font-extrabold text-white hover:text-cyan-300 truncate">${escapeHtml(gk.player.name)}</div>
                <div class="text-[10px] text-zinc-400 flex items-center gap-1 truncate">
                  <span class="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 font-black text-[9px] shrink-0">GK</span>
                  ${gk.gkWeeks && gk.gkWeeks.length > 0 ? `<span class="truncate">${escapeHtml(gk.gkWeeks.join(', '))}</span>` : ''}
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

  const recapSec = document.getElementById('tab-recap');
  if (recapSec) bindTableScrollEndHints(recapSec);
}
