// =========================================================
// TAB 0 (HALAMAN UTAMA): NEWS — BERITA LIGA PEKANAN KPR
// Berisi artikel bahasa gaul santai & informatif untuk:
// Tim Champions, MOTM, Best Keeper, Top Score & Top Assist
// =========================================================

import {
  store,
  getActiveWeek,
  getTeamById
} from '../state.js';
import {
  computeStandings,
  computePlayersStats,
  computeWeekLeaders,
  evaluateMatchRatingsAndMOTM
} from '../rating.js';
import {
  buildAvatarDataUri,
  renderTeamCrestHTML,
  formatRatingComma,
  getRatingBadgeHex,
  escapeHtml,
  showToast
} from '../utils.js';

function pickVariant(seedStr, list) {
  let hash = 0;
  const str = String(seedStr || '');
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  return list[Math.abs(hash) % list.length];
}

function formatDateIndo(dateStr) {
  if (!dateStr) return 'Jadwal KPR';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  return `${parseInt(parts[2], 10)} ${months[mIdx]} ${parts[0]}`;
}

function getPlayerWeekTeam(week, playerId) {
  const sPid = String(playerId);
  if (week && Array.isArray(week.teams)) {
    const found = week.teams.find((t) => Array.isArray(t.playerIds) && t.playerIds.some((id) => String(id) === sPid));
    if (found) return found;
  }
  return null;
}

function computeWeekNewsDigest(week) {
  const playedMatches = (week.matches || []).filter((m) => m.played);
  const standings = computeStandings([week]).filter((s) => s.p > 0);
  const playerStats = computePlayersStats([week]).filter((s) => s.matches > 0);
  const leaders = computeWeekLeaders([week]);

  // MOTM Pekan Ini: prioritas peraih gelar MOTM terbanyak pekan ini, tie-break avgRating & poin, fallback MVP
  const motmLeader = [...playerStats].sort(
    (a, b) =>
      b.motmCount - a.motmCount ||
      b.avgRating - a.avgRating ||
      b.points - a.points ||
      b.goals - a.goals
  )[0] || leaders.mvp || null;

  const champion = standings[0] || null;
  const runnerUp = standings[1] || null;

  // Hitung total gol pekan ini & laga paling pecah (gol terbanyak / selisih terbesar)
  let totalGoals = 0;
  let hottestMatch = null;
  playedMatches.forEach((m, idx) => {
    const { scores } = evaluateMatchRatingsAndMOTM(m);
    const sum = scores.homeScore + scores.awayScore;
    totalGoals += sum;
    if (!hottestMatch || sum > hottestMatch.total || (sum === hottestMatch.total && Math.abs(scores.homeScore - scores.awayScore) > hottestMatch.diff)) {
      const ht = getTeamById(week, m.homeTeamId);
      const at = getTeamById(week, m.awayTeamId);
      hottestMatch = {
        matchNum: idx + 1,
        homeName: ht.name,
        awayName: at.name,
        homeScore: scores.homeScore,
        awayScore: scores.awayScore,
        total: sum,
        diff: Math.abs(scores.homeScore - scores.awayScore)
      };
    }
  });

  return {
    week,
    playedCount: playedMatches.length,
    totalMatches: (week.matches || []).length,
    totalGoals,
    hottestMatch,
    standings,
    champion,
    runnerUp,
    motm: motmLeader,
    mvp: leaders.mvp,
    bestGK: leaders.bestGoalkeeper,
    topScorer: leaders.topScorer,
    topAssist: leaders.topAssist
  };
}

function buildChampionsArticle(digest) {
  const { champion, runnerUp, week } = digest;
  if (!champion) {
    return {
      headline: 'Gelar Champions Masih Kosong, Siapa Nih yang Bakal Naik Takhta?',
      body: `Belum ada pertandingan selesai di ${week.name}. Begitu peluit panjang ditiup dan skor diinput, tim paling gacor bakal langsung nongkrong di puncak klasemen!`
    };
  }

  const sg = champion.gf - champion.ga;
  const sgStr = sg > 0 ? `+${sg}` : String(sg);
  const unbeaten = champion.l === 0 && champion.p > 0;
  const gap = runnerUp ? champion.pts - runnerUp.pts : 0;

  let headline;
  if (unbeaten) {
    headline = pickVariant(week.id + '_ch_h1', [
      `${champion.name} NGGAK ADA OBAT! Tak Terkalahkan & Sah Jadi Champions ${week.name}!`,
      `Mode Dewa Aktif! ${champion.name} Sapu Bersih Tanpa Kalah di ${week.name}!`
    ]);
  } else if (gap >= 4) {
    headline = pickVariant(week.id + '_ch_h2', [
      `${champion.name} Terlalu OP! Menang Jauh & Bawa Pulang Gelar Champions ${week.name}!`,
      `Jauh Ninggalin Lawan, ${champion.name} Resmi Kunci Gelar Champions Pekan Ini!`
    ]);
  } else {
    headline = pickVariant(week.id + '_ch_h3', [
      `Drama Panas! ${champion.name} Sukses Angkat Piala Champions ${week.name}!`,
      `Mental Juara Bicara! ${champion.name} Keluar Jadi Penguasa Lapangan di ${week.name}!`
    ]);
  }

  const chaseText = runnerUp
    ? gap === 0
      ? `Persaingan super mepet banget sama ${runnerUp.name} yang sama-sama ngumpulin ${runnerUp.pts} poin, tapi ${champion.name} unggul tipis lewat selisih gol (${sgStr})!`
      : gap <= 2
        ? `Sempet dikejar ketat sama ${runnerUp.name} (${runnerUp.pts} poin), tapi anak-anak ${champion.name} tetap dingin dan sukses jaga jarak sampai akhir!`
        : `Nggak kasih napas buat ${runnerUp.name} di posisi dua (${runnerUp.pts} poin), ${champion.name} langsung tancap gas dengan keunggulan ${gap} poin!`
    : `Dominasi penuh dari awal sampai akhir bikin lawan susah cari celah!`;

  const body = `Resmi sudah! ${champion.name} keluar sebagai Tim Champions di ${week.name} usai mengoleksi ${champion.pts} poin dari ${champion.p} laga (${champion.w} Menang, ${champion.d} Imbang, ${champion.l} Kalah). Lini depan mereka rajin nyetak ${champion.gf} gol dan cuma kebobolan ${champion.ga} kali (SG ${sgStr}). ${unbeaten ? 'Gokilnya lagi, mereka belum tersentuh kekalahan sama sekali pekan ini! ' : ''}${chaseText}`;

  return { headline, body };
}

function buildMotmArticle(digest) {
  const { motm, week } = digest;
  if (!motm) {
    return {
      headline: 'Kursi MOTM Pekan Ini Masih Menunggu Sang Bintang!',
      body: 'Belum ada data pertandingan selesai. Siap-siap unjuk gigi biar nama kamu mejeng jadi bintang utama di berita pekan ini!'
    };
  }

  const name = motm.player.name;
  const team = getPlayerWeekTeam(week, motm.player.id);
  const teamLabel = team ? team.name : 'skuadnya';
  const rStr = formatRatingComma(motm.avgRating);
  const motmBadgeText = motm.motmCount > 0 ? `${motm.motmCount}x jadi Man of The Match` : `rating rata-rata tertinggi (${rStr})`;

  const headline = pickVariant(week.id + '_motm', [
    `${name} Lagi On-Fire Parah! Bintang Paling Bersinar di ${week.name}!`,
    `Mainnya Beda Level! ${name} Borong Sorotan Jadi MOTM Pekan Ini!`,
    `Lawan Auto Pusing! ${name} Tampil Gacor Abis & Kunci Gelar MOTM!`
  ]);

  const contribParts = [];
  if (motm.goals > 0) contribParts.push(`${motm.goals} gol`);
  if (motm.assists > 0) contribParts.push(`${motm.assists} assist`);
  if (motm.cleanSheets > 0) contribParts.push(`${motm.cleanSheets} clean sheet`);
  const contribStr = contribParts.length > 0 ? contribParts.join(', ') : `performa solid di ${motm.matches} laga`;

  const body = `Kalau ditanya siapa pemain paling nyala di ${week.name}, jawabannya jelas ${name}! Membela ${teamLabel}, doi tampil konsisten banget dengan catatan ${motmBadgeText} dan rata-rata rating ${rStr}. Kontribusinya nggak main-main: nyumbang ${contribStr} dari ${motm.matches} pertandingan (${motm.wins} menang). Pantes banget dapet mahkota bintang lapangan pekan ini!`;

  return { headline, body };
}

function buildBestKeeperArticle(digest) {
  const { bestGK, week } = digest;
  if (!bestGK) {
    return {
      headline: 'Tembok Mistar Belum Teruji Pekan Ini!',
      body: 'Belum ada kiper yang tercatat bermain di laga selesai pekan ini. Nantikan aksi terbang penyelamatan para penjaga gawang KPR!'
    };
  }

  const name = bestGK.player.name;
  const team = getPlayerWeekTeam(week, bestGK.player.id);
  const teamLabel = team ? team.name : 'timnya';
  const rStr = formatRatingComma(bestGK.avgRating);

  const headline = pickVariant(week.id + '_gk', [
    `Tembok Beton! ${name} Bikin Striker Lawan Frustrasi di ${week.name}!`,
    `Gawang Rasa Brankas! ${name} Sah Jadi Best Keeper Pekan Ini!`,
    `Refleks Kilat! ${name} Kunci Gelar Penjaga Gawang Terbaik ${week.name}!`
  ]);

  const csText = bestGK.cleanSheets > 0
    ? `Catetin ${bestGK.cleanSheets} kali Clean Sheet dari ${bestGK.matches} laga, gawang ${teamLabel} bener-bener dijaga ketat kayak pakai gembok ganda!`
    : `Tetap tampil tenang dan penuh determinasi sepanjang ${bestGK.matches} laga bersama ${teamLabel}, bikin lini belakang jauh lebih pede!`;

  const body = `Penghargaan Best Keeper ${week.name} jatuh ke tangan ${name} dengan rating rata-rata ${rStr}. ${csText} Nggak heran kalau lawan sering geleng-geleng kepala tiap bola tembakannya mentah terus di tangan doi!`;

  return { headline, body };
}

function buildTopScorerArticle(digest) {
  const { topScorer, week } = digest;
  if (!topScorer || topScorer.goals <= 0) {
    return {
      headline: 'Sepatu Emas Masih Diperebutkan!',
      body: 'Belum ada gol tercipta pada pekan ini. Para striker masih pemanasan, siap-siap hujan gol di match berikutnya!'
    };
  }

  const name = topScorer.player.name;
  const team = getPlayerWeekTeam(week, topScorer.player.id);
  const teamLabel = team ? team.name : 'timnya';
  const rStr = formatRatingComma(topScorer.avgRating);

  const headline = pickVariant(week.id + '_ts', [
    `Mesin Gol Nggak Ada Rem! ${name} Sabet Top Score dengan ${topScorer.goals} Gol!`,
    `Dapet Peluang Langsung Sikat! ${name} Jadi Predator Paling Tajam di ${week.name}!`,
    `Gacor di Depan Gawang! ${name} Puncaki Daftar Top Score Pekan Ini!`
  ]);

  const body = `Jangan kasih ruang sedikit pun buat ${name}! Di ${week.name}, pemain andalan ${teamLabel} ini sukses melesakkan ${topScorer.goals} gol dari ${topScorer.matches} laga (rata-rata rating ${rStr})${topScorer.assists > 0 ? ` plus bonus ${topScorer.assists} assist` : ''}. Finishing-nya dingin banget, bikin kiper lawan kerja lembur tiap kali ${name} dapet bola di depan kotak penalti!`;

  return { headline, body };
}

function buildTopAssistArticle(digest) {
  const { topAssist, week } = digest;
  if (!topAssist || topAssist.assists <= 0) {
    return {
      headline: 'Raja Umpan Manja Masih Belum Muncul!',
      body: 'Belum ada catatan assist di pekan ini. Tunggu aksi umpan terobosan manis dari para playmaker KPR!'
    };
  }

  const name = topAssist.player.name;
  const team = getPlayerWeekTeam(week, topAssist.player.id);
  const teamLabel = team ? team.name : 'timnya';
  const rStr = formatRatingComma(topAssist.avgRating);

  const headline = pickVariant(week.id + '_ta', [
    `Pelayan Kelas VIP! ${name} Jadi Raja Assist dengan ${topAssist.assists} Umpan Matang!`,
    `Visi Bermain Kayak Radar! ${name} Borong Top Assist di ${week.name}!`,
    `Umpannya Bikin Rekan Tinggal Tap-In! ${name} Kunci Gelar Top Assist!`
  ]);

  const body = `Di balik gol-gol keren ${teamLabel}, ada otak serangan bernama ${name}! Sepanjang ${week.name}, doi sukses ngasih ${topAssist.assists} assist manis dalam ${topAssist.matches} pertandingan dengan rating ${rStr}${topAssist.goals > 0 ? ` (sambil ikut nyumbang ${topAssist.goals} gol juga, lengkap banget!)` : ''}. Visinya tajam, umpannya pas banget kayak diukur pakai penggaris—teman setim tinggal dorong masuk gawang!`;

  return { headline, body };
}

function buildWeeklyStorySummary(digest) {
  const { week, playedCount, totalGoals, hottestMatch, champion, motm } = digest;
  const avgGoals = playedCount > 0 ? (totalGoals / playedCount).toFixed(1).replace('.', ',') : '0';
  const hottestText = hottestMatch && hottestMatch.total > 0
    ? `Laga paling pecah jatuh pada Match #${hottestMatch.matchNum} saat ${hottestMatch.homeName} ketemu ${hottestMatch.awayName} yang berakhir ${hottestMatch.homeScore}-${hottestMatch.awayScore} (total ${hottestMatch.total} gol)!`
    : `Semua laga berlangsung ketat dengan pertahanan yang sama-sama disiplin.`;

  return `Total ${playedCount} pertandingan seru berhasil digelar di ${week.venue || 'Kuin Mini Soccer Arena'} pada ${formatDateIndo(week.date)} dengan hujan ${totalGoals} gol (rata-rata ${avgGoals} gol per match). ${hottestText} ${champion ? `${champion.name} sukses pulang dengan kepala tegak sebagai Champions` : 'Persaingan masih terbuka lebar'}${motm ? `, sementara ${motm.player.name} jadi buah bibir paling ramai berkat aksi gokilnya sepanjang pekan!` : '!'}`;
}

function resolveTargetNewsWeek() {
  const weeks = (store.appState && store.appState.weeks) || [];
  if (weeks.length === 0) return { displayWeek: null, isFallbackFromEmptyActive: false, activeWeek: null };

  // Jika user memilih edisi tertentu di News, pakai itu
  if (store.newsWeekId) {
    const picked = weeks.find((w) => String(w.id) === String(store.newsWeekId));
    if (picked) return { displayWeek: picked, isFallbackFromEmptyActive: false, activeWeek: getActiveWeek() };
  }

  const active = getActiveWeek();
  const activePlayed = (active && active.matches || []).filter((m) => m.played).length;
  if (active && activePlayed > 0) {
    return { displayWeek: active, isFallbackFromEmptyActive: false, activeWeek: active };
  }

  // Jika pekan aktif belum dimulai (0 match selesai), tampilkan otomatis edisi pekan terbaru yang sudah punya hasil
  for (let i = weeks.length - 1; i >= 0; i--) {
    const cnt = (weeks[i].matches || []).filter((m) => m.played).length;
    if (cnt > 0) {
      return { displayWeek: weeks[i], isFallbackFromEmptyActive: true, activeWeek: active };
    }
  }

  return { displayWeek: active || weeks[weeks.length - 1], isFallbackFromEmptyActive: false, activeWeek: active };
}

export function selectNewsWeek(weekId) {
  store.newsWeekId = String(weekId || '');
  renderNewsTab();
  const section = document.getElementById('tab-news');
  if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function renderNewsTab() {
  const container = document.getElementById('news-page-content');
  if (!container) return;

  const weeks = (store.appState && store.appState.weeks) || [];
  const { displayWeek, isFallbackFromEmptyActive, activeWeek } = resolveTargetNewsWeek();
  if (!displayWeek) {
    container.innerHTML = `<div class="bg-kpr-card rounded-2xl border border-kpr-border p-8 text-center text-sm text-zinc-400">Belum ada data pekan liga.</div>`;
    return;
  }

  const digest = computeWeekNewsDigest(displayWeek);
  const clubLogo = (store.appState && store.appState.clubLogo) || './assets/kpr-logo.png?v=2.16';
  const champArticle = buildChampionsArticle(digest);
  const motmArticle = buildMotmArticle(digest);
  const gkArticle = buildBestKeeperArticle(digest);
  const scorerArticle = buildTopScorerArticle(digest);
  const assistArticle = buildTopAssistArticle(digest);
  const storySummary = buildWeeklyStorySummary(digest);

  const renderAwardCard = ({ badge, badgeIcon, accentBg, accentBorder, accentText, rec, statPill, statSub, article }) => {
    const player = rec ? rec.player : null;
    const team = player ? getPlayerWeekTeam(displayWeek, player.id) : null;
    const rHex = rec ? getRatingBadgeHex(rec.avgRating) : '#52525b';
    const clickAttr = player ? `onclick="openPlayerProfileModal('${player.id}')"` : '';

    return `
      <article class="bg-kpr-card rounded-2xl border border-kpr-border hover:border-white/15 transition overflow-hidden flex flex-col shadow-lg">
        <div class="px-4 py-3 border-b border-kpr-border flex items-center justify-between gap-2 ${accentBg}">
          <span class="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider ${accentText}">
            <i class="${badgeIcon}"></i>
            <span>${badge}</span>
          </span>
          ${rec ? `
            <span class="px-2 py-0.5 rounded-full text-[11px] font-black text-white shadow" style="background-color:${rHex};">
              Rating ${formatRatingComma(rec.avgRating)}
            </span>
          ` : `<span class="text-[10px] font-bold text-zinc-500">Menunggu Laga</span>`}
        </div>

        <div class="p-4 sm:p-5 flex-1 flex flex-col gap-3.5">
          ${player ? `
            <div ${clickAttr} class="cursor-pointer group flex items-center gap-3.5 p-3 rounded-2xl bg-kpr-elevated/80 border ${accentBorder} hover:bg-zinc-900 transition">
              <div class="relative shrink-0">
                <img src="${player.photo || buildAvatarDataUri(player.name, team ? team.color : '#ec4899')}" alt="${escapeHtml(player.name)}" class="w-14 h-14 rounded-2xl object-cover border-2 border-white/15 group-hover:scale-105 transition shadow-md" />
                ${team ? `<span class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-zinc-950" style="background-color:${team.color || '#ec4899'};" title="${escapeHtml(team.name)}"></span>` : ''}
              </div>
              <div class="min-w-0 flex-1">
                <div class="text-sm sm:text-base font-black text-white truncate group-hover:text-pink-400 transition">
                  ${escapeHtml(player.name)}
                </div>
                <div class="text-[11px] text-zinc-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                  ${team ? `<span class="font-bold text-zinc-200">${escapeHtml(team.name)}</span><span>•</span>` : ''}
                  <span>${rec.primaryPos}</span>
                  <span>•</span>
                  <span>${rec.matches} Match</span>
                </div>
                <div class="mt-1.5 flex items-center gap-1.5 flex-wrap">
                  <span class="px-2 py-0.5 rounded-lg bg-zinc-950 border border-white/10 text-[11px] font-extrabold ${accentText}">${statPill}</span>
                  ${statSub ? `<span class="text-[10.5px] font-semibold text-zinc-400">${statSub}</span>` : ''}
                </div>
              </div>
            </div>
          ` : `
            <div class="p-3 rounded-2xl bg-kpr-elevated/60 border border-kpr-border text-xs text-zinc-500 text-center">
              Belum ada pemenang untuk kategori ini di pekan ini.
            </div>
          `}

          <div class="space-y-1.5 flex-1">
            <h4 class="text-sm font-extrabold text-white leading-snug">${escapeHtml(article.headline)}</h4>
            <p class="text-xs text-zinc-300 leading-relaxed">${escapeHtml(article.body)}</p>
          </div>
        </div>
      </article>
    `;
  };

  // Arsip edisi semua pekan (terbaru di atas)
  const archiveWeeks = [...weeks].reverse();
  const archiveHtml = archiveWeeks.map((w) => {
    const d = computeWeekNewsDigest(w);
    const isSelected = String(w.id) === String(displayWeek.id);
    return `
      <button type="button" onclick="selectNewsWeek('${w.id}')" class="text-left rounded-2xl p-3.5 border transition flex flex-col gap-2 ${
        isSelected
          ? 'bg-pink-500/15 border-pink-500/50 shadow-lg shadow-pink-500/10'
          : 'bg-kpr-elevated/70 border-kpr-border hover:border-white/20 hover:bg-zinc-900'
      }">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-black text-white truncate">${escapeHtml(w.name)}</span>
          ${isSelected
            ? `<span class="px-2 py-0.5 rounded-full bg-pink-500 text-white text-[9px] font-black shrink-0">DIBACA</span>`
            : `<span class="text-[10px] font-semibold text-zinc-400 shrink-0">${d.playedCount} Match</span>`
          }
        </div>
        <div class="text-[10.5px] text-zinc-400 flex items-center gap-1.5">
          <i class="fa-regular fa-calendar text-pink-400"></i>
          <span>${escapeHtml(formatDateIndo(w.date))}</span>
        </div>
        <div class="pt-1.5 border-t border-white/[0.06] space-y-1 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <span class="text-zinc-400">🏆 Champions</span>
            <span class="font-extrabold text-amber-300 truncate">${d.champion ? escapeHtml(d.champion.name) : 'Belum ada'}</span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-zinc-400">👑 MOTM</span>
            <span class="font-bold text-white truncate">${d.motm ? escapeHtml(d.motm.player.name) : '-'}</span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-zinc-400">⚽ Top Score</span>
            <span class="font-bold text-emerald-300 truncate">${d.topScorer && d.topScorer.goals > 0 ? `${escapeHtml(d.topScorer.player.name)} (${d.topScorer.goals}G)` : '-'}</span>
          </div>
        </div>
      </button>
    `;
  }).join('');

  const champTeamObj = digest.champion
    ? (displayWeek.teams || []).find((t) => t.name === digest.champion.name) || { name: digest.champion.name, color: digest.champion.color, logo: digest.champion.logo }
    : null;

  container.innerHTML = `
    ${isFallbackFromEmptyActive && activeWeek ? `
      <div class="rounded-2xl bg-sky-500/10 border border-sky-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-200">
        <div class="flex items-center gap-2">
          <i class="fa-solid fa-bullhorn text-sky-400"></i>
          <span><strong>${escapeHtml(activeWeek.name)}</strong> belum ada match selesai, jadi News otomatis nampilin edisi panas terbaru: <strong>${escapeHtml(displayWeek.name)}</strong>!</span>
        </div>
        <button type="button" onclick="switchTab('match')" class="px-3 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] font-extrabold transition">Ke Tab Match →</button>
      </div>
    ` : ''}

    <!-- HERO MASTHEAD & BERITA UTAMA TIM CHAMPIONS -->
    <section class="relative rounded-3xl overflow-hidden border border-pink-500/30 bg-gradient-to-br from-[#1f1020] via-[#131318] to-[#0b0b0f] shadow-2xl">
      <div class="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-pink-600/15 blur-3xl"></div>
      <div class="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl"></div>

      <div class="relative z-10 p-5 sm:p-7 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 flex-wrap">
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-600 text-white text-[10.5px] font-black uppercase tracking-widest shadow-md shadow-pink-600/30">
              <i class="fa-solid fa-fire"></i>
              <span>KPR WEEKLY NEWS</span>
            </span>
            <span class="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-bold text-zinc-200">
              ${escapeHtml(displayWeek.name)} • ${escapeHtml(formatDateIndo(displayWeek.date))}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select id="news-edition-select" onchange="selectNewsWeek(this.value)" class="bg-zinc-900/90 border border-white/15 text-white text-xs font-bold rounded-xl px-3 py-2 cursor-pointer">
              ${archiveWeeks.map((w) => `<option value="${w.id}" ${String(w.id) === String(displayWeek.id) ? 'selected' : ''}>Edisi: ${escapeHtml(w.name)}</option>`).join('')}
            </select>
            <button type="button" onclick="shareNewsWhatsApp('${displayWeek.id}')" class="px-3.5 py-2 rounded-xl bg-green-600/20 hover:bg-green-600/30 border border-green-500/40 text-green-300 text-xs font-extrabold flex items-center gap-1.5 transition">
              <i class="fa-brands fa-whatsapp"></i>
              <span>Salin Berita WA</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <!-- Kolom Kiri: Headline & Artikel Utama Champions -->
          <div class="lg:col-span-7 flex flex-col justify-between space-y-4">
            <div class="space-y-2.5">
              <div class="inline-flex items-center gap-2 text-amber-300 text-xs font-black uppercase tracking-wider">
                <i class="fa-solid fa-trophy"></i>
                <span>TIM CHAMPIONS PEKAN INI</span>
              </div>
              <h2 class="text-xl sm:text-3xl font-black text-white leading-tight tracking-tight">
                ${escapeHtml(champArticle.headline)}
              </h2>
              <p class="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                ${escapeHtml(champArticle.body)}
              </p>
            </div>

            <div class="rounded-2xl bg-black/35 border border-white/[0.08] p-3.5 space-y-1.5">
              <div class="text-[10.5px] font-black uppercase tracking-wider text-pink-400 flex items-center gap-1.5">
                <i class="fa-solid fa-newspaper"></i>
                <span>Rangkuman Panas Pekan Ini</span>
              </div>
              <p class="text-xs text-zinc-300 leading-relaxed">${escapeHtml(storySummary)}</p>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-1">
              <button type="button" onclick="switchTab('infografis')" class="px-3.5 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-pink-600/25 transition">
                <i class="fa-solid fa-chart-pie"></i>
                <span>Buka Statistic &amp; Poster</span>
              </button>
              <button type="button" onclick="switchTab('match')" class="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 text-xs font-bold flex items-center gap-1.5 transition">
                <i class="fa-solid fa-futbol"></i>
                <span>Lihat Detail Skor Match</span>
              </button>
              <button type="button" onclick="switchTab('recap')" class="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 text-xs font-bold flex items-center gap-1.5 transition">
                <i class="fa-solid fa-ranking-star"></i>
                <span>Klasemen &amp; Rekap</span>
              </button>
            </div>
          </div>

          <!-- Kolom Kanan: Kartu Champions + Klasemen Singkat -->
          <div class="lg:col-span-5 rounded-2xl bg-zinc-950/75 border border-amber-400/30 p-4 sm:p-5 flex flex-col justify-between gap-4">
            ${digest.champion && champTeamObj ? `
              <div class="flex items-center gap-3.5 pb-3.5 border-b border-white/10">
                <div class="relative shrink-0">
                  ${renderTeamCrestHTML(champTeamObj, 'w-16 h-16 rounded-2xl shadow-xl', 'text-xl')}
                  <span class="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-amber-400 text-black flex items-center justify-center text-xs font-black shadow-lg">
                    <i class="fa-solid fa-crown"></i>
                  </span>
                </div>
                <div class="min-w-0">
                  <span class="text-[10px] font-black uppercase tracking-widest text-amber-300">CHAMPIONS • #1 KLASEMEN</span>
                  <h3 class="text-lg sm:text-xl font-black text-white truncate">${escapeHtml(digest.champion.name)}</h3>
                  <div class="flex items-center gap-2 mt-1">
                    <span class="px-2.5 py-0.5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-black">${digest.champion.pts} POIN</span>
                    <span class="text-[11px] font-bold text-zinc-400">${digest.champion.w}M • ${digest.champion.d}S • ${digest.champion.l}K</span>
                  </div>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2 text-center">
                <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] py-2 px-1">
                  <div class="text-[10px] text-zinc-400 font-bold">Main</div>
                  <div class="text-base font-black text-white">${digest.champion.p}</div>
                </div>
                <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] py-2 px-1">
                  <div class="text-[10px] text-zinc-400 font-bold">Gol Masuk</div>
                  <div class="text-base font-black text-emerald-400">${digest.champion.gf}</div>
                </div>
                <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] py-2 px-1">
                  <div class="text-[10px] text-zinc-400 font-bold">Selisih Gol</div>
                  <div class="text-base font-black text-sky-400">${digest.champion.gf - digest.champion.ga >= 0 ? '+' : ''}${digest.champion.gf - digest.champion.ga}</div>
                </div>
              </div>

              <div class="space-y-1.5">
                <div class="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500">Klasemen Pekan Ini</div>
                ${digest.standings.slice(0, 4).map((st, idx) => `
                  <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl ${idx === 0 ? 'bg-amber-400/10 border border-amber-400/25' : 'bg-white/[0.03] border border-white/[0.05]'} text-xs">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-5 text-center font-black ${idx === 0 ? 'text-amber-300' : 'text-zinc-500'}">#${idx + 1}</span>
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${st.color || '#ec4899'};"></span>
                      <span class="font-bold text-white truncate">${escapeHtml(st.name)}</span>
                    </div>
                    <div class="flex items-center gap-2 shrink-0 text-[11px]">
                      <span class="text-zinc-400">${st.w}M-${st.d}S-${st.l}K</span>
                      <span class="font-black ${idx === 0 ? 'text-amber-300' : 'text-pink-400'}">${st.pts} pts</span>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : `
              <div class="my-auto text-center py-6 space-y-2">
                <img src="${clubLogo}" alt="KPR" class="w-14 h-14 rounded-2xl object-cover mx-auto border border-white/15" />
                <div class="text-sm font-black text-white">Kick-Off Sebentar Lagi!</div>
                <p class="text-xs text-zinc-400">Input hasil match di tab <strong>Match</strong> untuk memunculkan Tim Champions &amp; berita pekanan otomatis.</p>
              </div>
            `}
          </div>
        </div>
      </div>
    </section>

    <!-- 4 SOROTAN INDIVIDU PEKAN INI: MOTM, BEST KEEPER, TOP SCORE, TOP ASSIST -->
    <section class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-base sm:text-lg font-black text-white flex items-center gap-2">
            <i class="fa-solid fa-star text-amber-400"></i>
            <span>Bintang Lapangan — ${escapeHtml(displayWeek.name)}</span>
          </h3>
          <p class="text-xs text-zinc-400">Klik kartu pemain mana saja untuk melihat Kartu Profil &amp; grafik tren gol/assist mereka.</p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${renderAwardCard({
          badge: 'MOTM Pekan Ini',
          badgeIcon: 'fa-solid fa-crown',
          accentBg: 'bg-amber-500/10',
          accentBorder: 'border-amber-400/30',
          accentText: 'text-amber-300',
          rec: digest.motm,
          statPill: digest.motm ? (digest.motm.motmCount > 0 ? `👑 ${digest.motm.motmCount}x MOTM` : `⭐ MVP Pekan`) : '-',
          statSub: digest.motm ? `${digest.motm.goals}G • ${digest.motm.assists}A • ${digest.motm.points} Poin` : '',
          article: motmArticle
        })}

        ${renderAwardCard({
          badge: 'Best Keeper Pekan Ini',
          badgeIcon: 'fa-solid fa-hand',
          accentBg: 'bg-cyan-500/10',
          accentBorder: 'border-cyan-400/30',
          accentText: 'text-cyan-300',
          rec: digest.bestGK,
          statPill: digest.bestGK ? `🧤 ${digest.bestGK.cleanSheets} Clean Sheet` : '-',
          statSub: digest.bestGK ? `${digest.bestGK.wins} Menang dari ${digest.bestGK.matches} Match` : '',
          article: gkArticle
        })}

        ${renderAwardCard({
          badge: 'Top Score Pekan Ini',
          badgeIcon: 'fa-solid fa-futbol',
          accentBg: 'bg-emerald-500/10',
          accentBorder: 'border-emerald-400/30',
          accentText: 'text-emerald-300',
          rec: digest.topScorer && digest.topScorer.goals > 0 ? digest.topScorer : null,
          statPill: digest.topScorer ? `⚽ ${digest.topScorer.goals} Gol` : '-',
          statSub: digest.topScorer ? `${digest.topScorer.assists} Assist • ${digest.topScorer.matches} Match` : '',
          article: scorerArticle
        })}

        ${renderAwardCard({
          badge: 'Top Assist Pekan Ini',
          badgeIcon: 'fa-solid fa-wand-magic-sparkles',
          accentBg: 'bg-sky-500/10',
          accentBorder: 'border-sky-400/30',
          accentText: 'text-sky-300',
          rec: digest.topAssist && digest.topAssist.assists > 0 ? digest.topAssist : null,
          statPill: digest.topAssist ? `👟 ${digest.topAssist.assists} Assist` : '-',
          statSub: digest.topAssist ? `${digest.topAssist.goals} Gol • ${digest.topAssist.matches} Match` : '',
          article: assistArticle
        })}
      </div>
    </section>

    <!-- ARSIP BERITA PEKAN LAINNYA -->
    <section class="bg-kpr-card rounded-2xl border border-kpr-border p-4 sm:p-5 space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm sm:text-base font-black text-white flex items-center gap-2">
          <i class="fa-solid fa-clock-rotate-left text-pink-500"></i>
          <span>Arsip Berita KPR Setiap Pekan (${weeks.length} Edisi)</span>
        </h3>
        <span class="text-[11px] text-zinc-400">Ketuk pekan mana saja untuk baca berita lengkapnya</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${archiveHtml}
      </div>
    </section>
  `;

  document.dispatchEvent(new CustomEvent('kpr:sync-selects'));
}

export async function shareNewsWhatsApp(weekId) {
  const weeks = (store.appState && store.appState.weeks) || [];
  const week = weeks.find((w) => String(w.id) === String(weekId)) || getActiveWeek();
  if (!week) return;

  const d = computeWeekNewsDigest(week);
  const champ = buildChampionsArticle(d);
  const motm = buildMotmArticle(d);
  const gk = buildBestKeeperArticle(d);
  const ts = buildTopScorerArticle(d);
  const ta = buildTopAssistArticle(d);

  const lines = [
    `🔥 *KPR WEEKLY NEWS — ${week.name.toUpperCase()}* 🔥`,
    `📅 ${formatDateIndo(week.date)} | 📍 ${week.venue || 'Kuin Mini Soccer Arena'}`,
    ``,
    `🏆 *TIM CHAMPIONS:* ${d.champion ? `${d.champion.name} (${d.champion.pts} Poin | ${d.champion.w}M-${d.champion.d}S-${d.champion.l}K)` : 'Belum ada'}`,
    `${champ.body}`,
    ``,
    `👑 *MOTM PEKAN INI:* ${d.motm ? `${d.motm.player.name} (Rating ${formatRatingComma(d.motm.avgRating)} | ${d.motm.motmCount}x MOTM)` : '-'}`,
    `${motm.body}`,
    ``,
    `🧤 *BEST KEEPER:* ${d.bestGK ? `${d.bestGK.player.name} (${d.bestGK.cleanSheets} CS | Rating ${formatRatingComma(d.bestGK.avgRating)})` : '-'}`,
    `${gk.body}`,
    ``,
    `⚽ *TOP SCORE:* ${d.topScorer && d.topScorer.goals > 0 ? `${d.topScorer.player.name} (${d.topScorer.goals} Gol)` : '-'}`,
    `${ts.body}`,
    ``,
    `👟 *TOP ASSIST:* ${d.topAssist && d.topAssist.assists > 0 ? `${d.topAssist.player.name} (${d.topAssist.assists} Assist)` : '-'}`,
    `${ta.body}`,
    ``,
    `_Cek statistik lengkap & profil pemain di KUIN PARK RANGERS Hub!_`
  ];

  const text = lines.join('\n');
  try {
    await navigator.clipboard.writeText(text);
    showToast('Berita pekanan berhasil disalin! Tinggal paste ke Grup WA!');
  } catch (e) {
    showToast('Gagal menyalin otomatis. Coba ulangi.', 'error');
  }
}
