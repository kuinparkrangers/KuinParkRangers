// =========================================================
// TAB 3: KELOLA TIM, TRANSFER, ABSENSI (RSVP) & AUTO-BALANCE
// =========================================================

import {
  store,
  getActiveWeek,
  getPlayerById,
  getPlayerPreferredPos,
  getPlayerPhotoForTeam,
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

const POS_ORDER_MAP = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
const PES_POS_COLORS = {
  GK: { bar: '#facc15', dot: '#facc15', dotRim: '#854d0e' },
  DEF: { bar: '#06b6d4', dot: '#38bdf8', dotRim: '#075985' },
  MID: { bar: '#22c55e', dot: '#22c55e', dotRim: '#14532d' },
  FWD: { bar: '#ef4444', dot: '#ef4444', dotRim: '#7f1d1d' }
};

function sortTeamRosterPES(team, careerMap) {
  const posMap = team.playerPositions || {};
  return (team.playerIds || []).map((pid, rawIdx) => {
    const p = getPlayerById(pid);
    const pos = posMap[pid] || p.preferredPos || 'MID';
    const cs = careerMap[String(pid)];
    const hasMatches = Boolean(cs && cs.matches > 0);
    const avgR = hasMatches ? cs.avgRating : 6.0;
    return {
      pid: String(pid),
      player: p,
      pos: POS_ORDER_MAP[pos] !== undefined ? pos : 'MID',
      number: p.number ? String(p.number) : String(rawIdx + 1),
      avgR,
      hasMatches
    };
  }).sort((a, b) =>
    (POS_ORDER_MAP[a.pos] ?? 9) - (POS_ORDER_MAP[b.pos] ?? 9) ||
    (parseInt(a.number, 10) || 99) - (parseInt(b.number, 10) || 99) ||
    a.player.name.localeCompare(b.player.name)
  );
}

function computePESFormationString(roster) {
  const def = roster.filter((r) => r.pos === 'DEF').length;
  const mid = roster.filter((r) => r.pos === 'MID').length;
  const fwd = roster.filter((r) => r.pos === 'FWD').length;
  if (def + mid + fwd === 0) return '0-0-0';
  return `${def}-${mid}-${fwd}`;
}

function computePESPitchDotCoords(roster) {
  const groups = {
    GK: roster.filter((r) => r.pos === 'GK'),
    DEF: roster.filter((r) => r.pos === 'DEF'),
    MID: roster.filter((r) => r.pos === 'MID'),
    FWD: roster.filter((r) => r.pos === 'FWD')
  };
  const dots = [];

  const placeLine = (list, baseX, staggerMode) => {
    const n = list.length;
    if (n === 0) return;
    list.forEach((item, idx) => {
      const y = n === 1 ? 50 : 18 + (idx * 64) / (n - 1);
      let x = baseX;
      if (staggerMode === 'DEF' && n >= 4) {
        x = idx === 0 || idx === n - 1 ? baseX + 5 : baseX - 2;
      } else if (staggerMode === 'MID' && n === 3) {
        x = idx === 1 ? baseX - 5 : baseX + 5;
      } else if (staggerMode === 'MID' && n >= 4) {
        x = idx === 0 || idx === n - 1 ? baseX + 5 : baseX - 3;
      } else if (staggerMode === 'FWD' && n === 3) {
        x = idx === 1 ? baseX + 6 : baseX - 4;
      }
      dots.push({
        x,
        y,
        pos: item.pos,
        name: item.player.name
      });
    });
  };

  placeLine(groups.GK, 8.5, 'GK');
  placeLine(groups.DEF, 29, 'DEF');
  placeLine(groups.MID, 52, 'MID');
  placeLine(groups.FWD, 76, 'FWD');
  return dots;
}

function renderPESPitchSVG(roster) {
  const dots = computePESPitchDotCoords(roster);
  const dotMarkup = dots.map((d) => {
    const col = PES_POS_COLORS[d.pos] || PES_POS_COLORS.MID;
    const cx = (d.x / 100) * 320;
    const cy = (d.y / 100) * 144;
    return `
      <g>
        <title>${escapeHtml(d.name)} (${d.pos})</title>
        <circle cx="${cx + 1}" cy="${cy + 1.5}" r="6.4" fill="rgba(0,0,0,0.55)" />
        <circle cx="${cx}" cy="${cy}" r="6.2" fill="${col.dot}" stroke="${col.dotRim}" stroke-width="1.6" />
        <circle cx="${cx - 1.8}" cy="${cy - 1.8}" r="2" fill="rgba(255,255,255,0.65)" />
      </g>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 320 144" class="w-full h-auto block select-none" aria-label="Mini Tactical Pitch">
      <defs>
        <linearGradient id="pesPitchArrowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="rgba(163,230,53,0.03)" />
          <stop offset="100%" stop-color="rgba(163,230,53,0.18)" />
        </linearGradient>
      </defs>
      <!-- Base turf & vertical mowing stripes -->
      <rect x="0" y="0" width="320" height="144" fill="#2d5728" />
      <rect x="0" y="0" width="32" height="144" fill="#325f2d" />
      <rect x="64" y="0" width="32" height="144" fill="#325f2d" />
      <rect x="128" y="0" width="32" height="144" fill="#325f2d" />
      <rect x="192" y="0" width="32" height="144" fill="#325f2d" />
      <rect x="256" y="0" width="32" height="144" fill="#325f2d" />

      <!-- Classic Winning Eleven Attack Direction Arrow -->
      <polygon points="78,44 176,44 176,18 258,72 176,126 176,100 78,100" fill="url(#pesPitchArrowGrad)" />

      <!-- Crisp White Pitch Markings -->
      <g fill="none" stroke="rgba(226,245,220,0.72)" stroke-width="1.5">
        <rect x="10" y="8" width="300" height="128" />
        <line x1="160" y1="8" x2="160" y2="136" />
        <circle cx="160" cy="72" r="24" />
        <circle cx="160" cy="72" r="1.8" fill="rgba(226,245,220,0.85)" />
        <!-- Left Penalty & Goal Box -->
        <rect x="10" y="34" width="44" height="76" />
        <rect x="10" y="52" width="16" height="40" />
        <path d="M 54 55 A 22 22 0 0 1 54 89" />
        <!-- Right Penalty & Goal Box -->
        <rect x="266" y="34" width="44" height="76" />
        <rect x="294" y="52" width="16" height="40" />
        <path d="M 266 55 A 22 22 0 0 0 266 89" />
      </g>

      <!-- Tactical Player Dots -->
      ${dotMarkup}
    </svg>
  `;
}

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

  // 1. Render Daftar Hadir Pekan Ini (Admin: 3 klik Hadir / Cadangan / Belum | Viewer: Hanya Cadangan)
  const getAttStatus = (sPid) => {
    if (playerTeamMap[sPid]) return 'HADIR';
    const raw = week.attendance[sPid];
    if (raw === 'HADIR' || raw === 'CADANGAN') return raw;
    return 'BELUM';
  };

  const hadirCount = players.filter((p) => getAttStatus(String(p.id)) === 'HADIR').length;
  const cadanganCount = players.filter((p) => getAttStatus(String(p.id)) === 'CADANGAN').length;
  const belumCount = Math.max(0, players.length - hadirCount - cadanganCount);

  const rsvpTitleEl = document.getElementById('rsvp-panel-title');
  const rsvpDescEl = document.getElementById('rsvp-panel-desc');
  if (rsvpTitleEl) {
    rsvpTitleEl.textContent = allowEdit ? 'Daftar Hadir Pekan Ini' : 'Daftar Cadangan Pekan Ini';
  }
  if (rsvpDescEl) {
    rsvpDescEl.innerHTML = allowEdit
      ? 'Pilih status kehadiran pemain: <strong>Hadir</strong> (bisa masuk tim &amp; tagihan Kas), <strong>Cadangan</strong>, atau <strong>Belum</strong>.'
      : 'Menampilkan pemain berstatus <strong>Cadangan</strong>. Pemain yang hadir dan sudah masuk pembagian tim langsung tampil pada kartu tim di bawah.';
  }

  const rsvpSummaryEl = document.getElementById('rsvp-summary-badges');
  if (rsvpSummaryEl) {
    if (allowEdit) {
      rsvpSummaryEl.innerHTML = `
        <span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold">Hadir: ${hadirCount}</span>
        <span class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-extrabold">Cadangan: ${cadanganCount}</span>
        <span class="px-2.5 py-1 rounded-lg bg-zinc-800 border border-kpr-border text-zinc-400 text-[11px] font-bold">Belum: ${belumCount}</span>
      `;
    } else {
      rsvpSummaryEl.innerHTML = `
        <span class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-extrabold">Cadangan: ${cadanganCount}</span>
      `;
    }
  }

  const rsvpSearchInp = document.getElementById('rsvp-search-input');
  const rsvpQuery = rsvpSearchInp ? rsvpSearchInp.value.trim().toLowerCase() : '';
  const baseRsvpPlayers = allowEdit
    ? players
    : players.filter((p) => getAttStatus(String(p.id)) === 'CADANGAN');

  const filteredRsvpPlayers = rsvpQuery
    ? baseRsvpPlayers.filter((p) => p.name.toLowerCase().includes(rsvpQuery) || (p.number && String(p.number).includes(rsvpQuery)))
    : baseRsvpPlayers;

  const rsvpGridEl = document.getElementById('rsvp-players-grid');
  if (rsvpGridEl) {
    if (filteredRsvpPlayers.length === 0) {
      rsvpGridEl.innerHTML = !allowEdit && !rsvpQuery
        ? `<div class="col-span-full text-center py-4 text-xs text-zinc-500">Tidak ada pemain berstatus Cadangan pada pekan ini.</div>`
        : `<div class="col-span-full text-center py-4 text-xs text-zinc-500">Pemain tidak ditemukan.</div>`;
    } else {
      rsvpGridEl.innerHTML = filteredRsvpPlayers.map((p) => {
        const sPid = String(p.id);
        const teamOfPlayer = playerTeamMap[sPid] || null;
        const st = getAttStatus(sPid);
        const prefPos = getPlayerPreferredPos(sPid, week);

        const cardStyle = st === 'HADIR'
          ? 'bg-emerald-500/[0.08] border-emerald-500/35'
          : st === 'CADANGAN'
            ? 'bg-amber-500/[0.08] border-amber-500/35'
            : 'bg-kpr-elevated/70 border-kpr-border hover:border-white/15';

        return `
          <div class="rounded-xl border p-2.5 flex flex-col gap-2 transition ${cardStyle}">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 cursor-pointer flex-1" onclick="openPlayerProfileModal('${sPid}')">
                <img src="${getPlayerPhotoForTeam(p, teamOfPlayer, week, prefPos) || buildAvatarDataUri(p.name, teamOfPlayer ? teamOfPlayer.color : '#ec4899')}" alt="${escapeHtml(p.name)}" class="w-8 h-8 rounded-full object-cover shrink-0" />
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white truncate hover:text-pink-400 transition">${escapeHtml(p.name)}</div>
                  <div class="text-[10px] text-zinc-400 flex items-center gap-1 truncate">
                    <span>${prefPos}</span>
                    ${teamOfPlayer ? `<span>•</span><span class="inline-flex items-center gap-1 text-zinc-200 font-semibold truncate"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color:${teamOfPlayer.color || '#ec4899'};"></span>${escapeHtml(teamOfPlayer.name)}</span>` : ''}
                  </div>
                </div>
              </div>
              ${!allowEdit ? `
                <span class="shrink-0 px-2.5 py-1 rounded-lg border text-[10px] font-extrabold bg-amber-500/15 border-amber-500/40 text-amber-300">Cadangan</span>
              ` : ''}
            </div>
            ${allowEdit ? `
              <div class="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onclick="setPlayerAttendance('${sPid}', 'HADIR')"
                  class="py-1.5 px-1.5 rounded-lg border text-[10.5px] font-extrabold transition text-center ${
                    st === 'HADIR'
                      ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200 shadow-sm'
                      : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-400 hover:text-white'
                  }"
                >Hadir</button>
                <button
                  type="button"
                  onclick="setPlayerAttendance('${sPid}', 'CADANGAN')"
                  class="py-1.5 px-1.5 rounded-lg border text-[10.5px] font-extrabold transition text-center ${
                    st === 'CADANGAN'
                      ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 shadow-sm'
                      : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-400 hover:text-white'
                  }"
                >Cadangan</button>
                <button
                  type="button"
                  onclick="setPlayerAttendance('${sPid}', 'BELUM')"
                  class="py-1.5 px-1.5 rounded-lg border text-[10.5px] font-extrabold transition text-center ${
                    st === 'BELUM'
                      ? 'bg-zinc-700/80 border-zinc-500 text-white shadow-sm'
                      : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-400 hover:text-white'
                  }"
                >Belum</button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
    }
  }

  // 2. Pemain Hadir Belum Masuk Tim Pekan Ini (Otomatis terfilter hanya pemain yang Hadir)
  const assignedIds = new Set(Object.keys(playerTeamMap));
  const unassigned = players.filter((p) => week.attendance[String(p.id)] === 'HADIR' && !assignedIds.has(String(p.id)));
  const notAttendingCount = players.filter((p) => week.attendance[String(p.id)] !== 'HADIR' && !assignedIds.has(String(p.id))).length;

  const unassignedPanelEl = document.getElementById('unassigned-players-panel');
  if (unassignedPanelEl) {
    if (!allowEdit && unassigned.length === 0) {
      unassignedPanelEl.classList.add('hidden');
    } else {
      unassignedPanelEl.classList.remove('hidden');
    }
  }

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

  // 3. Daftar Skuad Tim Pekan Ini (Tampilan Klasik Winning Eleven / PES Formation Board)
  const careerMap = {};
  computePlayersStats(store.appState.weeks || []).forEach((s) => {
    careerMap[String(s.player.id)] = s;
  });

  const gridEl = document.getElementById('teams-roster-grid');
  gridEl.innerHTML = week.teams.map((team) => {
    const otherTeams = week.teams.filter((ot) => ot.id !== team.id);
    const sortedRoster = sortTeamRosterPES(team, careerMap);
    const formationStr = computePESFormationString(sortedRoster);
    const badgeMode = (store.pesTeamBadgeModes && store.pesTeamBadgeModes[String(team.id)]) || 'pos';
    const isRatingMode = badgeMode === 'rating';
    const ratedPlayers = sortedRoster.filter((r) => r.hasMatches);
    const teamRatings = (ratedPlayers.length > 0 ? ratedPlayers : sortedRoster).map((r) => r.avgR);
    const teamAvg = teamRatings.length > 0
      ? Math.round((teamRatings.reduce((a, b) => a + b, 0) / teamRatings.length) * 10) / 10
      : 0;

    const miniDotsPreview = sortedRoster.slice(0, 12).map((r) => {
      const col = PES_POS_COLORS[r.pos] || PES_POS_COLORS.MID;
      return `<span class="w-2.5 h-2.5 rounded-full border border-black/80 shadow-sm inline-block" style="background-color:${col.dot};"></span>`;
    }).join('');

    return `
      <div class="pes-board-frame rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        <!-- Header Tim (Logo + Nama + Tombol PNG / Edit) -->
        <div class="pes-board-header px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            ${allowEdit ? `
            <div onclick="triggerQuickTeamLogo('${team.id}')" title="Klik untuk ganti foto logo tim" class="relative group cursor-pointer shrink-0">
              ${renderTeamCrestHTML(team, 'w-9 h-9 rounded-lg shadow border border-white/25', 'text-xs')}
              <div class="absolute inset-0 rounded-lg bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                <i class="fa-solid fa-camera text-white text-[10px]"></i>
              </div>
            </div>` : renderTeamCrestHTML(team, 'w-9 h-9 rounded-lg shadow border border-white/25 shrink-0', 'text-xs')}
            <div class="min-w-0 flex-1">
              <h3 class="text-base sm:text-lg font-black text-white tracking-tight truncate drop-shadow">${escapeHtml(team.name)}</h3>
            </div>
          </div>

          <div class="flex items-center justify-end gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-white/10">
            <button type="button" onclick="previewTeamsSquadPNG('${team.id}')" class="w-8 h-8 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 flex items-center justify-center transition" title="Preview PNG Tim Ini" aria-label="Preview PNG Tim Ini">
              <i class="fa-solid fa-eye text-xs"></i>
            </button>
            <button type="button" onclick="downloadSingleTeamSquadPNG('${team.id}')" class="w-8 h-8 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/45 text-emerald-200 flex items-center justify-center transition" title="Unduh PNG Tim Ini" aria-label="Unduh PNG Tim Ini">
              <i class="fa-solid fa-download text-xs"></i>
            </button>
            <button type="button" onclick="shareSingleTeamSquadToWA('${team.id}')" class="w-8 h-8 rounded-lg bg-green-600/25 hover:bg-green-600/40 border border-green-400/45 text-green-200 flex items-center justify-center transition" title="Kirim Gambar & Keterangan Tim ke WhatsApp" aria-label="Kirim ke WhatsApp">
              <i class="fa-brands fa-whatsapp text-sm"></i>
            </button>
            ${allowEdit ? `
              <button type="button" onclick="openTeamModal('${team.id}')" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 text-xs flex items-center justify-center transition" title="Edit Nama, Warna & Logo Tim" aria-label="Edit Tim">
                <i class="fa-solid fa-pen"></i>
              </button>
              ${week.teams.length > 2 ? `
                <button type="button" onclick="deleteTeam('${team.id}')" class="w-8 h-8 rounded-lg bg-rose-950/80 hover:bg-rose-800/80 text-rose-300 text-xs flex items-center justify-center transition" title="Hapus Tim" aria-label="Hapus Tim">
                  <i class="fa-solid fa-trash"></i>
                </button>
              ` : ''}
            ` : ''}
          </div>
        </div>

        <!-- Bar Formasi Klasik (L2 | 4-3-3 | R2) -->
        <div class="pes-maroon-bar px-3 py-1.5 flex items-center justify-between text-xs font-black tracking-wider">
          <span class="pes-shoulder-pill">◄ L2</span>
          <span class="text-white text-sm tracking-widest drop-shadow">${escapeHtml(formationStr)}</span>
          <span class="pes-shoulder-pill">R2 ►</span>
        </div>

        <!-- Mini Lapangan Horizontal (Arah Serang Kiri ke Kanan) -->
        <div class="bg-[#1b3319] p-2 border-y border-black/80">
          <div class="rounded overflow-hidden border border-[#8fb388]/40 shadow-inner">
            ${renderPESPitchSVG(sortedRoster)}
          </div>
        </div>

        <!-- Bar Status Skuad & Rating (Klasik Remp / Strat) -->
        <div class="bg-[#121318] px-3 py-1.5 flex items-center justify-between gap-2 border-b border-black">
          <div class="flex items-center gap-1 flex-wrap max-w-[45%]">
            ${miniDotsPreview || '<span class="text-[10px] text-zinc-500 italic">Kosong</span>'}
          </div>
          <div class="flex items-center gap-3 text-[11px] font-black tracking-wide">
            <span class="text-zinc-200">Skuad.<span class="text-amber-300 ml-0.5">${sortedRoster.length}</span></span>
            <span class="text-zinc-200">Avg.<span class="ml-1 px-1.5 py-0.5 rounded text-[10px] text-white" style="background-color:${teamAvg > 0 ? getRatingBadgeHex(teamAvg) : '#3f3f46'};">${teamAvg > 0 ? formatRatingComma(teamAvg) : '-'}</span></span>
          </div>
        </div>

        <!-- Bar L1 / LINEUP / R1 (Aktif: ganti tampilan Posisi ↔ Rating Akumulasi) -->
        <div class="pes-maroon-bar px-3 py-1 flex items-center justify-between text-[11px] font-black tracking-wider">
          <button type="button" onclick="toggleTeamRosterBadgeMode('${team.id}')" class="pes-shoulder-pill hover:brightness-125 active:scale-95 cursor-pointer transition" title="Ganti tampilan Posisi ↔ Rating Akumulasi" aria-label="Ganti tampilan ke Posisi atau Rating Akumulasi">◄ L1</button>
          <span class="text-zinc-100 uppercase tracking-widest text-[10px]">${isRatingMode ? 'RATING AKUMULASI' : 'POSISI PEMAIN'}</span>
          <button type="button" onclick="toggleTeamRosterBadgeMode('${team.id}')" class="pes-shoulder-pill hover:brightness-125 active:scale-95 cursor-pointer transition" title="Ganti tampilan Posisi ↔ Rating Akumulasi" aria-label="Ganti tampilan ke Posisi atau Rating Akumulasi">R1 ►</button>
        </div>

        <!-- Tabel Daftar Pemain Klasik PES/WE -->
        <div class="pes-roster-table flex-1">
          ${sortedRoster.length === 0 ? `
            <div class="text-center py-8 px-4 text-xs font-bold text-zinc-700">
              Belum ada pemain di tim ini. Tandai pemain Hadir di atas lalu masukkan ke tim.
            </div>
          ` : sortedRoster.map((item) => {
            const { pid, player: p, pos: currentPos, number: shirtNum, avgR, hasMatches } = item;
            const posCol = PES_POS_COLORS[currentPos] || PES_POS_COLORS.MID;
            const ratingLabel = hasMatches ? formatRatingComma(avgR) : '-';
            const ratingBg = hasMatches ? getRatingBadgeHex(avgR) : '#3f3f46';
            return `
              <div class="pes-roster-row flex ${allowEdit ? 'flex-col sm:flex-row sm:items-center' : 'items-center'} justify-between gap-1.5 px-2 py-1.5">
                <div class="flex items-center min-w-0 flex-1 w-full sm:w-auto cursor-pointer group" onclick="openPlayerProfileModal('${p.id}')" title="Klik untuk lihat Kartu Profil ${escapeHtml(p.name)}">
                  ${isRatingMode ? `
                    <div class="pes-pos-badge shrink-0 tabular-nums" style="background:${ratingBg};border-bottom-color:${posCol.bar};" title="Rating Akumulasi ${escapeHtml(p.name)}: ${ratingLabel} (${escapeHtml(currentPos)})">
                      ${ratingLabel}
                    </div>
                  ` : `
                    <div class="pes-pos-badge shrink-0" style="border-bottom-color:${posCol.bar};" title="Posisi: ${escapeHtml(currentPos)}">
                      ${escapeHtml(currentPos)}
                    </div>
                  `}
                  <div class="pes-num-col shrink-0">${escapeHtml(shirtNum)}</div>
                  <div class="pes-name-col truncate group-hover:text-pink-800 transition">
                    ${escapeHtml(p.name)}
                  </div>
                </div>

                ${allowEdit ? `
                <div class="flex items-center justify-end gap-1 shrink-0 w-full sm:w-auto pt-1 sm:pt-0 border-t border-black/10 sm:border-t-0 sm:pl-1">
                  <select onchange="updatePlayerTeamPos('${team.id}', '${pid}', this.value)" title="Atur Posisi Pemain di Tim" class="bg-zinc-900/95 border border-zinc-700 text-amber-300 text-[10px] font-extrabold rounded px-1.5 py-0.5 focus:outline-none">
                    <option value="GK" ${currentPos === 'GK' ? 'selected' : ''}>GK</option>
                    <option value="DEF" ${currentPos === 'DEF' ? 'selected' : ''}>DEF</option>
                    <option value="MID" ${currentPos === 'MID' ? 'selected' : ''}>MID</option>
                    <option value="FWD" ${currentPos === 'FWD' ? 'selected' : ''}>FWD</option>
                  </select>

                  ${otherTeams.length > 0 ? `
                    <select onchange="if(this.value) transferPlayerInWeek('${pid}', '${team.id}', this.value)" title="Transfer ke tim lain" class="bg-zinc-900/95 border border-zinc-700 text-zinc-200 text-[10px] font-semibold rounded px-1.5 py-0.5 focus:outline-none max-w-[110px] sm:max-w-[92px]">
                      <option value="">⇄ Tim</option>
                      ${otherTeams.map((ot) => `<option value="${ot.id}">→ ${escapeHtml(ot.name)}</option>`).join('')}
                    </select>
                  ` : ''}

                  <button type="button" onclick="removePlayerFromTeam('${team.id}', '${pid}')" class="w-6 h-6 rounded bg-zinc-900/85 hover:bg-rose-700 text-zinc-300 hover:text-white text-[10px] flex items-center justify-center transition" title="Keluarkan dari Tim">
                    <i class="fa-solid fa-user-minus"></i>
                  </button>
                </div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  applyTransferSubViewVisibility();
}

export function setTransferSubView(view) {
  store.transferSubView = view || 'ALL';
  applyTransferSubViewVisibility();
}

function applyTransferSubViewVisibility() {
  const view = store.transferSubView || 'ALL';
  const actionsEl = document.getElementById('transfer-actions-panel');
  const rsvpEl = document.getElementById('transfer-rsvp-panel');
  const unassignedEl = document.getElementById('unassigned-players-panel');
  const teamsEl = document.getElementById('teams-roster-grid');

  if (actionsEl) actionsEl.classList.toggle('hidden', !(view === 'ALL' || view === 'ACTIONS'));
  if (rsvpEl) rsvpEl.classList.toggle('hidden', !(view === 'ALL' || view === 'RSVP'));
  if (teamsEl) teamsEl.classList.toggle('hidden', !(view === 'ALL' || view === 'TEAMS'));

  if (unassignedEl) {
    if (view === 'UNASSIGNED') {
      unassignedEl.classList.remove('hidden');
    } else if (view !== 'ALL') {
      unassignedEl.classList.add('hidden');
    }
  }

  document.querySelectorAll('.transfer-subview-btn').forEach((btn) => {
    const active = btn.dataset.tsubview === view;
    btn.className = `transfer-subview-btn shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition ${
      active
        ? 'bg-pink-600 text-white border-pink-400 shadow-md shadow-pink-600/25'
        : 'bg-kpr-elevated text-zinc-300 border-kpr-border hover:bg-zinc-800 hover:text-white'
    }`;
  });
}

export function toggleTeamRosterBadgeMode(teamId) {
  if (!store.pesTeamBadgeModes || typeof store.pesTeamBadgeModes !== 'object') {
    store.pesTeamBadgeModes = {};
  }
  const key = String(teamId);
  store.pesTeamBadgeModes[key] = store.pesTeamBadgeModes[key] === 'rating' ? 'pos' : 'rating';
  renderTransferTab();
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
  const sPid = String(playerId);
  if (!week.attendance) week.attendance = {};

  const inTeam = (week.teams || []).find((t) => (t.playerIds || []).some((id) => String(id) === sPid));
  if (inTeam && status !== 'HADIR') {
    const label = status === 'CADANGAN' ? 'Cadangan' : 'Belum';
    showToast(`${getPlayerById(sPid).name} sudah masuk tim ${inTeam.name}. Keluarkan dari tim terlebih dahulu untuk mengubah ke ${label}.`, 'info');
    return;
  }

  week.attendance[sPid] = status;
  if (status !== 'HADIR') {
    const paidRec = week.finance && week.finance.payments && week.finance.payments[sPid];
    if (paidRec && paidRec.status !== 'LUNAS' && !paidRec.customAmount) {
      delete week.finance.payments[sPid];
    }
  }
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
