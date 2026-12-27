// =========================================================
// TAB 6: KAS & IURAN LAPANGAN (PATUNGAN FUN FOOTBALL)
// =========================================================

import { DEFAULT_WEEKLY_FEE } from '../config.js';
import { store, getActiveWeek, getPlayerById, getPlayerPhotoForTeam } from '../state.js';
import { canAccessFinance } from '../auth.js';
import { saveState } from '../backend.js';
import {
  buildAvatarDataUri,
  formatRupiah,
  escapeHtml,
  showToast
} from '../utils.js';

export function isPlayerGoalkeeperInWeek(week, playerId) {
  const sPid = String(playerId);
  if (week && Array.isArray(week.teams)) {
    for (const t of week.teams) {
      if (Array.isArray(t.playerIds) && t.playerIds.some((id) => String(id) === sPid)) {
        const teamPos = t.playerPositions && t.playerPositions[sPid];
        if (teamPos) return teamPos === 'GK';
      }
    }
  }
  if (week && Array.isArray(week.matches)) {
    for (const m of week.matches) {
      const all = [
        ...((m.lineups && m.lineups.home) || []),
        ...((m.lineups && m.lineups.away) || [])
      ];
      const found = all.find((e) => String(e.playerId) === sPid);
      if (found) return found.pos === 'GK';
    }
  }
  const master = getPlayerById(sPid);
  return Boolean(master && master.preferredPos === 'GK');
}

export function calcWeekFinanceSummary(week) {
  const fin = week.finance || { feePerPlayer: DEFAULT_WEEKLY_FEE, fieldCost: 0, otherIncome: 0, otherIncomes: [], otherExpense: 0, otherExpenses: [], note: '', payments: {} };
  const otherIncomes = Array.isArray(fin.otherIncomes) ? fin.otherIncomes : [];
  const otherIncomeTotal = otherIncomes.length > 0
    ? otherIncomes.reduce((sum, x) => sum + (Number(x.amount) || 0), 0)
    : (Number(fin.otherIncome) || 0);
  const otherExpenses = Array.isArray(fin.otherExpenses) ? fin.otherExpenses : [];
  const otherTotal = otherExpenses.length > 0
    ? otherExpenses.reduce((sum, x) => sum + (Number(x.amount) || 0), 0)
    : (Number(fin.otherExpense) || 0);
  const att = week.attendance || {};
  const players = store.appState.players || [];

  // Map pemain yang mengisi list tim (atau lineup match) pekan berjalan -> otomatis masuk tagihan kas iuran
  const playerTeamMap = {};
  (week.teams || []).forEach((t) => {
    (t.playerIds || []).forEach((id) => {
      playerTeamMap[String(id)] = t;
    });
  });

  const inMatchIds = new Set();
  (week.matches || []).forEach((m) => {
    [...((m.lineups && m.lineups.home) || []), ...((m.lineups && m.lineups.away) || [])].forEach((e) => {
      if (e && e.playerId !== undefined && e.playerId !== null) {
        inMatchIds.add(String(e.playerId));
      }
    });
  });

  const targetPlayers = players.filter((p) => {
    const sPid = String(p.id);
    const isHadir = att[sPid] === 'HADIR';
    const inTeam = Boolean(playerTeamMap[sPid]);
    const inMatch = inMatchIds.has(sPid);
    const hasPay = Boolean(fin.payments && fin.payments[sPid]);
    return inTeam || inMatch || isHadir || hasPay;
  });

  let totalCollected = 0;
  let totalUnpaid = 0;
  let paidCount = 0;
  let unpaidCount = 0;

  const rows = targetPlayers.map((p) => {
    const sPid = String(p.id);
    const isGK = isPlayerGoalkeeperInWeek(week, sPid);
    const savedRec = fin.payments && fin.payments[sPid];
    const teamOfPlayer = playerTeamMap[sPid] || null;
    const customAmount = Boolean(savedRec && savedRec.customAmount);

    // Pemain yang mengisi posisi Kiper (GK) pada pekan ini otomatis GRATIS (kecuali diubah manual)
    let status;
    let amount;
    if (isGK && !(savedRec && savedRec.manualOverride)) {
      status = 'GRATIS';
      amount = 0;
    } else {
      const rec = savedRec || { status: 'BELUM', amount: fin.feePerPlayer };
      status = rec.status || 'BELUM';
      amount = status === 'GRATIS' ? 0 : (rec.amount !== undefined ? Number(rec.amount) : Number(fin.feePerPlayer));
    }

    if (status === 'LUNAS') {
      totalCollected += amount;
      paidCount += 1;
    } else if (status === 'GRATIS') {
      paidCount += 1;
    } else {
      totalUnpaid += amount;
      unpaidCount += 1;
    }
    return {
      player: p,
      status,
      amount,
      isGK,
      customAmount,
      teamName: teamOfPlayer ? teamOfPlayer.name : '',
      teamColor: teamOfPlayer ? (teamOfPlayer.color || '#ec4899') : ''
    };
  });

  const totalIncome = totalCollected + otherIncomeTotal;
  const fieldCost = Number(fin.fieldCost) || 0;
  const totalExpense = fieldCost + otherTotal;
  const netBalance = totalIncome - totalExpense;
  return {
    fin,
    otherIncomes,
    otherIncomeTotal,
    totalIncome,
    otherExpenses,
    otherTotal,
    fieldCost,
    rows,
    totalCollected,
    totalUnpaid,
    paidCount,
    unpaidCount,
    totalExpense,
    netBalance
  };
}

export function calcTotalClubBalance() {
  let clubBalance = 0;
  (store.appState.weeks || []).forEach((w) => {
    clubBalance += calcWeekFinanceSummary(w).netBalance;
  });
  (store.appState.clubTransactions || []).forEach((tx) => {
    clubBalance += tx.type === 'IN' ? (Number(tx.amount) || 0) : -(Number(tx.amount) || 0);
  });
  return clubBalance;
}

export function getAllWeeklyFinanceRows(limit = 3) {
  const rows = [];
  (store.appState.weeks || []).forEach((w) => {
    const s = calcWeekFinanceSummary(w);
    if (s.totalIncome > 0 || s.totalExpense > 0 || s.paidCount > 0) {
      rows.push({
        weekId: w.id,
        weekName: w.name,
        date: w.date || '',
        totalIncome: s.totalIncome,
        totalExpense: s.totalExpense,
        netBalance: s.netBalance,
        paidCount: s.paidCount,
        unpaidCount: s.unpaidCount
      });
    }
  });
  return limit > 0 ? rows.slice(-limit) : rows;
}

export function renderFinanceTab() {
  if (!canAccessFinance()) {
    ['finance-kpi-grid', 'finance-players-tbody', 'finance-other-incomes-list', 'finance-other-expenses-list', 'finance-club-tx-list'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
    return;
  }
  const week = getActiveWeek();
  if (!week) return;
  const allowEdit = canAccessFinance();
  const summary = calcWeekFinanceSummary(week);
  const clubBalance = calcTotalClubBalance();

  // Update form biaya pekan
  const feeInp = document.getElementById('finance-fee-input');
  const fieldInp = document.getElementById('finance-field-cost-input');
  const noteInp = document.getElementById('finance-note-input');
  if (feeInp && document.activeElement !== feeInp) feeInp.value = summary.fin.feePerPlayer;
  if (fieldInp && document.activeElement !== fieldInp) fieldInp.value = summary.fieldCost;
  if (noteInp && document.activeElement !== noteInp) noteInp.value = summary.fin.note || '';

  [feeInp, fieldInp, noteInp].forEach((el) => {
    if (el) el.disabled = !allowEdit;
  });

  // Render Rincian Dana Masuk Lain Pekan Ini
  const otherIncBadge = document.getElementById('finance-other-income-total-badge');
  if (otherIncBadge) {
    otherIncBadge.textContent = formatRupiah(summary.otherIncomeTotal);
  }
  const otherIncListEl = document.getElementById('finance-other-incomes-list');
  if (otherIncListEl) {
    if (summary.otherIncomes.length === 0) {
      otherIncListEl.innerHTML = `<div class="text-xs text-zinc-500 text-center py-3">Belum ada dana masuk lain pekan ini (donasi, sponsor, tamu, dll).</div>`;
    } else {
      otherIncListEl.innerHTML = summary.otherIncomes.map((item) => `
        <div class="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-kpr-elevated/80 border border-white/[0.07] text-xs">
          <div class="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0 mt-1 sm:mt-0"></span>
            <span class="font-bold text-zinc-100 leading-snug break-words">${escapeHtml(item.label)}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="font-black text-emerald-300 tabular-nums whitespace-nowrap">+${formatRupiah(item.amount)}</span>
            ${allowEdit ? `
            <button type="button" onclick="deleteOtherIncome('${item.id}')" class="text-zinc-500 hover:text-rose-400 text-xs transition" title="Hapus dana masuk">
              <i class="fa-solid fa-trash-can"></i>
            </button>` : ''}
          </div>
        </div>
      `).join('');
    }
  }

  // Render Rincian Biaya Lain Pekan Ini
  const otherTotalBadge = document.getElementById('finance-other-total-badge');
  if (otherTotalBadge) {
    otherTotalBadge.textContent = formatRupiah(summary.otherTotal);
  }
  const otherListEl = document.getElementById('finance-other-expenses-list');
  if (otherListEl) {
    if (summary.otherExpenses.length === 0) {
      otherListEl.innerHTML = `<div class="text-xs text-zinc-500 text-center py-3">Belum ada rincian biaya lain untuk pekan ini (air mineral, es batu, parkir, dll).</div>`;
    } else {
      otherListEl.innerHTML = summary.otherExpenses.map((item) => `
        <div class="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-kpr-elevated/80 border border-white/[0.07] text-xs">
          <div class="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <span class="w-2 h-2 rounded-full bg-rose-400 shrink-0 mt-1 sm:mt-0"></span>
            <span class="font-bold text-zinc-100 leading-snug break-words">${escapeHtml(item.label)}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="font-black text-rose-300 tabular-nums whitespace-nowrap">${formatRupiah(item.amount)}</span>
            ${allowEdit ? `
            <button type="button" onclick="deleteOtherExpense('${item.id}')" class="text-zinc-500 hover:text-rose-400 text-xs transition" title="Hapus rincian biaya">
              <i class="fa-solid fa-trash-can"></i>
            </button>` : ''}
          </div>
        </div>
      `).join('');
    }
  }

  // Summary Cards
  const kpiEl = document.getElementById('finance-kpi-grid');
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="bg-kpr-card rounded-2xl border border-kpr-border p-4">
        <div class="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Total Dana Masuk Pekan Ini</div>
        <div class="text-xl font-black text-emerald-400 mt-1">${formatRupiah(summary.totalIncome)}</div>
        <div class="text-[11px] text-zinc-400 mt-0.5">Iuran ${formatRupiah(summary.totalCollected)}${summary.otherIncomeTotal > 0 ? ` + Lain ${formatRupiah(summary.otherIncomeTotal)}` : ` (${summary.paidCount} lunas)`}</div>
      </div>
      <div class="bg-kpr-card rounded-2xl border border-kpr-border p-4">
        <div class="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Belum Bayar</div>
        <div class="text-xl font-black text-amber-400 mt-1">${formatRupiah(summary.totalUnpaid)}</div>
        <div class="text-[11px] text-zinc-400 mt-0.5">${summary.unpaidCount} pemain belum lunas</div>
      </div>
      <div class="bg-kpr-card rounded-2xl border border-kpr-border p-4">
        <div class="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Biaya Pekan Ini</div>
        <div class="text-xl font-black text-rose-400 mt-1">${formatRupiah(summary.totalExpense)}</div>
        <div class="text-[11px] text-zinc-400 mt-0.5">Selisih pekan: <strong class="${summary.netBalance >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${summary.netBalance >= 0 ? '+' : ''}${formatRupiah(summary.netBalance)}</strong></div>
      </div>
      <div class="bg-gradient-to-br from-pink-600/20 via-kpr-card to-kpr-card rounded-2xl border border-pink-500/40 p-4">
        <div class="text-[10px] font-bold uppercase tracking-wider text-pink-300">Total Saldo Kas Klub</div>
        <div class="text-xl font-black text-white mt-1">${formatRupiah(clubBalance)}</div>
        <div class="text-[11px] text-zinc-400 mt-0.5">Akumulasi semua pekan & kas</div>
      </div>
    `;
  }

  // Tabel Iuran Pemain Pekan Ini
  const tbody = document.getElementById('finance-players-tbody');
  if (tbody) {
    if (summary.rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="py-6 text-center text-zinc-500">Belum ada pemain yang terdaftar Hadir atau masuk tim pada pekan ini.</td></tr>`;
    } else {
      tbody.innerHTML = summary.rows.map((r) => {
        const statusBadge =
          r.status === 'LUNAS'
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : r.status === 'GRATIS'
            ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
            : 'bg-amber-500/20 text-amber-300 border-amber-500/40';
        return `
          <tr class="hover:bg-white/[0.02]">
            <td class="py-2.5 px-3 sm:px-4 whitespace-nowrap">
              <div onclick="openPlayerProfileModal('${r.player.id}')" class="flex items-center gap-2.5 cursor-pointer group" title="Lihat Kartu Profil &amp; Statistik Karier">
                <img src="${getPlayerPhotoForTeam(r.player, { name: r.teamName, color: r.teamColor }, week, r.isGK ? 'GK' : null) || buildAvatarDataUri(r.player.name, r.teamColor)}" alt="${escapeHtml(r.player.name)}" class="w-8 h-8 rounded-full object-cover shrink-0 group-hover:ring-2 group-hover:ring-pink-400 transition" />
                <div>
                  <div class="font-extrabold text-white group-hover:text-pink-400 transition flex items-center gap-1.5 whitespace-nowrap">
                    <span>${escapeHtml(r.player.name)}</span>
                    ${r.isGK ? `<span class="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[9px] font-black text-sky-300 whitespace-nowrap">GK • FREE</span>` : ''}
                  </div>
                  <div class="text-[10px] text-zinc-400 flex items-center gap-1.5 whitespace-nowrap">
                    ${r.teamName ? `<span class="inline-flex items-center gap-1 text-zinc-300 font-semibold whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color:${r.teamColor};"></span>${escapeHtml(r.teamName)}</span>` : `<span>${r.player.number ? '#' + escapeHtml(r.player.number) : 'Pemain KPR'}</span>`}
                  </div>
                </div>
              </div>
            </td>
            <td class="py-2.5 px-3">
              ${allowEdit ? `
                <div class="inline-flex items-center gap-1">
                  <div class="relative inline-flex items-center">
                    <span class="absolute left-2.5 text-[10px] font-bold text-zinc-400 pointer-events-none">Rp</span>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value="${r.amount}"
                      onchange="updatePlayerPaymentAmount('${r.player.id}', this.value)"
                      aria-label="Nominal tagihan ${escapeHtml(r.player.name)}"
                      class="w-28 bg-zinc-900/90 hover:bg-zinc-900 border ${r.customAmount ? 'border-pink-500/60 text-pink-200' : 'border-white/10 text-zinc-100'} rounded-lg pl-7 pr-2 py-1 text-xs font-extrabold tabular-nums focus:outline-none focus:border-pink-500"
                    />
                  </div>
                  ${r.customAmount ? `
                    <button type="button" onclick="resetPlayerPaymentAmount('${r.player.id}')" class="p-1 rounded-md text-zinc-400 hover:text-pink-300 text-[10px] transition" title="Kembalikan ke tarif standar (${formatRupiah(summary.fin.feePerPlayer)})">
                      <i class="fa-solid fa-rotate-left"></i>
                    </button>
                  ` : ''}
                </div>
                ${r.isGK && r.status === 'GRATIS' ? `<div class="text-[9.5px] text-sky-400 font-semibold mt-0.5">Otomatis Free Kiper</div>` : (r.customAmount ? `<div class="text-[9.5px] text-pink-400 font-bold mt-0.5">Nominal kustom</div>` : '')}
              ` : `
                <span class="font-bold text-zinc-200">${r.status === 'GRATIS' ? (r.isGK ? 'Rp 0 (Free Kiper)' : 'Rp 0 (Gratis)') : formatRupiah(r.amount)}</span>
              `}
            </td>
            <td class="py-2.5 px-3 text-center">
              <span class="px-2.5 py-1 rounded-full border text-[10px] font-black ${statusBadge}">${r.status}</span>
            </td>
            <td class="py-2.5 px-4 text-right">
              ${allowEdit ? `
                <div class="inline-flex items-center gap-1">
                  <button onclick="setPlayerPaymentStatus('${r.player.id}', 'LUNAS')" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold ${r.status === 'LUNAS' ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-emerald-600/40'}">Lunas</button>
                  <button onclick="setPlayerPaymentStatus('${r.player.id}', 'BELUM')" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold ${r.status === 'BELUM' ? 'bg-amber-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-amber-600/40'}">Belum</button>
                  <button onclick="setPlayerPaymentStatus('${r.player.id}', 'GRATIS')" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold ${r.status === 'GRATIS' ? 'bg-sky-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-sky-600/40'}" title="Misal Kiper / Tamu">Gratis</button>
                </div>
              ` : '<span class="text-[10px] text-zinc-500">Read-Only</span>'}
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  // Transaksi Kas Tambahan Klub
  const txListEl = document.getElementById('finance-club-tx-list');
  if (txListEl) {
    const txs = store.appState.clubTransactions || [];
    if (txs.length === 0) {
      txListEl.innerHTML = `<div class="text-xs text-zinc-500 text-center py-4">Belum ada catatan pemasukan/pengeluaran kas tambahan (bola, rompi, sponsor, dll).</div>`;
    } else {
      txListEl.innerHTML = [...txs].reverse().map((tx) => `
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-kpr-elevated/80 border border-kpr-border text-xs">
          <div class="min-w-0">
            <div class="font-bold text-white truncate">${escapeHtml(tx.title)}</div>
            <div class="text-[10px] text-zinc-400">${escapeHtml(tx.date || '')} • ${tx.type === 'IN' ? 'Pemasukan Kas' : 'Pengeluaran Kas'}</div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="font-black ${tx.type === 'IN' ? 'text-emerald-400' : 'text-rose-400'}">
              ${tx.type === 'IN' ? '+' : '-'}${formatRupiah(tx.amount)}
            </span>
            ${allowEdit ? `
            <button onclick="deleteClubTransaction('${tx.id}')" class="text-zinc-500 hover:text-rose-400 text-xs" title="Hapus Transaksi">
              <i class="fa-solid fa-trash-can"></i>
            </button>` : ''}
          </div>
        </div>
      `).join('');
    }
  }
}

function applyNewFeeToWeekPlayers(week, newFee) {
  if (!week.finance) {
    week.finance = {
      feePerPlayer: newFee,
      fieldCost: 0,
      otherIncome: 0,
      otherIncomes: [],
      otherExpense: 0,
      otherExpenses: [],
      note: '',
      payments: {}
    };
  }
  week.finance.feePerPlayer = newFee;
  if (!week.finance.payments || typeof week.finance.payments !== 'object') {
    week.finance.payments = {};
  }
  // Perbarui nominal SEMUA pemain non-gratis (baik status BELUM maupun LUNAS) yang belum di-set nominal kustom
  Object.keys(week.finance.payments).forEach((pid) => {
    const rec = week.finance.payments[pid];
    if (!rec) return;
    if (rec.status === 'GRATIS') {
      rec.amount = 0;
    } else if (!rec.customAmount) {
      rec.amount = newFee;
    }
  });
}

export function handleQuickUpdateFee(rawVal) {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;
  const newFee = Math.max(0, parseInt(rawVal, 10) || 0);
  applyNewFeeToWeekPlayers(week, newFee);
  saveState();
  renderFinanceTab();
}

export function handleSaveWeekFinanceSettings(e) {
  e.preventDefault();
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;

  const newFee = Math.max(0, parseInt(document.getElementById('finance-fee-input').value, 10) || 0);
  applyNewFeeToWeekPlayers(week, newFee);
  week.finance.fieldCost = Math.max(0, parseInt(document.getElementById('finance-field-cost-input').value, 10) || 0);
  week.finance.note = document.getElementById('finance-note-input').value.trim();

  saveState();
  renderFinanceTab();
  showToast(`Tarif iuran (${formatRupiah(newFee)}) & biaya pekan disimpan — nominal pemain otomatis diperbarui!`);
}

export function handleAddOtherIncome(e) {
  e.preventDefault();
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;
  if (!week.finance) {
    week.finance = { feePerPlayer: DEFAULT_WEEKLY_FEE, fieldCost: 0, otherIncome: 0, otherIncomes: [], otherExpense: 0, otherExpenses: [], note: '', payments: {} };
  }
  if (!Array.isArray(week.finance.otherIncomes)) week.finance.otherIncomes = [];

  const label = document.getElementById('other-income-label').value.trim();
  const amount = Math.max(0, parseInt(document.getElementById('other-income-amount').value, 10) || 0);
  if (!label || amount <= 0) {
    showToast('Isi keterangan dana masuk dan nominal dengan benar.', 'error');
    return;
  }

  week.finance.otherIncomes.push({
    id: 'oi_' + Date.now(),
    label,
    amount
  });
  week.finance.otherIncome = week.finance.otherIncomes.reduce((s, x) => s + (Number(x.amount) || 0), 0);

  document.getElementById('other-income-form').reset();
  saveState();
  renderFinanceTab();
  showToast(`Dana masuk "${label}" ditambahkan ke kas pekan ini!`);
}

export function deleteOtherIncome(itemId) {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week || !week.finance || !Array.isArray(week.finance.otherIncomes)) return;
  week.finance.otherIncomes = week.finance.otherIncomes.filter((x) => String(x.id) !== String(itemId));
  week.finance.otherIncome = week.finance.otherIncomes.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  saveState();
  renderFinanceTab();
  showToast('Rincian dana masuk dihapus.');
}

export function handleAddOtherExpense(e) {
  e.preventDefault();
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;
  if (!week.finance) {
    week.finance = { feePerPlayer: DEFAULT_WEEKLY_FEE, fieldCost: 0, otherExpense: 0, otherExpenses: [], note: '', payments: {} };
  }
  if (!Array.isArray(week.finance.otherExpenses)) week.finance.otherExpenses = [];

  const label = document.getElementById('other-expense-label').value.trim();
  const amount = Math.max(0, parseInt(document.getElementById('other-expense-amount').value, 10) || 0);
  if (!label || amount <= 0) {
    showToast('Isi keterangan rincian biaya lain dan nominal dengan benar.', 'error');
    return;
  }

  week.finance.otherExpenses.push({
    id: 'oe_' + Date.now(),
    label,
    amount
  });
  week.finance.otherExpense = week.finance.otherExpenses.reduce((s, x) => s + (Number(x.amount) || 0), 0);

  document.getElementById('other-expense-form').reset();
  saveState();
  renderFinanceTab();
  showToast(`Rincian "${label}" ditambahkan ke biaya lain pekan ini!`);
}

export function deleteOtherExpense(itemId) {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week || !week.finance || !Array.isArray(week.finance.otherExpenses)) return;
  week.finance.otherExpenses = week.finance.otherExpenses.filter((x) => String(x.id) !== String(itemId));
  week.finance.otherExpense = week.finance.otherExpenses.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  saveState();
  renderFinanceTab();
  showToast('Rincian biaya lain dihapus.');
}

export function updatePlayerPaymentAmount(playerId, rawVal) {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;
  if (!week.finance) {
    week.finance = { feePerPlayer: DEFAULT_WEEKLY_FEE, fieldCost: 0, otherIncome: 0, otherIncomes: [], otherExpense: 0, otherExpenses: [], note: '', payments: {} };
  }
  if (!week.finance.payments) week.finance.payments = {};

  const sPid = String(playerId);
  const newAmount = Math.max(0, parseInt(rawVal, 10) || 0);
  const defaultFee = Number(week.finance.feePerPlayer) || DEFAULT_WEEKLY_FEE;
  const prevRec = week.finance.payments[sPid];
  const isGK = isPlayerGoalkeeperInWeek(week, sPid);
  const prevStatus = prevRec
    ? prevRec.status
    : (isGK ? 'GRATIS' : 'BELUM');

  let nextStatus = prevStatus;
  if (newAmount === 0) {
    nextStatus = 'GRATIS';
  } else if (prevStatus === 'GRATIS') {
    nextStatus = 'BELUM';
  }

  week.finance.payments[sPid] = {
    status: nextStatus,
    amount: newAmount,
    manualOverride: true,
    customAmount: newAmount !== defaultFee && !(isGK && newAmount === 0)
  };

  saveState();
  renderFinanceTab();
  const pName = getPlayerById(sPid).name;
  showToast(`Nominal iuran ${pName} diubah menjadi ${formatRupiah(newAmount)}.`);
}

export function resetPlayerPaymentAmount(playerId) {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week || !week.finance || !week.finance.payments) return;
  const sPid = String(playerId);
  const isGK = isPlayerGoalkeeperInWeek(week, sPid);
  const defaultFee = Number(week.finance.feePerPlayer) || DEFAULT_WEEKLY_FEE;
  const prevRec = week.finance.payments[sPid];

  if (isGK) {
    delete week.finance.payments[sPid];
  } else {
    week.finance.payments[sPid] = {
      status: prevRec && prevRec.status === 'LUNAS' ? 'LUNAS' : 'BELUM',
      amount: defaultFee,
      manualOverride: false,
      customAmount: false
    };
  }
  saveState();
  renderFinanceTab();
  showToast(`Nominal ${getPlayerById(sPid).name} dikembalikan ke tarif standar.`);
}

export function setPlayerPaymentStatus(playerId, status) {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;
  if (!week.finance) week.finance = { feePerPlayer: DEFAULT_WEEKLY_FEE, fieldCost: 0, otherIncome: 0, otherIncomes: [], otherExpense: 0, otherExpenses: [], note: '', payments: {} };
  if (!week.finance.payments) week.finance.payments = {};

  const sPid = String(playerId);
  const prevRec = week.finance.payments[sPid];
  const defaultFee = Number(week.finance.feePerPlayer) || DEFAULT_WEEKLY_FEE;
  const preservedAmount =
    prevRec && prevRec.customAmount && Number(prevRec.amount) > 0
      ? Number(prevRec.amount)
      : defaultFee;

  week.finance.payments[sPid] = {
    status,
    amount: status === 'GRATIS' ? 0 : preservedAmount,
    manualOverride: true,
    customAmount: status !== 'GRATIS' && Boolean(prevRec && prevRec.customAmount && Number(prevRec.amount) > 0)
  };
  saveState();
  renderFinanceTab();
}

export function markAllPaymentsLunas() {
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;
  const summary = calcWeekFinanceSummary(week);
  if (!week.finance.payments) week.finance.payments = {};
  const defaultFee = Number(week.finance.feePerPlayer) || DEFAULT_WEEKLY_FEE;
  summary.rows.forEach((r) => {
    const sPid = String(r.player.id);
    if ((r.isGK && !r.customAmount) || r.status === 'GRATIS') {
      week.finance.payments[sPid] = { status: 'GRATIS', amount: 0 };
    } else {
      week.finance.payments[sPid] = {
        status: 'LUNAS',
        amount: r.customAmount ? r.amount : defaultFee,
        manualOverride: r.customAmount ? true : false,
        customAmount: r.customAmount
      };
    }
  });
  saveState();
  renderFinanceTab();
  showToast('Semua pemain non-kiper ditandai Lunas (nominal kustom & Free Kiper tetap terjaga)!');
}

export function handleAddClubTransaction(e) {
  e.preventDefault();
  if (!canAccessFinance()) return;
  const title = document.getElementById('club-tx-title').value.trim();
  const type = document.getElementById('club-tx-type').value;
  const amount = Math.max(0, parseInt(document.getElementById('club-tx-amount').value, 10) || 0);
  if (!title || amount <= 0) {
    showToast('Isi keterangan dan nominal transaksi dengan benar.', 'error');
    return;
  }
  if (!Array.isArray(store.appState.clubTransactions)) store.appState.clubTransactions = [];
  store.appState.clubTransactions.push({
    id: 'tx_' + Date.now(),
    title,
    type,
    amount,
    date: new Date().toISOString().slice(0, 10)
  });
  document.getElementById('club-tx-form').reset();
  saveState();
  renderFinanceTab();
  showToast('Transaksi kas klub ditambahkan!');
}

export function deleteClubTransaction(txId) {
  if (!canAccessFinance()) return;
  store.appState.clubTransactions = (store.appState.clubTransactions || []).filter((t) => t.id !== txId);
  saveState();
  renderFinanceTab();
  showToast('Transaksi kas dihapus.');
}
