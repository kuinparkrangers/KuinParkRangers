// =========================================================
// GENERATOR TEKS REKAP WHATSAPP (MATCH, PEKAN, RSVP, KAS)
// =========================================================

import { store, getActiveWeek, getPlayerById, getTeamById } from './state.js';
import {
  evaluateMatchRatingsAndMOTM,
  computeStandings,
  computePlayersStats
} from './rating.js';
import { calcWeekFinanceSummary, calcTotalClubBalance } from './tabs/finance.js';
import { canAccessFinance } from './auth.js';
import {
  formatRatingComma,
  formatRupiah,
  copyTextToClipboard,
  showToast,
  resolveRecapScopeWeeks
} from './utils.js';

export function buildMatchWhatsAppText(matchId) {
  const week = getActiveWeek();
  if (!week) return '';
  const matchIdx = week.matches.findIndex((m) => m.id === matchId);
  const match = week.matches[matchIdx >= 0 ? matchIdx : 0];
  if (!match) return '';

  const ht = getTeamById(week, match.homeTeamId);
  const at = getTeamById(week, match.awayTeamId);
  const { scores, ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(match, week);

  const formatScorers = (list) => {
    const scorers = list
      .filter((e) => (e.goals || 0) > 0 || (e.ownGoals || 0) > 0)
      .map((e) => {
        const p = getPlayerById(e.playerId);
        const parts = [];
        if (e.goals > 0) parts.push(`${p.name}${e.goals > 1 ? ` (${e.goals})` : ''}`);
        if (e.ownGoals > 0) parts.push(`${p.name} (OG${e.ownGoals > 1 ? ` x${e.ownGoals}` : ''})`);
        return parts.join(', ');
      });
    return scorers.length > 0 ? scorers.join(', ') : '-';
  };

  const lines = [
    `⚽ *KUIN PARK RANGERS — HASIL PERTANDINGAN*`,
    `📅 ${week.name}${week.date ? ` (${week.date})` : ''}`,
    week.venue ? `📍 ${week.venue}` : '',
    ``,
    `🔥 *Match #${matchIdx + 1}* (${match.played ? 'FULL TIME' : 'LIVE'})`,
    `*${ht.name}  ${scores.homeScore} - ${scores.awayScore}  ${at.name}*`,
    ``,
    `🎯 *Pencetak Gol:*`,
    `• ${ht.name}: ${formatScorers(ratedHome)}`,
    `• ${at.name}: ${formatScorers(ratedAway)}`
  ].filter((l) => l !== undefined && l !== null);

  if (motm) {
    const mp = getPlayerById(motm.playerId);
    const mt = motm.side === 'home' ? ht : at;
    lines.push(
      ``,
      `👑 *Man of The Match (MOTM):*`,
      `${mp.name} (${mt.name}) — Rating *${formatRatingComma(motm.rating)}* (${motm.goals}G • ${motm.assists}A)`
    );
  }

  return lines.join('\n');
}

export function buildRecapWhatsAppText(scope = 'ALL') {
  const { targetWeeks, scopeLabel, isMultiWeek } = resolveRecapScopeWeeks(store.appState.weeks || [], scope);
  const scopeTitle = scope === 'ALL' ? 'Akumulasi Semua Pekan' : scopeLabel;

  let standings = computeStandings(targetWeeks);
  let players = computePlayersStats(targetWeeks);
  if (isMultiWeek) {
    standings = standings.filter((s) => s.p > 0);
    players = players.filter((p) => p.matches > 0);
  }

  const topScorers = [...players]
    .filter((p) => p.goals > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists)
    .slice(0, 5);
  const topAssists = [...players]
    .filter((p) => p.assists > 0)
    .sort((a, b) => b.assists - a.assists || b.goals - a.goals)
    .slice(0, 5);
  const topMvp = [...players]
    .filter((p) => p.matches > 0)
    .sort((a, b) => b.points - a.points || b.avgRating - a.avgRating)
    .slice(0, 3);

  const lines = [
    `🏆 *KUIN PARK RANGERS — REKAP LIGA*`,
    `📌 ${scopeTitle}`,
    ``,
    `📊 *KLASEMEN TIM*`
  ];

  if (standings.length === 0) {
    lines.push(`Belum ada pertandingan selesai.`);
  } else {
    standings.forEach((s, idx) => {
      const sg = s.gf - s.ga;
      lines.push(
        `${idx + 1}. *${s.name}* — *${s.pts} pts* (${s.p}M: ${s.w}W/${s.d}D/${s.l}L • SG ${sg >= 0 ? '+' : ''}${sg})`
      );
    });
  }

  if (topScorers.length > 0) {
    lines.push(``, `⚽ *TOP SKOR*`);
    topScorers.forEach((r, i) => lines.push(`${i + 1}. ${r.player.name} — *${r.goals} Gol*`));
  }

  if (topAssists.length > 0) {
    lines.push(``, `👟 *TOP ASSIST*`);
    topAssists.forEach((r, i) => lines.push(`${i + 1}. ${r.player.name} — *${r.assists} Assist*`));
  }

  if (topMvp.length > 0) {
    lines.push(``, `⭐ *TOP POIN PEMAIN (M=3, S=1)*`);
    topMvp.forEach((r, i) =>
      lines.push(
        `${i + 1}. ${r.player.name} — *${r.points} Poin* (${r.wins}M/${r.draws}S/${r.losses}K • Avg ${formatRatingComma(r.avgRating)})`
      )
    );
  }

  return lines.join('\n');
}

export function buildRsvpLineupWhatsAppText() {
  const week = getActiveWeek();
  if (!week) return '';
  const att = week.attendance || {};
  const inTeamIds = new Set();
  (week.teams || []).forEach((t) => {
    (t.playerIds || []).forEach((pid) => inTeamIds.add(String(pid)));
  });

  // Hanya masukkan Pembagian Tim dan Cadangan — daftar Hadir tidak ikut disalin ke teks WA
  const cadangan = (store.appState.players || []).filter(
    (p) => !inTeamIds.has(String(p.id)) && att[String(p.id)] === 'CADANGAN'
  );

  const lines = [
    `👕 *PEMBAGIAN TIM & CADANGAN — KUIN PARK RANGERS*`,
    `📅 ${week.name}${week.date ? ` (${week.date})` : ''}`
  ];
  if (week.venue) lines.push(`📍 ${week.venue}`);

  const posOrder = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  const populatedTeams = (week.teams || []).filter((t) => Array.isArray(t.playerIds) && t.playerIds.length > 0);
  if (populatedTeams.length > 0) {
    lines.push(``, `👕 *PEMBAGIAN TIM*`);
    populatedTeams.forEach((t) => {
      const sortedIds = [...t.playerIds].sort((a, b) => {
        const pa = (t.playerPositions && t.playerPositions[a]) || getPlayerById(a).preferredPos || 'MID';
        const pb = (t.playerPositions && t.playerPositions[b]) || getPlayerById(b).preferredPos || 'MID';
        return (posOrder[pa] ?? 9) - (posOrder[pb] ?? 9);
      });
      lines.push(``, `*${t.name}* (${sortedIds.length} pemain):`);
      sortedIds.forEach((pid, idx) => {
        const p = getPlayerById(pid);
        const pos = (t.playerPositions && t.playerPositions[pid]) || p.preferredPos || 'MID';
        lines.push(`${idx + 1}. ${p.name} [${pos}]`);
      });
    });
  }

  if (cadangan.length > 0) {
    lines.push(``, `⏳ *CADANGAN (${cadangan.length} pemain):*`);
    cadangan.forEach((p, i) => lines.push(`${i + 1}. ${p.name}`));
  } else if (populatedTeams.length === 0) {
    lines.push(``, `Belum ada pembagian tim maupun pemain cadangan pada pekan ini.`);
  }

  return lines.join('\n');
}

export function buildFinanceWhatsAppText(onlyUnpaid = false) {
  if (!canAccessFinance()) return '';
  const week = getActiveWeek();
  if (!week) return '';
  const summary = calcWeekFinanceSummary(week);

  const lunas = [];
  const belum = [];
  summary.rows.forEach((r) => {
    if (r.status === 'LUNAS') {
      lunas.push({ name: r.player.name, amount: r.amount });
    } else if (r.status === 'GRATIS') {
      lunas.push({ name: `${r.player.name} (${r.isGK ? 'Free Kiper' : 'Gratis'})`, amount: 0 });
    } else {
      belum.push({ name: r.player.name, amount: r.amount });
    }
  });

  const lines = [
    `💰 *REKAP IURAN & KAS — KUIN PARK RANGERS*${onlyUnpaid ? ' *(BELUM BAYAR)*' : ''}`,
    `📅 ${week.name}${week.date ? ` (${week.date})` : ''}`,
    `💵 Iuran per pemain: *${formatRupiah(summary.fin.feePerPlayer)}* *(Kiper = FREE)*`,
    ...(!onlyUnpaid
      ? [
          ``,
          `✅ *Sudah Lunas / Free (${lunas.length}):*`,
          ...(lunas.length > 0 ? lunas.map((x, i) => `${i + 1}. ${x.name}${x.amount > 0 ? ` — ${formatRupiah(x.amount)}` : ''}`) : ['-'])
        ]
      : []),
    ``,
    `⏳ *Belum Bayar (${belum.length}):*`,
    ...(belum.length > 0 ? belum.map((x, i) => `${i + 1}. ${x.name} — ${formatRupiah(x.amount)}`) : ['Semua lunas! 🎉']),
    ``,
    `📥 *Rincian Dana Masuk Pekan Ini:*`,
    `• Iuran Pemain: *${formatRupiah(summary.totalCollected)}*`,
    ...(summary.otherIncomes.length > 0
      ? summary.otherIncomes.map((oi) => `• ${oi.label}: *+${formatRupiah(oi.amount)}*`)
      : summary.otherIncomeTotal > 0
      ? [`• Dana Masuk Lain: *+${formatRupiah(summary.otherIncomeTotal)}*`]
      : []),
    ``,
    `🧾 *Rincian Pengeluaran Pekan Ini:*`,
    `• Sewa Lapangan: *${formatRupiah(summary.fieldCost)}*`,
    ...(summary.otherExpenses.length > 0
      ? summary.otherExpenses.map((oe) => `• ${oe.label}: *${formatRupiah(oe.amount)}*`)
      : summary.otherTotal > 0
      ? [`• Biaya Lainnya: *${formatRupiah(summary.otherTotal)}*`]
      : []),
    ``,
    `📊 *Ringkasan Pekan Ini:*`,
    `• Total Dana Masuk: *${formatRupiah(summary.totalIncome)}*`,
    `• Total Pengeluaran: *${formatRupiah(summary.totalExpense)}*`,
    `• Selisih Masuk Kas: *${summary.netBalance >= 0 ? '+' : ''}${formatRupiah(summary.netBalance)}*`
  ];

  const weeklyRows = (store.appState.weeks || [])
    .map((w) => ({ w, s: calcWeekFinanceSummary(w) }))
    .filter(({ s }) => s.totalIncome > 0 || s.totalExpense > 0 || s.paidCount > 0);

  if (weeklyRows.length > 0) {
    lines.push(``, `📅 *Rekap Transaksi Setiap Pekan:*`);
    weeklyRows.forEach(({ w, s }) => {
      const sign = s.netBalance >= 0 ? '+' : '';
      lines.push(`• ${w.name}: Masuk *${formatRupiah(s.totalIncome)}* | Keluar *${formatRupiah(s.totalExpense)}* | Kas *${sign}${formatRupiah(s.netBalance)}*`);
    });
  }

  const clubTxs = store.appState.clubTransactions || [];
  if (clubTxs.length > 0) {
    lines.push(``, `💼 *Transaksi Kas Tambahan Klub:*`);
    clubTxs.forEach((tx) => {
      const sign = tx.type === 'IN' ? '+' : '-';
      lines.push(`• ${tx.title}${tx.date ? ` (${tx.date})` : ''}: *${sign}${formatRupiah(tx.amount)}*`);
    });
  }

  lines.push(``, `🏦 *Total Saldo Kas Klub:* *${formatRupiah(calcTotalClubBalance())}*`);

  return lines.join('\n');
}

export async function shareMatchWhatsApp(matchId, openDirect = false) {
  const text = buildMatchWhatsAppText(matchId);
  if (!text) return;
  if (openDirect) {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return;
  }
  const ok = await copyTextToClipboard(text);
  showToast(ok ? 'Rekap hasil match disalin — siap paste ke WhatsApp!' : 'Gagal menyalin teks.', ok ? 'success' : 'error');
}

export async function shareRecapWhatsApp(openDirect = false) {
  const sel = document.getElementById('recap-week-filter');
  const scope = sel ? sel.value : 'ALL';
  const text = buildRecapWhatsAppText(scope);
  if (openDirect) {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return;
  }
  const ok = await copyTextToClipboard(text);
  showToast(ok ? 'Rekap klasemen & top skor disalin ke clipboard untuk WhatsApp!' : 'Gagal menyalin.', ok ? 'success' : 'error');
}

export async function shareRsvpWhatsApp(openDirect = false) {
  const text = buildRsvpLineupWhatsAppText();
  if (openDirect) {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return;
  }
  const ok = await copyTextToClipboard(text);
  showToast(ok ? 'Daftar hadir & pembagian tim disalin untuk WhatsApp!' : 'Gagal menyalin.', ok ? 'success' : 'error');
}

export async function shareFinanceWhatsApp(openDirect = false, onlyUnpaid = false) {
  if (!canAccessFinance()) {
    showToast('Tab Kas hanya dapat diakses oleh Dr Doom & Avengers.', 'error');
    return;
  }
  const text = buildFinanceWhatsAppText(onlyUnpaid);
  if (openDirect) {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return;
  }
  const ok = await copyTextToClipboard(text);
  showToast(ok ? 'Rekap iuran & kas lapangan disalin untuk WhatsApp!' : 'Gagal menyalin.', ok ? 'success' : 'error');
}
