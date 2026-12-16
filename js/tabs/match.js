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
  triggerRenderAll
} from '../state.js';
import { canManageLeague, canInputScore } from '../auth.js';
import { saveState } from '../backend.js';
import {
  getMatchEffectiveScores,
  evaluateMatchRatingsAndMOTM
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
  showToast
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
  if (!canInputScore()) return;
  const week = getActiveWeek();
  if (!week) return;
  const match = (week.matches || []).find((m) => m.id === matchId);
  if (!match) return;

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
  if (homeChips.length === 0 && awayChips.length === 0) return '';

  return `
    <div class="rounded-2xl bg-black/35 border border-white/[0.08] p-3 sm:p-3.5 space-y-2.5">
      <div class="text-[10px] font-black uppercase tracking-wider text-zinc-400 flex flex-wrap items-center justify-between gap-1.5">
        <span><i class="fa-solid fa-bolt text-pink-400 mr-1.5"></i>Ringkasan Kejadian Match</span>
        ${allowScoreEdit ? `<span class="text-[9.5px] font-semibold text-zinc-500 whitespace-nowrap">Klik (−) untuk kurangi</span>` : ''}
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
    </div>
  `;
}

function renderQuickEventInputPanel(match, homeTeam, awayTeam, ratedHome, ratedAway) {
  if (quickEventState.matchId !== match.id) {
    quickEventState.matchId = match.id;
  }
  const activeSide = quickEventState.side === 'away' ? 'away' : 'home';
  const activeType = quickEventState.type || 'goals';
  const sidePlayers = activeSide === 'home' ? ratedHome : ratedAway;

  const posRank = { FWD: 0, MID: 1, DEF: 2, GK: 3 };
  const sortedSidePlayers = [...(sidePlayers || [])].sort(
    (a, b) => (posRank[a.pos] ?? 9) - (posRank[b.pos] ?? 9) || getPlayerById(a.playerId).name.localeCompare(getPlayerById(b.playerId).name)
  );

  const eventTabs = [
    { key: 'goals', label: 'Gol', icon: getSoccerBallSVG(13), activeCls: 'bg-pink-600 text-white border-pink-400 shadow-md shadow-pink-600/25' },
    { key: 'assists', label: 'Assist', icon: getAdidasBootSVG(14), activeCls: 'bg-sky-600 text-white border-sky-400 shadow-md shadow-sky-600/25' },
    { key: 'yellowCards', label: 'KK', icon: getCardSVG('yellow', 11), activeCls: 'bg-amber-500 text-black border-amber-300 shadow-md shadow-amber-500/25' },
    { key: 'redCards', label: 'KM', icon: getCardSVG('red', 11), activeCls: 'bg-red-600 text-white border-red-400 shadow-md shadow-red-600/25' },
    { key: 'ownGoals', label: 'OG', icon: getOwnGoalBallSVG(12), activeCls: 'bg-rose-600 text-white border-rose-400 shadow-md shadow-rose-600/25' }
  ];

  const actionLabels = {
    goals: 'Catat Gol',
    assists: 'Catat Assist',
    yellowCards: 'Catat KK',
    redCards: 'Catat KM',
    ownGoals: 'Catat OG'
  };

  const playerOptions = sortedSidePlayers.map((entry) => {
    const p = getPlayerById(entry.playerId);
    return `<option value="${entry.playerId}">${escapeHtml(p.name)} (${entry.pos})</option>`;
  }).join('');

  return `
    <form onsubmit="submitQuickMatchEvent(event, '${match.id}')" class="rounded-2xl bg-gradient-to-br from-pink-500/[0.08] via-zinc-950/90 to-zinc-950/90 border border-pink-500/30 p-3.5 sm:p-4 space-y-3 shadow-lg">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs font-black text-white flex items-center gap-2">
          <span class="w-6 h-6 rounded-lg bg-pink-600/25 border border-pink-500/40 text-pink-300 flex items-center justify-center text-[11px]">
            <i class="fa-solid fa-bolt"></i>
          </span>
          <span>Input Cepat Kejadian Match</span>
        </div>
        <span class="text-[10.5px] text-zinc-400 font-semibold">Tanpa perlu scroll cari nama pemain di bawah</span>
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
        <div class="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
          Belum ada pemain di lineup <strong>${escapeHtml(activeSide === 'home' ? homeTeam.name : awayTeam.name)}</strong>. Masukkan pemain ke tim terlebih dahulu.
        </div>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div class="${activeType === 'goals' ? 'sm:col-span-5' : 'sm:col-span-9'}">
            <label for="quick-event-player-select" class="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
              ${activeType === 'goals' ? 'Pencetak Gol' : activeType === 'assists' ? 'Pemberi Assist' : activeType === 'ownGoals' ? 'Pemain Own Goal' : 'Pemain Penerima Kartu'}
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
        <button onclick="selectMatch('${m.id}')" class="text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
          isSelected
            ? 'bg-pink-600/20 border-pink-500 text-white shadow-md shadow-pink-600/15'
            : 'bg-kpr-elevated/70 border-kpr-border text-zinc-300 hover:border-zinc-600'
        }">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 mb-1">
              <span class="text-[10px] font-black uppercase tracking-wider ${isSelected ? 'text-pink-400' : 'text-zinc-500'}">
                #${originalIdx + 1}
              </span>
              <span class="px-1.5 py-0.2 rounded text-[9px] font-extrabold ${m.played ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}">
                ${m.played ? 'FT' : 'JADWAL'}
              </span>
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
  const allowScoreEdit = canInputScore();

  boardContainer.innerHTML = `
    <div class="bg-kpr-card rounded-2xl border border-kpr-border overflow-hidden shadow-xl">
      <!-- Scoreboard Header -->
      <div class="bg-gradient-to-r from-zinc-900 via-kpr-elevated to-zinc-900 p-4 sm:p-6 border-b border-kpr-border space-y-4">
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

            ${canInputScore() ? `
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
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button onclick="shareMatchWhatsApp('${match.id}', true)" class="w-9 h-9 rounded-xl bg-green-600/20 hover:bg-green-600/30 border border-green-500/40 text-green-300 text-base flex items-center justify-center transition" title="Teruskan Rekap Skor Match ke WhatsApp" aria-label="Kirim ke WhatsApp">
              <i class="fa-brands fa-whatsapp"></i>
            </button>
            <button onclick="viewMatchInfografis('${match.id}')" class="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition">
              <i class="fa-solid fa-chart-pie"></i>
              <span>Statistic</span>
            </button>
            ${canManageLeague() ? `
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
                ${scores.homeCS ? '<span class="text-emerald-400 font-bold whitespace-nowrap">Clean Sheet</span>' : `<span class="whitespace-nowrap">Kebobolan ${scores.awayScore}</span>`}
              </div>
            </div>
            ${renderTeamCrestHTML(homeTeam, 'w-10 h-10 sm:w-11 sm:h-11 rounded-2xl shadow-lg shrink-0', 'text-xs sm:text-sm')}
          </div>

          <div class="flex flex-col items-center justify-center shrink-0">
            <div class="px-3.5 sm:px-6 py-2 sm:py-2.5 rounded-2xl bg-black/70 border border-white/10 flex items-center gap-2.5 sm:gap-4 shadow-inner whitespace-nowrap tabular-nums">
              <span class="text-2xl sm:text-4xl font-black text-white">${scores.homeScore}</span>
              <span class="text-sm sm:text-lg font-bold text-zinc-500">:</span>
              <span class="text-2xl sm:text-4xl font-black text-white">${scores.awayScore}</span>
            </div>
            <span class="text-[9.5px] sm:text-[10px] text-zinc-500 mt-1.5 font-semibold text-center whitespace-nowrap">Otomatis dari Gol &amp; OG</span>
          </div>

          <div class="flex flex-col-reverse sm:flex-row items-center justify-start gap-1.5 sm:gap-2.5 text-center sm:text-left min-w-0">
            ${renderTeamCrestHTML(awayTeam, 'w-10 h-10 sm:w-11 sm:h-11 rounded-2xl shadow-lg shrink-0', 'text-xs sm:text-sm')}
            <div class="min-w-0">
              <div class="text-xs sm:text-lg font-black text-white leading-tight truncate">${escapeHtml(awayTeam.name)}</div>
              <div class="text-[10px] sm:text-[11px] text-zinc-400 mt-0.5 flex flex-col sm:flex-row sm:items-center sm:justify-start sm:gap-1 leading-tight">
                <span class="whitespace-nowrap">${ratedAway.length} Pemain</span>
                <span class="hidden sm:inline">•</span>
                ${scores.awayCS ? '<span class="text-emerald-400 font-bold whitespace-nowrap">Clean Sheet</span>' : `<span class="whitespace-nowrap">Kebobolan ${scores.homeScore}</span>`}
              </div>
            </div>
          </div>
        </div>

        <!-- MOTM Banner -->
        ${motm && motmPlayer ? `
          <div onclick="openPlayerProfileModal('${motmPlayer.id}')" class="cursor-pointer max-w-2xl mx-auto rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/20 to-amber-500/15 border border-amber-400/40 px-4 py-3 flex items-center justify-between gap-3 motm-glow hover:border-amber-300 transition">
            <div class="flex items-center gap-3 min-w-0 flex-1">
              <div class="relative shrink-0">
                <img src="${motmPlayer.photo || buildAvatarDataUri(motmPlayer.name, motmTeam.color)}" alt="${escapeHtml(motmPlayer.name)}" class="w-11 h-11 rounded-full object-cover border-2 border-amber-400" />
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
        ${allowScoreEdit ? renderQuickEventInputPanel(match, homeTeam, awayTeam, ratedHome, ratedAway) : ''}
        ${renderQuickMatchEventsSummary(match, homeTeam, awayTeam, ratedHome, ratedAway, allowScoreEdit)}
      </div>

      <!-- Visual Soccer Pitch Board -->
      <div class="p-3 sm:p-6 soccer-pitch-bg">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          ${renderSideFormationColumn(week, match, 'home', homeTeam, ratedHome, scores.homeCS, motm)}
          ${renderSideFormationColumn(week, match, 'away', awayTeam, ratedAway, scores.awayCS, motm)}
        </div>
      </div>
    </div>
  `;
  document.dispatchEvent(new CustomEvent('kpr:sync-selects'));
}

function renderStatControl(matchId, side, playerId, field, value, iconHtml, label, accentClass, allowScoreEdit, activeBorderClass = 'border-white/20', compact = false) {
  const num = Number(value) || 0;
  const isActive = num > 0;
  return `
    <div class="min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between bg-zinc-900/95 border ${isActive ? activeBorderClass : 'border-white/[0.06]'} rounded-xl ${compact ? 'px-1.5 sm:px-2.5 py-1.5 gap-1' : 'px-2.5 py-1.5 gap-1.5'} transition">
      <span class="${isActive ? 'text-white' : 'text-zinc-300'} font-bold flex items-center justify-center sm:justify-start gap-1 text-[10.5px] sm:text-[11px] leading-none whitespace-nowrap">
        <span class="shrink-0 inline-flex items-center justify-center">${iconHtml}</span>
        <span>${label}</span>
      </span>
      <div class="flex items-center justify-center ${compact ? 'gap-1 sm:gap-1.5' : 'gap-1.5'} shrink-0">
        ${allowScoreEdit ? `<button type="button" onclick="updatePlayerMatchStat('${matchId}', '${side}', '${playerId}', '${field}', -1)" class="stat-stepper-btn bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs" aria-label="Kurangi ${label}">-</button>` : ''}
        <span class="font-black ${isActive ? 'text-white' : 'text-zinc-300'} ${compact ? 'min-w-[14px] sm:min-w-[18px]' : 'min-w-[18px]'} text-center text-xs tabular-nums">${num}</span>
        ${allowScoreEdit ? `<button type="button" onclick="updatePlayerMatchStat('${matchId}', '${side}', '${playerId}', '${field}', 1)" class="stat-stepper-btn ${accentClass} text-white text-xs" aria-label="Tambah ${label}">+</button>` : ''}
      </div>
    </div>
  `;
}

function renderSideFormationColumn(week, match, side, team, ratedPlayers, isCleanSheet, motm) {
  const grouped = {
    FWD: ratedPlayers.filter((p) => p.pos === 'FWD'),
    MID: ratedPlayers.filter((p) => p.pos === 'MID'),
    DEF: ratedPlayers.filter((p) => p.pos === 'DEF'),
    GK: ratedPlayers.filter((p) => p.pos === 'GK')
  };

  const lines = side === 'home'
    ? [
        { key: 'FWD', label: 'Penyerang (FWD)', list: grouped.FWD },
        { key: 'MID', label: 'Tengah (MID)', list: grouped.MID },
        { key: 'DEF', label: 'Defender (DEF)', list: grouped.DEF },
        { key: 'GK', label: 'Keeper (GK)', list: grouped.GK }
      ]
    : [
        { key: 'GK', label: 'Keeper (GK)', list: grouped.GK },
        { key: 'DEF', label: 'Defender (DEF)', list: grouped.DEF },
        { key: 'MID', label: 'Tengah (MID)', list: grouped.MID },
        { key: 'FWD', label: 'Penyerang (FWD)', list: grouped.FWD }
      ];

  const inLineupIds = new Set(ratedPlayers.map((x) => String(x.playerId)));
  const att = week.attendance || {};
  const teamMemberIds = new Set((team.playerIds || []).map((id) => String(id)));
  const availablePlayers = store.appState.players.filter((p) => {
    const sPid = String(p.id);
    if (inLineupIds.has(sPid)) return false;
    return att[sPid] === 'HADIR' || teamMemberIds.has(sPid);
  });
  const allowScoreEdit = canInputScore();
  const allowFormationEdit = canManageLeague();

  return `
    <div class="rounded-2xl bg-zinc-950/75 border border-white/10 backdrop-blur-sm p-3.5 sm:p-4 space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
        <div class="flex items-center gap-2">
          ${renderTeamCrestHTML(team, 'w-7 h-7 rounded-lg', 'text-[10px]')}
          <h4 class="text-sm font-black text-white">${escapeHtml(team.name)}</h4>
        </div>
        ${allowFormationEdit ? `
        <button onclick="toggleCleanSheetOverride('${match.id}', '${side}')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1.5 ${
          isCleanSheet
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-white'
        }" title="Klik untuk ubah status Clean Sheet tim ini">
          <i class="fa-solid fa-shield"></i>
          <span>CS: ${isCleanSheet ? 'AKTIF' : 'TIDAK'}</span>
        </button>` : `
        <span class="px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 ${
          isCleanSheet
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
        }">
          <i class="fa-solid fa-shield"></i>
          <span>CS: ${isCleanSheet ? 'AKTIF' : 'TIDAK'}</span>
        </span>`}
      </div>

      <div class="space-y-3">
        ${lines.map((line) => `
          <div class="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5">
            <div class="flex items-center justify-between mb-2">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">${line.label}</span>
              <span class="text-[10px] text-zinc-500">${line.list.length} pemain</span>
            </div>
            ${line.list.length === 0 ? `
              <div class="text-center py-2 text-[11px] text-zinc-600 italic">Tidak ada pemain di lini ini</div>
            ` : `
              <div class="grid grid-cols-1 gap-2.5">
                ${line.list.map((entry) => {
                  const player = getPlayerById(entry.playerId);
                  const isMotm = motm && motm.playerId === entry.playerId && motm.side === side;
                  const badgeBg = getRatingBadgeHex(entry.rating);
                  const hasExtraBadges = (entry.ownGoals || 0) > 0 || (entry.yellowCards || 0) > 0 || (entry.redCards || 0) > 0;
                  return `
                    <div class="rounded-xl p-2.5 border transition ${
                      isMotm
                        ? 'bg-amber-500/15 border-amber-400/60 shadow-md shadow-amber-500/10'
                        : 'bg-kpr-card/90 border-kpr-border hover:border-zinc-700'
                    }">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0 cursor-pointer" onclick="openPlayerProfileModal('${player.id}')" title="Lihat Profil & Statistik Karier">
                          <div class="relative shrink-0">
                            <img src="${player.photo || buildAvatarDataUri(player.name, team.color)}" alt="${escapeHtml(player.name)}" class="w-9 h-9 rounded-full object-cover border border-white/20" />
                            ${isMotm ? `<span class="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-amber-400 text-black text-[8px] flex items-center justify-center font-black"><i class="fa-solid fa-crown"></i></span>` : ''}
                          </div>
                          <div class="min-w-0">
                            <div class="text-xs font-extrabold text-white truncate hover:text-pink-400 transition">${escapeHtml(player.name)}</div>
                            <div class="flex items-center gap-1 mt-0.5 flex-wrap">
                              ${allowFormationEdit ? `
                              <select onclick="event.stopPropagation()" onchange="updatePlayerMatchPos('${match.id}', '${side}', '${entry.playerId}', this.value)" class="bg-zinc-900 border border-zinc-700 text-[10px] font-bold text-zinc-300 rounded px-1 py-0.5 focus:outline-none">
                                <option value="GK" ${entry.pos === 'GK' ? 'selected' : ''}>GK</option>
                                <option value="DEF" ${entry.pos === 'DEF' ? 'selected' : ''}>DEF</option>
                                <option value="MID" ${entry.pos === 'MID' ? 'selected' : ''}>MID</option>
                                <option value="FWD" ${entry.pos === 'FWD' ? 'selected' : ''}>FWD</option>
                              </select>` : `
                              <span class="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-bold text-zinc-300">${entry.pos}</span>`}
                              ${entry.csEligible ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-black">+CS</span>` : ''}
                              ${(entry.yellowCards || 0) > 0 ? `<span class="inline-flex items-center">${getCardSVG('yellow', 11)}</span>` : ''}
                              ${(entry.redCards || 0) > 0 ? `<span class="inline-flex items-center">${getCardSVG('red', 11)}</span>` : ''}
                              ${(entry.ownGoals || 0) > 0 ? `<span class="px-1 rounded bg-rose-500/20 text-rose-300 text-[9px] font-black">OG:${entry.ownGoals}</span>` : ''}
                            </div>
                          </div>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          <div class="px-2 py-1 rounded-full text-xs font-black text-white shadow" style="background-color: ${badgeBg};">
                            ${formatRatingComma(entry.rating)}
                          </div>
                          ${allowFormationEdit ? `
                          <button onclick="removePlayerFromMatchLineup('${match.id}', '${side}', '${entry.playerId}')" class="text-zinc-500 hover:text-rose-400 text-xs p-1" title="Keluarkan dari match">
                            <i class="fa-solid fa-xmark"></i>
                          </button>` : ''}
                        </div>
                      </div>

                      <!-- Primary Stats: Goal & Assist -->
                      <div class="mt-2.5 pt-2.5 border-t border-white/5 grid grid-cols-2 gap-2">
                        ${renderStatControl(match.id, side, entry.playerId, 'goals', entry.goals, getSoccerBallSVG(14), 'Goal', 'bg-pink-600 hover:bg-pink-500', allowScoreEdit, 'border-pink-500/45 bg-pink-500/10')}
                        ${renderStatControl(match.id, side, entry.playerId, 'assists', entry.assists, getAdidasBootSVG(15), 'Assist', 'bg-sky-600 hover:bg-sky-500', allowScoreEdit, 'border-sky-500/45 bg-sky-500/10')}
                      </div>

                      <!-- Extra Stats: OG / KK / KM -->
                      ${(allowScoreEdit || hasExtraBadges) ? `
                      <div class="stat-compact-grid mt-2 grid grid-cols-3 gap-1.5 sm:gap-2">
                        ${renderStatControl(match.id, side, entry.playerId, 'ownGoals', entry.ownGoals, getOwnGoalBallSVG(12), 'OG', 'bg-rose-600 hover:bg-rose-500', allowScoreEdit, 'border-rose-500/45 bg-rose-500/10', true)}
                        ${renderStatControl(match.id, side, entry.playerId, 'yellowCards', entry.yellowCards, getCardSVG('yellow', 11), 'KK', 'bg-amber-600 hover:bg-amber-500', allowScoreEdit, 'border-amber-500/45 bg-amber-500/10', true)}
                        ${renderStatControl(match.id, side, entry.playerId, 'redCards', entry.redCards, getCardSVG('red', 11), 'KM', 'bg-red-600 hover:bg-red-500', allowScoreEdit, 'border-red-500/45 bg-red-500/10', true)}
                      </div>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        `).join('')}
      </div>

      ${allowFormationEdit && availablePlayers.length > 0 ? `
        <div class="pt-2 border-t border-white/10 flex items-center gap-2">
          <select id="add-lineup-sel-${side}" class="flex-1 bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none">
            <option value="">+ Tambah pemain ke formasi tim...</option>
            ${availablePlayers.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} ${p.number ? '(#' + p.number + ')' : ''}</option>`).join('')}
          </select>
          <button onclick="addPlayerToMatchLineup('${match.id}', '${side}')" class="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-pink-600 text-white text-xs font-bold transition">
            Tambah
          </button>
        </div>
      ` : ''}
    </div>
  `;
}

export function selectMatch(matchId) {
  store.appState.activeMatchId = matchId;
  saveState();
  renderMatchTab();
}

export function viewMatchInfografis(matchId) {
  store.appState.activeMatchId = matchId;
  store.infografisMode = 'match';
  store.infografisTemplate = 'pitch';
  saveState();
  if (typeof window.switchTab === 'function') window.switchTab('infografis');
}

export function updatePlayerMatchStat(matchId, side, playerId, field, delta) {
  if (!canInputScore()) return;
  const week = getActiveWeek();
  const match = week.matches.find((m) => m.id === matchId);
  if (!match) return;
  const entry = match.lineups[side].find((x) => String(x.playerId) === String(playerId));
  if (!entry) return;
  const maxVal = field === 'redCards' ? 1 : field === 'yellowCards' ? 2 : 99;
  entry[field] = Math.min(maxVal, Math.max(0, (Number(entry[field]) || 0) + delta));
  saveState();
  renderMatchTab();
}

export function updatePlayerMatchPos(matchId, side, playerId, newPos) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const match = week.matches.find((m) => m.id === matchId);
  if (!match) return;
  const entry = match.lineups[side].find((x) => String(x.playerId) === String(playerId));
  if (!entry) return;
  entry.pos = newPos;
  saveState();
  renderMatchTab();
}

export function removePlayerFromMatchLineup(matchId, side, playerId) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const match = week.matches.find((m) => m.id === matchId);
  if (!match) return;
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
  if (!canManageLeague()) return;
  const sel = document.getElementById(`add-lineup-sel-${side}`);
  if (!sel || !sel.value) return;
  const week = getActiveWeek();
  const match = week.matches.find((m) => m.id === matchId);
  if (!match) return;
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

export function toggleCleanSheetOverride(matchId, side) {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const match = week.matches.find((m) => m.id === matchId);
  if (!match) return;
  const scores = getMatchEffectiveScores(match);
  if (side === 'home') match.homeCleanSheetOverride = !scores.homeCS;
  else match.awayCleanSheetOverride = !scores.awayCS;
  saveState();
  renderMatchTab();
}

export function toggleMatchPlayed(matchId) {
  if (!canInputScore()) return;
  const week = getActiveWeek();
  const match = week.matches.find((m) => m.id === matchId);
  if (!match) return;
  match.played = !match.played;
  saveState();
  renderMatchTab();
  showToast(match.played ? 'Match ditandai Selesai & masuk statistik!' : 'Status match diubah menjadi Belum Selesai.');
}

export function openAddMatchModal() {
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  if (!week || week.teams.length < 2) {
    showToast('Minimal harus ada 2 tim di pekan ini untuk membuat match.', 'error');
    return;
  }
  const optionsHtml = week.teams.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  document.getElementById('match-home-team-select').innerHTML = optionsHtml;
  document.getElementById('match-away-team-select').innerHTML = optionsHtml;
  if (week.teams.length >= 2) document.getElementById('match-away-team-select').selectedIndex = 1;
  openModal('modal-add-match');
}

export function handleCreateMatch(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const week = getActiveWeek();
  const homeTeamId = document.getElementById('match-home-team-select').value;
  const awayTeamId = document.getElementById('match-away-team-select').value;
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
  if (!canManageLeague()) return;
  const week = getActiveWeek();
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
