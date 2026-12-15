// =========================================================
// TAB 3: KELOLA TIM, TRANSFER, ABSENSI (RSVP) & AUTO-BALANCE
// =========================================================

import {
  store,
  getActiveWeek,
  getPlayerById,
  getPlayerPreferredPos,
  triggerRenderAll
} from '../state.js';
import { canManageLeague } from '../auth.js';
import { saveState } from '../backend.js';
import { computePlayersStats } from '../rating.js';
import {
  buildAvatarDataUri,
  compressImageToDataURL,
  renderTeamCrestHTML,
  formatRatingComma,
  getRatingBadgeHex,
  escapeHtml,
  openModal,
  closeModal,
  openConfirmModal,
  showToast
} from '../utils.js';

export function renderTransferTab() {
  const week = getActiveWeek();
  if (!week) return;
  if (!week.attendance) week.attendance = {};

  const allowEdit = canManageLeague();
  const players = store.appState.players || [];

  // Map pemain yang sudah mengisi daftar tim pekan berjalan -> otomatis dianggap HADIR & masuk tagihan Kas
  const playerTeamMap = {};
  (week.teams || []).forEach((t) => {
    (t.playerIds || []).forEach((id) => {
      const sId = String(id);
      playerTeamMap[sId] = t;
      if (week.attendance[sId] !== 'HADIR') {
        week.attendance[sId] = 'HADIR';
      }
    });
  });

  // 1. Render Daftar Hadir Sederhana (1-Klik Toggle Hadir / Belum)
  const hadirCount = players.filter((p) => week.attendance[String(p.id)] === 'HADIR' || Boolean(playerTeamMap[String(p.id)])).length;
  const belumCount = Math.max(0, players.length - hadirCount);

  const rsvpSummaryEl = document.getElementById('rsvp-summary-badges');
  if (rsvpSummaryEl) {
    rsvpSummaryEl.innerHTML = `
      <span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold">Hadir: ${hadirCount} / ${players.length}</span>
      ${belumCount > 0 ? `<span class="px-2.5 py-1 rounded-lg bg-zinc-800 border border-kpr-border text-zinc-400 text-[11px] font-bold">Belum: ${belumCount}</span>` : ''}
    `;
  }

  const rsvpSearchInp = document.getElementById('rsvp-search-input');
  const rsvpQuery = rsvpSearchInp ? rsvpSearchInp.value.trim().toLowerCase() : '';
  const filteredRsvpPlayers = rsvpQuery
    ? players.filter((p) => p.name.toLowerCase().includes(rsvpQuery) || (p.number && String(p.number).includes(rsvpQuery)))
    : players;

  const rsvpGridEl = document.getElementById('rsvp-players-grid');
  if (rsvpGridEl) {
    if (filteredRsvpPlayers.length === 0) {
      rsvpGridEl.innerHTML = `<div class="col-span-full text-center py-4 text-xs text-zinc-500">Pemain tidak ditemukan.</div>`;
    } else {
      rsvpGridEl.innerHTML = filteredRsvpPlayers.map((p) => {
        const sPid = String(p.id);
        const teamOfPlayer = playerTeamMap[sPid] || null;
        const isHadir = week.attendance[sPid] === 'HADIR' || Boolean(teamOfPlayer);
        const prefPos = getPlayerPreferredPos(sPid, week);

        return `
          <div class="rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 transition ${
            isHadir
              ? 'bg-emerald-500/[0.08] border-emerald-500/35'
              : 'bg-kpr-elevated/70 border-kpr-border hover:border-white/15'
          }">
            <div class="flex items-center gap-2 min-w-0 cursor-pointer flex-1" onclick="openPlayerProfileModal('${sPid}')">
              <img src="${p.photo || buildAvatarDataUri(p.name)}" alt="${escapeHtml(p.name)}" class="w-7 h-7 rounded-full object-cover shrink-0" />
              <div class="min-w-0">
                <div class="text-xs font-bold text-white truncate hover:text-pink-400 transition">${escapeHtml(p.name)}</div>
                <div class="text-[10px] text-zinc-400 flex items-center gap-1 truncate">
                  <span>${prefPos}</span>
                  ${teamOfPlayer ? `<span>•</span><span class="inline-flex items-center gap-1 text-zinc-200 font-semibold truncate"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color:${teamOfPlayer.color || '#ec4899'};"></span>${escapeHtml(teamOfPlayer.name)}</span>` : ''}
                </div>
              </div>
            </div>
            ${allowEdit ? `
              <button
                type="button"
                onclick="togglePlayerAttendance('${sPid}')"
                title="${teamOfPlayer ? 'Sudah masuk daftar tim (otomatis Hadir & masuk tagihan Kas)' : 'Klik untuk ubah status Hadir / Belum'}"
                class="shrink-0 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-extrabold flex items-center gap-1 transition ${
                  isHadir
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/50 text-emerald-200'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-white/10 text-zinc-400 hover:text-white'
                }"
              >
                <i class="fa-solid ${isHadir ? 'fa-circle-check text-emerald-400' : 'fa-regular fa-circle text-zinc-500'}"></i>
                <span>${isHadir ? 'Hadir' : 'Belum'}</span>
              </button>
            ` : `
              <span class="shrink-0 px-2 py-1 rounded-lg border text-[10px] font-extrabold ${
                isHadir
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-900 border-kpr-border text-zinc-500'
              }">${isHadir ? 'Hadir' : 'Belum'}</span>
            `}
          </div>
        `;
      }).join('');
    }
  }

  // 2. Pemain Hadir Belum Masuk Tim Pekan Ini (Otomatis terfilter hanya pemain yang Hadir)
  const assignedIds = new Set(Object.keys(playerTeamMap));
  const unassigned = players.filter((p) => week.attendance[String(p.id)] === 'HADIR' && !assignedIds.has(String(p.id)));
  const notAttendingCount = players.filter((p) => week.attendance[String(p.id)] !== 'HADIR' && !assignedIds.has(String(p.id))).length;

  document.getElementById('unassigned-count').textContent = unassigned.length;
  const unassignedEl = document.getElementById('unassigned-players-list');

  if (unassigned.length === 0) {
    if (hadirCount === 0) {
      unassignedEl.innerHTML = `<div class="col-span-full text-xs text-zinc-400 py-2">Belum ada pemain yang ditandai <strong>Hadir</strong> di Daftar Hadir Pekan Ini. Tandai pemain hadir terlebih dahulu agar bisa dimasukkan ke tim.</div>`;
    } else {
      unassignedEl.innerHTML = `<div class="col-span-full text-xs text-zinc-400 py-2">Semua pemain yang hadir (${hadirCount}) sudah masuk ke tim pada pekan ini.${notAttendingCount > 0 ? ` <span class="text-zinc-500">(${notAttendingCount} pemain lain belum/tidak hadir dan tidak dapat dimasukkan ke tim.)</span>` : ''}</div>`;
    }
  } else {
    unassignedEl.innerHTML = unassigned.map((p) => {
      return `
        <div class="rounded-xl bg-kpr-elevated border border-emerald-500/25 p-2.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0 cursor-pointer" onclick="openPlayerProfileModal('${p.id}')">
            <img src="${p.photo || buildAvatarDataUri(p.name)}" alt="${escapeHtml(p.name)}" class="w-8 h-8 rounded-full object-cover shrink-0" />
            <div class="min-w-0">
              <div class="text-xs font-bold text-white truncate">${escapeHtml(p.name)}</div>
              <div class="text-[10px] text-emerald-400 font-bold">${p.number ? '#' + escapeHtml(p.number) + ' • ' : ''}Hadir</div>
            </div>
          </div>
          ${allowEdit ? `
          <select onchange="if(this.value) assignPlayerToTeam('${p.id}', this.value)" class="bg-zinc-900 border border-pink-500/40 text-pink-300 text-[11px] font-bold rounded-lg px-2 py-1 focus:outline-none">
            <option value="">+ Masuk Tim...</option>
            ${week.teams.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('')}
          </select>` : ''}
        </div>
      `;
    }).join('');
  }

  // 3. Daftar Skuad Tim Pekan Ini
  const careerMap = {};
  computePlayersStats(store.appState.weeks || []).forEach((s) => {
    careerMap[String(s.player.id)] = s;
  });

  const gridEl = document.getElementById('teams-roster-grid');
  gridEl.innerHTML = week.teams.map((team) => {
    const otherTeams = week.teams.filter((ot) => ot.id !== team.id);
    const posMap = team.playerPositions || {};
    const teamRatings = team.playerIds.map((pid) => {
      const cs = careerMap[String(pid)];
      return cs && cs.matches > 0 ? cs.avgRating : 6.0;
    });
    const teamAvg = teamRatings.length > 0
      ? Math.round((teamRatings.reduce((a, b) => a + b, 0) / teamRatings.length) * 10) / 10
      : 0;

    return `
      <div class="bg-kpr-card rounded-2xl border border-kpr-border overflow-hidden flex flex-col">
        <div class="p-4 border-b border-kpr-border flex items-center justify-between gap-3" style="background: linear-gradient(90deg, ${team.color}22 0%, transparent 100%);">
          <div class="flex items-center gap-3">
            ${allowEdit ? `
            <div onclick="triggerQuickTeamLogo('${team.id}')" title="Klik untuk ganti foto logo tim" class="relative group cursor-pointer shrink-0">
              ${renderTeamCrestHTML(team, 'w-11 h-11 rounded-xl shadow', 'text-sm')}
              <div class="absolute inset-0 rounded-xl bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                <i class="fa-solid fa-camera text-white text-xs"></i>
              </div>
            </div>` : renderTeamCrestHTML(team, 'w-11 h-11 rounded-xl shadow', 'text-sm')}
            <div>
              <div class="flex items-center gap-2">
                <h3 class="text-base font-extrabold text-white">${escapeHtml(team.name)}</h3>
                ${teamAvg > 0 ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-black text-white" style="background-color:${getRatingBadgeHex(teamAvg)};">Avg ${formatRatingComma(teamAvg)}</span>` : ''}
              </div>
              <p class="text-[11px] text-zinc-400">${team.playerIds.length} Pemain Terdaftar</p>
            </div>
          </div>
          ${allowEdit ? `
          <div class="flex items-center gap-1.5">
            <button onclick="openTeamModal('${team.id}')" class="p-2 rounded-xl bg-kpr-elevated hover:bg-zinc-800 text-zinc-300 text-xs" title="Edit Nama, Warna & Logo Tim">
              <i class="fa-solid fa-pen"></i>
            </button>
            ${week.teams.length > 2 ? `
              <button onclick="deleteTeam('${team.id}')" class="p-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 text-xs" title="Hapus Tim">
                <i class="fa-solid fa-trash"></i>
              </button>
            ` : ''}
          </div>` : ''}
        </div>

        <div class="p-4 space-y-2 flex-1">
          ${team.playerIds.length === 0 ? `
            <div class="text-center py-6 text-xs text-zinc-500">Belum ada pemain di tim ini.</div>
          ` : team.playerIds.map((pid) => {
            const p = getPlayerById(pid);
            const currentPos = posMap[pid] || p.preferredPos || 'MID';
            const cs = careerMap[String(pid)];
            const avgR = cs && cs.matches > 0 ? cs.avgRating : 6.0;
            return `
              <div class="rounded-xl bg-kpr-elevated/80 border border-kpr-border px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0 cursor-pointer" onclick="openPlayerProfileModal('${p.id}')">
                  <img src="${p.photo || buildAvatarDataUri(p.name, team.color)}" alt="${escapeHtml(p.name)}" class="w-8 h-8 rounded-full object-cover shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-white truncate hover:text-pink-400">${escapeHtml(p.name)}</div>
                    <div class="text-[10px] text-zinc-400">${p.number ? '#' + escapeHtml(p.number) + ' • ' : ''}Rating ${formatRatingComma(avgR)}</div>
                  </div>
                </div>

                <div class="flex items-center gap-1.5 shrink-0">
                  ${allowEdit ? `
                  <select onchange="updatePlayerTeamPos('${team.id}', '${pid}', this.value)" title="Atur Posisi Pemain di Tim" class="bg-zinc-900 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold rounded-lg px-2 py-1 focus:outline-none">
                    <option value="GK" ${currentPos === 'GK' ? 'selected' : ''}>GK</option>
                    <option value="DEF" ${currentPos === 'DEF' ? 'selected' : ''}>DEF</option>
                    <option value="MID" ${currentPos === 'MID' ? 'selected' : ''}>MID</option>
                    <option value="FWD" ${currentPos === 'FWD' ? 'selected' : ''}>FWD</option>
                  </select>

                  ${otherTeams.length > 0 ? `
                    <select onchange="if(this.value) transferPlayerInWeek('${pid}', '${team.id}', this.value)" class="bg-zinc-900 border border-zinc-700 text-zinc-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none">
                      <option value="">Transfer ke...</option>
                      ${otherTeams.map((ot) => `<option value="${ot.id}">→ ${escapeHtml(ot.name)}</option>`).join('')}
                    </select>
                  ` : ''}

                  <button onclick="removePlayerFromTeam('${team.id}', '${pid}')" class="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 text-xs" title="Keluarkan dari Tim">
                    <i class="fa-solid fa-user-minus"></i>
                  </button>` : `
                  <span class="px-2 py-1 rounded-lg bg-zinc-900 border border-emerald-500/30 text-emerald-300 text-[11px] font-extrabold">${currentPos}</span>`}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
}

export function filterRsvpPlayers() {
  renderTransferTab();
}

export function togglePlayerAttendance(playerId) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week) return;
  const sPid = String(playerId);
  if (!week.attendance) week.attendance = {};
  const inTeam = (week.teams || []).find((t) => (t.playerIds || []).some((id) => String(id) === sPid));
  const isCurrentlyHadir = week.attendance[sPid] === 'HADIR';

  if (isCurrentlyHadir && inTeam) {
    showToast(`${getPlayerById(sPid).name} sudah masuk tim ${inTeam.name} (otomatis Hadir & masuk Kas). Keluarkan dari tim terlebih dahulu jika tidak hadir.`, 'info');
    return;
  }

  week.attendance[sPid] = isCurrentlyHadir ? 'BELUM' : 'HADIR';
  if (isCurrentlyHadir) {
    const paidRec = week.finance && week.finance.payments && week.finance.payments[sPid];
    if (paidRec && paidRec.status !== 'LUNAS' && !paidRec.customAmount) {
      delete week.finance.payments[sPid];
    }
  }
  saveState();
  renderTransferTab();
}

export function setPlayerAttendance(playerId, status) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week) return;
  if (!week.attendance) week.attendance = {};
  week.attendance[String(playerId)] = status;
  saveState();
  renderTransferTab();
}

export function markAllPlayersAttendance(status) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week) return;
  if (!week.attendance) week.attendance = {};
  const inTeamIds = new Set();
  (week.teams || []).forEach((t) => (t.playerIds || []).forEach((id) => inTeamIds.add(String(id))));
  (store.appState.players || []).forEach((p) => {
    const sPid = String(p.id);
    if (status === 'BELUM' && inTeamIds.has(sPid)) {
      week.attendance[sPid] = 'HADIR';
    } else {
      week.attendance[sPid] = status;
      if (status === 'BELUM') {
        const paidRec = week.finance && week.finance.payments && week.finance.payments[sPid];
        if (paidRec && paidRec.status !== 'LUNAS' && !paidRec.customAmount) {
          delete week.finance.payments[sPid];
        }
      }
    }
  });
  saveState();
  renderTransferTab();
  showToast(
    status === 'HADIR'
      ? `Semua pemain ditandai Hadir untuk ${week.name}.`
      : `Kehadiran di-reset (pemain yang sudah masuk tim tetap Hadir).`
  );
}

// =========================================================
// AUTO-BALANCE TIM ADIL (BERDASARKAN POSISI & RATING KARIER)
// =========================================================
export function openAutoBalanceModal() {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week || week.teams.length < 2) {
    showToast('Minimal harus ada 2 tim di pekan ini untuk Auto-Balance.', 'error');
    return;
  }
  generateAutoBalancePreview('HADIR');
  openModal('modal-auto-balance');
}

export function generateAutoBalancePreview(poolMode = 'HADIR') {
  const week = getActiveWeek();
  if (!week) return;
  const modeSel = document.getElementById('autobalance-pool-select');
  if (modeSel && poolMode) modeSel.value = poolMode;
  const activePoolMode = modeSel ? modeSel.value : poolMode;

  const att = week.attendance || {};
  const poolPlayers = (store.appState.players || []).filter((p) => att[String(p.id)] === 'HADIR');

  const previewEl = document.getElementById('autobalance-preview-grid');
  if (poolPlayers.length < week.teams.length) {
    store.autoBalancePreview = null;
    if (previewEl) {
      previewEl.innerHTML = `
        <div class="col-span-full rounded-2xl bg-amber-500/10 border border-amber-500/30 p-5 text-center space-y-1.5">
          <div class="text-sm font-extrabold text-amber-300">Belum cukup pemain yang Hadir (${poolPlayers.length} / minimal ${week.teams.length})</div>
          <p class="text-xs text-zinc-300">Tandai pemain yang hadir pada <strong>Daftar Hadir Pekan Ini</strong> terlebih dahulu. Pemain yang tidak hadir tidak dapat dimasukkan ke tim.</p>
        </div>
      `;
    }
    return;
  }

  const careerStats = {};
  computePlayersStats(store.appState.weeks || []).forEach((s) => {
    careerStats[String(s.player.id)] = s;
  });

  // Enrich pemain dengan rating + sedikit jitter saat tombol "Acak Ulang" ditekan agar variasi tetap adil
  const enriched = poolPlayers.map((p) => {
    const cs = careerStats[String(p.id)];
    const avgRating = cs && cs.matches > 0 ? cs.avgRating : 6.0;
    const pos = getPlayerPreferredPos(p.id, week);
    return {
      playerId: String(p.id),
      name: p.name,
      photo: p.photo || buildAvatarDataUri(p.name),
      pos,
      rating: avgRating,
      sortScore: avgRating + (Math.random() - 0.5) * 0.15
    };
  });

  // Bucket per tim
  const buckets = week.teams.map((t) => ({
    teamId: t.id,
    teamName: t.name,
    teamColor: t.color,
    players: [],
    ratingSum: 0,
    posCounts: { GK: 0, DEF: 0, MID: 0, FWD: 0 }
  }));

  // Distribusi per posisi (GK dulu, lalu DEF, MID, FWD) dengan greedy lowest-count & lowest-ratingSum
  ['GK', 'DEF', 'MID', 'FWD'].forEach((posKey) => {
    const group = enriched
      .filter((p) => p.pos === posKey)
      .sort((a, b) => b.sortScore - a.sortScore);

    group.forEach((player) => {
      // Pilih tim dengan jumlah posisi ini paling sedikit -> lalu total pemain paling sedikit -> lalu ratingSum terkecil
      buckets.sort(
        (a, b) =>
          a.posCounts[posKey] - b.posCounts[posKey] ||
          a.players.length - b.players.length ||
          a.ratingSum - b.ratingSum
      );
      const target = buckets[0];
      target.players.push(player);
      target.ratingSum += player.rating;
      target.posCounts[posKey] += 1;
    });
  });

  // Kembalikan urutan bucket sesuai urutan asli week.teams
  const ordered = week.teams.map((t) => buckets.find((b) => b.teamId === t.id));
  store.autoBalancePreview = ordered;

  if (!previewEl) return;

  previewEl.innerHTML = ordered.map((b) => {
    const avg = b.players.length > 0 ? Math.round((b.ratingSum / b.players.length) * 100) / 100 : 0;
    return `
      <div class="rounded-2xl bg-kpr-elevated border border-kpr-border overflow-hidden">
        <div class="px-3.5 py-2.5 border-b border-kpr-border flex items-center justify-between" style="background:linear-gradient(90deg, ${b.teamColor}28 0%, transparent 100%);">
          <div>
            <div class="text-xs font-black text-white">${escapeHtml(b.teamName)}</div>
            <div class="text-[10px] text-zinc-400">${b.players.length} Pemain • GK:${b.posCounts.GK} DEF:${b.posCounts.DEF} MID:${b.posCounts.MID} FWD:${b.posCounts.FWD}</div>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-black text-white" style="background-color:${getRatingBadgeHex(avg)};">
            Avg ${formatRatingComma(avg)}
          </span>
        </div>
        <div class="p-2.5 space-y-1.5 max-h-60 overflow-y-auto">
          ${b.players.map((p) => `
            <div class="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-zinc-900/90 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <span class="px-1.5 py-0.5 rounded bg-zinc-800 text-[9px] font-black text-emerald-300">${p.pos}</span>
                <span class="font-bold text-white truncate">${escapeHtml(p.name)}</span>
              </div>
              <span class="text-[11px] font-black text-zinc-300 shrink-0">${formatRatingComma(p.rating)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}

export function applyAutoBalanceTeams() {
  if (!canManageLeague()) return;
  if (!store.autoBalancePreview || store.autoBalancePreview.length === 0) {
    showToast('Tandai minimal pemain yang Hadir di Daftar Hadir terlebih dahulu sebelum Auto-Balance.', 'error');
    return;
  }
  const week = getActiveWeek();
  if (!week) return;

  if (!week.attendance) week.attendance = {};
  store.autoBalancePreview.forEach((b) => {
    const team = week.teams.find((t) => t.id === b.teamId);
    if (!team) return;
    team.playerIds = b.players.map((p) => p.playerId);
    team.playerPositions = {};
    b.players.forEach((p) => {
      team.playerPositions[p.playerId] = p.pos;
      week.attendance[String(p.playerId)] = 'HADIR';
    });
  });

  // Sinkronkan juga ke match yang belum dimainkan (atau seluruh match jika diminta)
  const syncCheck = document.getElementById('autobalance-sync-matches');
  if (syncCheck && syncCheck.checked) {
    (week.matches || []).forEach((m) => {
      const ht = week.teams.find((t) => t.id === m.homeTeamId);
      const at = week.teams.find((t) => t.id === m.awayTeamId);
      if (ht) {
        m.excludedHomeIds = [];
        m.lineups.home = ht.playerIds.map((pid) => ({
          playerId: pid,
          pos: ht.playerPositions[pid] || 'MID',
          goals: 0,
          assists: 0,
          saves: 0,
          ownGoals: 0,
          yellowCards: 0,
          redCards: 0
        }));
      }
      if (at) {
        m.excludedAwayIds = [];
        m.lineups.away = at.playerIds.map((pid) => ({
          playerId: pid,
          pos: at.playerPositions[pid] || 'MID',
          goals: 0,
          assists: 0,
          saves: 0,
          ownGoals: 0,
          yellowCards: 0,
          redCards: 0
        }));
      }
    });
  }

  saveState();
  closeModal('modal-auto-balance');
  triggerRenderAll();
  showToast('Pembagian tim Auto-Balance Adil berhasil diterapkan!');
}

export async function handleTeamLogoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    store.tempTeamLogo = await compressImageToDataURL(file, 200, 0.85, true);
    const img = document.getElementById('team-logo-preview-img');
    img.src = store.tempTeamLogo;
    img.classList.remove('hidden');
    document.getElementById('team-logo-preview-placeholder').classList.add('hidden');
    document.getElementById('remove-team-logo-btn').classList.remove('hidden');
  } catch (err) {
    showToast('Gagal memproses logo club.', 'error');
  }
  event.target.value = '';
}

export function clearTeamLogoPreview() {
  store.tempTeamLogo = '';
  document.getElementById('team-logo-preview-img').classList.add('hidden');
  document.getElementById('team-logo-preview-placeholder').classList.remove('hidden');
  document.getElementById('remove-team-logo-btn').classList.add('hidden');
}

export function openTeamModal(teamId = '') {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  document.getElementById('edit-team-id').value = teamId;
  if (teamId && week) {
    const team = week.teams.find((t) => t.id === teamId);
    document.getElementById('modal-team-title').textContent = 'Edit Tim & Logo Club';
    document.getElementById('team-name-input').value = team ? team.name : '';
    document.getElementById('team-color-input').value = team ? (team.color || '#ec4899') : '#ec4899';
    if (team && team.logo) {
      store.tempTeamLogo = team.logo;
      const img = document.getElementById('team-logo-preview-img');
      img.src = team.logo;
      img.classList.remove('hidden');
      document.getElementById('team-logo-preview-placeholder').classList.add('hidden');
      document.getElementById('remove-team-logo-btn').classList.remove('hidden');
    } else {
      clearTeamLogoPreview();
    }
  } else {
    document.getElementById('modal-team-title').textContent = 'Tambah Tim Baru';
    document.getElementById('team-name-input').value = '';
    document.getElementById('team-color-input').value = '#eab308';
    clearTeamLogoPreview();
  }
  openModal('modal-team');
}

function upsertMasterTeam(previousName, teamData) {
  if (!store.appState) return;
  if (!Array.isArray(store.appState.masterTeams)) store.appState.masterTeams = [];
  const prevKey = String(previousName || teamData.name || '').trim().toLowerCase();
  const nextKey = String(teamData.name || '').trim().toLowerCase();
  const existing = store.appState.masterTeams.find((mt) => {
    const k = String(mt.name || '').trim().toLowerCase();
    return (prevKey && k === prevKey) || (nextKey && k === nextKey);
  });
  if (existing) {
    existing.name = teamData.name;
    existing.color = teamData.color || '#ec4899';
    existing.logo = teamData.logo || '';
  } else {
    store.appState.masterTeams.push({
      id: `mt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: teamData.name,
      color: teamData.color || '#ec4899',
      logo: teamData.logo || ''
    });
  }
}

function removeMasterTeamByName(teamName) {
  if (!store.appState || !Array.isArray(store.appState.masterTeams)) return;
  const key = String(teamName || '').trim().toLowerCase();
  if (!key) return;
  store.appState.masterTeams = store.appState.masterTeams.filter(
    (mt) => String(mt.name || '').trim().toLowerCase() !== key
  );
}

function propagateTeamIdentityToFutureWeeks(activeWeek, previousName, teamData, isNewTeam = false) {
  upsertMasterTeam(previousName, teamData);

  const weeks = (store.appState && store.appState.weeks) || [];
  const currentIdx = weeks.findIndex((w) => String(w.id) === String(activeWeek.id));
  if (currentIdx < 0) return;

  const prevKey = String(previousName || teamData.name || '').trim().toLowerCase();
  const nextKey = String(teamData.name || '').trim().toLowerCase();

  for (let i = currentIdx + 1; i < weeks.length; i++) {
    const w = weeks[i];
    if (!Array.isArray(w.teams)) w.teams = [];
    const existing = w.teams.find((t) => {
      const tk = String(t.name || '').trim().toLowerCase();
      return (prevKey && tk === prevKey) || (nextKey && tk === nextKey);
    });
    if (existing) {
      existing.name = teamData.name;
      existing.color = teamData.color || '#ec4899';
      existing.logo = teamData.logo || '';
    } else if (isNewTeam) {
      w.teams.push({
        id: `${w.id}_t_${Date.now()}_${i}`,
        name: teamData.name,
        color: teamData.color || '#ec4899',
        logo: teamData.logo || '',
        playerIds: [],
        playerPositions: {}
      });
    }
  }
}

export function handleSaveTeam(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week) return;
  const editId = document.getElementById('edit-team-id').value;
  const name = document.getElementById('team-name-input').value.trim();
  const color = document.getElementById('team-color-input').value || '#ec4899';
  if (!name) return;

  if (editId) {
    const team = week.teams.find((t) => t.id === editId);
    if (team) {
      const oldName = team.name;
      team.name = name;
      team.color = color;
      team.logo = store.tempTeamLogo;
      propagateTeamIdentityToFutureWeeks(week, oldName, team, false);
    }
    showToast('Data tim & logo berhasil diperbarui (otomatis berlaku untuk pekan berikutnya)!');
  } else {
    const createdTeam = {
      id: `${week.id}_t_${Date.now()}`,
      name,
      color,
      logo: store.tempTeamLogo,
      playerIds: [],
      playerPositions: {}
    };
    week.teams.push(createdTeam);
    propagateTeamIdentityToFutureWeeks(week, name, createdTeam, true);
    showToast(`Tim ${name} berhasil ditambahkan & otomatis tersedia di pekan berikutnya!`);
  }

  saveState();
  closeModal('modal-team');
  triggerRenderAll();
}

export function triggerQuickTeamLogo(teamId) {
  if (!canManageLeague()) return;
  store.quickReplaceTeamId = teamId;
  document.getElementById('quick-team-logo-input').click();
}

export async function handleQuickTeamLogoChange(event) {
  if (!canManageLeague()) return;
  const file = event.target.files[0];
  if (!file || !store.quickReplaceTeamId) return;
  try {
    const week = getActiveWeek();
    const dataUrl = await compressImageToDataURL(file, 200, 0.85, true);
    const team = week.teams.find((t) => t.id === store.quickReplaceTeamId);
    if (team) {
      team.logo = dataUrl;
      propagateTeamIdentityToFutureWeeks(week, team.name, team, false);
      saveState();
      triggerRenderAll();
      showToast(`Logo club ${team.name} diperbarui!`);
    }
  } catch (err) {
    showToast('Gagal mengunggah logo club.', 'error');
  }
  store.quickReplaceTeamId = '';
  event.target.value = '';
}

function syncPlayerIntoWeekMatches(week, teamId, playerId, pos) {
  if (!week || !Array.isArray(week.matches)) return;
  const sPid = String(playerId);
  week.matches.forEach((m) => {
    if (!m.lineups) m.lineups = { home: [], away: [] };
    if (String(m.homeTeamId) === String(teamId)) {
      if (Array.isArray(m.excludedHomeIds)) {
        m.excludedHomeIds = m.excludedHomeIds.filter((id) => String(id) !== sPid);
      }
      if (!m.lineups.home.some((x) => String(x.playerId) === sPid)) {
        m.lineups.home.push({ playerId: sPid, pos: pos || 'MID', goals: 0, assists: 0, saves: 0, ownGoals: 0, yellowCards: 0, redCards: 0 });
      }
    }
    if (String(m.awayTeamId) === String(teamId)) {
      if (Array.isArray(m.excludedAwayIds)) {
        m.excludedAwayIds = m.excludedAwayIds.filter((id) => String(id) !== sPid);
      }
      if (!m.lineups.away.some((x) => String(x.playerId) === sPid)) {
        m.lineups.away.push({ playerId: sPid, pos: pos || 'MID', goals: 0, assists: 0, saves: 0, ownGoals: 0, yellowCards: 0, redCards: 0 });
      }
    }
  });
}

function removePlayerFromTeamWeekMatches(week, teamId, playerId) {
  if (!week || !Array.isArray(week.matches)) return;
  const sPid = String(playerId);
  week.matches.forEach((m) => {
    if (!m.lineups) return;
    if (String(m.homeTeamId) === String(teamId) && Array.isArray(m.lineups.home)) {
      m.lineups.home = m.lineups.home.filter((x) => String(x.playerId) !== sPid);
    }
    if (String(m.awayTeamId) === String(teamId) && Array.isArray(m.lineups.away)) {
      m.lineups.away = m.lineups.away.filter((x) => String(x.playerId) !== sPid);
    }
  });
}

export function syncAllTeamsToWeekMatches(notify = false) {
  const week = getActiveWeek();
  if (!week) return;
  let addedCount = 0;
  (week.teams || []).forEach((team) => {
    (team.playerIds || []).forEach((pid) => {
      const sPid = String(pid);
      const pos = (team.playerPositions && team.playerPositions[sPid]) || 'MID';
      (week.matches || []).forEach((m) => {
        if (!m.lineups) m.lineups = { home: [], away: [] };
        if (String(m.homeTeamId) === String(team.id) && !m.lineups.home.some((x) => String(x.playerId) === sPid)) {
          m.lineups.home.push({ playerId: sPid, pos, goals: 0, assists: 0, saves: 0, ownGoals: 0, yellowCards: 0, redCards: 0 });
          addedCount++;
        }
        if (String(m.awayTeamId) === String(team.id) && !m.lineups.away.some((x) => String(x.playerId) === sPid)) {
          m.lineups.away.push({ playerId: sPid, pos, goals: 0, assists: 0, saves: 0, ownGoals: 0, yellowCards: 0, redCards: 0 });
          addedCount++;
        }
      });
    });
  });
  saveState();
  triggerRenderAll();
  if (notify) {
    showToast(addedCount > 0 ? `${addedCount} slot lineup match berhasil disinkronkan!` : 'Seluruh pemain tim sudah sinkron dengan semua match pekan ini.');
  }
}

export function updatePlayerTeamPos(teamId, playerId, newPos) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const sPid = String(playerId);
  const team = week.teams.find((t) => String(t.id) === String(teamId));
  if (!team) return;
  if (!team.playerPositions) team.playerPositions = {};
  team.playerPositions[sPid] = newPos;

  week.matches.forEach((m) => {
    if (String(m.homeTeamId) === String(teamId)) {
      const entry = m.lineups.home.find((x) => String(x.playerId) === sPid);
      if (entry) entry.pos = newPos;
    }
    if (String(m.awayTeamId) === String(teamId)) {
      const entry = m.lineups.away.find((x) => String(x.playerId) === sPid);
      if (entry) entry.pos = newPos;
    }
  });

  saveState();
  renderTransferTab();
  showToast(`Posisi pemain diperbarui ke ${newPos} & disinkronkan ke formasi!`);
}

export function assignPlayerToTeam(playerId, teamId) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week) return;
  const sPid = String(playerId);
  const master = getPlayerById(sPid);
  if (!week.attendance || week.attendance[sPid] !== 'HADIR') {
    showToast(`${master.name} belum tercatat Hadir pekan ini. Tandai Hadir di Daftar Hadir terlebih dahulu.`, 'error');
    renderTransferTab();
    return;
  }
  week.teams.forEach((t) => {
    t.playerIds = t.playerIds.filter((id) => String(id) !== sPid);
  });
  const target = week.teams.find((t) => String(t.id) === String(teamId));
  if (target) {
    target.playerIds.push(sPid);
    if (!target.playerPositions) target.playerPositions = {};
    if (!target.playerPositions[sPid]) target.playerPositions[sPid] = master.preferredPos || 'MID';
    syncPlayerIntoWeekMatches(week, target.id, sPid, target.playerPositions[sPid]);
    saveState();
    renderTransferTab();
    showToast(`${master.name} dimasukkan ke ${target.name}!`);
  }
}

export function transferPlayerInWeek(playerId, fromTeamId, toTeamId) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const sPid = String(playerId);
  const fromTeam = week.teams.find((t) => String(t.id) === String(fromTeamId));
  const toTeam = week.teams.find((t) => String(t.id) === String(toTeamId));
  if (!fromTeam || !toTeam) return;

  const preservedPos = (fromTeam.playerPositions && fromTeam.playerPositions[sPid]) || 'MID';
  fromTeam.playerIds = fromTeam.playerIds.filter((id) => String(id) !== sPid);
  if (fromTeam.playerPositions) delete fromTeam.playerPositions[sPid];
  removePlayerFromTeamWeekMatches(week, fromTeam.id, sPid);

  if (!toTeam.playerIds.some((id) => String(id) === sPid)) toTeam.playerIds.push(sPid);
  if (!toTeam.playerPositions) toTeam.playerPositions = {};
  toTeam.playerPositions[sPid] = preservedPos;
  syncPlayerIntoWeekMatches(week, toTeam.id, sPid, preservedPos);

  saveState();
  renderTransferTab();
  showToast(`Transfer berhasil: ${getPlayerById(sPid).name} → ${toTeam.name} (Statistik lama tetap tersimpan!)`);
}

export function removePlayerFromTeam(teamId, playerId) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const sPid = String(playerId);
  const team = week.teams.find((t) => String(t.id) === String(teamId));
  if (!team) return;
  team.playerIds = team.playerIds.filter((id) => String(id) !== sPid);
  if (team.playerPositions) delete team.playerPositions[sPid];
  removePlayerFromTeamWeekMatches(week, team.id, sPid);

  // Tetap pertahankan status Hadir agar pemain muncul kembali di "Pemain Hadir Belum Masuk Tim Pekan Ini"
  // Jika memang tidak hadir, Admin dapat mengetuk tombol Hadir -> Belum pada Daftar Hadir.
  saveState();
  renderTransferTab();
  showToast(`${getPlayerById(sPid).name} dikeluarkan dari ${team.name} (kembali ke daftar pemain Hadir).`);
}

export function deleteTeam(teamId) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const target = week && week.teams ? week.teams.find((t) => t.id === teamId) : null;
  openConfirmModal(
    'Hapus Tim?',
    'Tim ini akan dihapus dari pekan aktif dan tidak akan otomatis muncul lagi pada pekan baru berikutnya.',
    () => {
      week.teams = week.teams.filter((t) => t.id !== teamId);
      if (target && target.name) {
        removeMasterTeamByName(target.name);
      }
      saveState();
      renderTransferTab();
      showToast('Tim dihapus dari pekan ini & daftar tim tetap.');
    }
  );
}
