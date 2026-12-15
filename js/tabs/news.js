// =========================================================
// TAB 0 (HALAMAN UTAMA): NEWS — BERITA LIGA PEKANAN KPR
// Berisi artikel bahasa gaul santai & informatif untuk:
// Tim Champions, MOTM, Best Keeper, Top Score & Top Assist
// =========================================================

import {
  store,
  getActiveWeek,
  getPlayerById,
  getTeamById,
  triggerRenderAll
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
  const bottomTeam = standings.length >= 2 ? standings[standings.length - 1] : null;
  const bottomRank = standings.length;

  // Kumpulkan daftar pemain yang membela tim peringkat paling bawah pada pekan ini
  const bottomTeamPlayers = [];
  if (bottomTeam) {
    const statsByPid = new Map();
    playerStats.forEach((ps) => statsByPid.set(String(ps.player.id), ps));

    const seenPids = new Set();
    const matchedTeamObj = (week.teams || []).find(
      (t) => String(t.name || '').trim().toLowerCase() === String(bottomTeam.name || '').trim().toLowerCase()
    );
    const addPid = (pid, posFallback = 'MID') => {
      const sPid = String(pid);
      if (!sPid || seenPids.has(sPid)) return;
      seenPids.add(sPid);
      const master = getPlayerById(sPid);
      const ps = statsByPid.get(sPid);
      const pos = (matchedTeamObj && matchedTeamObj.playerPositions && matchedTeamObj.playerPositions[sPid]) ||
        (ps && ps.primaryPos) ||
        master.preferredPos ||
        posFallback;
      bottomTeamPlayers.push({
        id: sPid,
        name: master.name,
        photo: master.photo || '',
        number: master.number || '',
        pos,
        goals: ps ? ps.goals : 0,
        assists: ps ? ps.assists : 0,
        avgRating: ps ? ps.avgRating : 0
      });
    };

    if (matchedTeamObj && Array.isArray(matchedTeamObj.playerIds)) {
      matchedTeamObj.playerIds.forEach((pid) => addPid(pid));
    }
    playedMatches.forEach((m) => {
      const ht = getTeamById(week, m.homeTeamId);
      const at = getTeamById(week, m.awayTeamId);
      if (ht && String(ht.name || '').trim().toLowerCase() === String(bottomTeam.name || '').trim().toLowerCase()) {
        ((m.lineups && m.lineups.home) || []).forEach((e) => addPid(e.playerId, e.pos));
      }
      if (at && String(at.name || '').trim().toLowerCase() === String(bottomTeam.name || '').trim().toLowerCase()) {
        ((m.lineups && m.lineups.away) || []).forEach((e) => addPid(e.playerId, e.pos));
      }
    });

    const posOrder = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    bottomTeamPlayers.sort((a, b) => (posOrder[a.pos] ?? 9) - (posOrder[b.pos] ?? 9) || a.name.localeCompare(b.name));
  }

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
    bottomTeam,
    bottomRank,
    bottomTeamPlayers,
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

function formatNameListIndo(names) {
  if (!names || names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} dan ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, dan ${names[names.length - 1]}`;
}

function buildBottomTeamArticle(digest) {
  const { bottomTeam, bottomRank, bottomTeamPlayers, champion, week } = digest;
  if (!bottomTeam) {
    return {
      headline: 'Meja Pundit Masih Sepi: Belum Ada Penghuni Dasar Klasemen!',
      quote: 'Nikmati dulu posisi aman sebelum peluit kick-off berbunyi.',
      paragraphs: [
        `Belum ada klasemen akhir untuk ${week.name}. Semua tim masih boleh pasang muka sangar dan merasa calon juara sebelum skor pertandingan mulai masuk!`
      ],
      body: `Belum ada klasemen akhir untuk ${week.name}. Semua tim masih boleh pasang muka sangar dan merasa calon juara sebelum skor pertandingan mulai masuk!`
    };
  }

  const sg = bottomTeam.gf - bottomTeam.ga;
  const sgStr = sg > 0 ? `+${sg}` : String(sg);
  const gapPts = champion ? Math.max(0, champion.pts - bottomTeam.pts) : 0;

  const gks = bottomTeamPlayers.filter((p) => p.pos === 'GK').map((p) => p.name);
  const defs = bottomTeamPlayers.filter((p) => p.pos === 'DEF').map((p) => p.name);
  const mids = bottomTeamPlayers.filter((p) => p.pos === 'MID').map((p) => p.name);
  const fwds = bottomTeamPlayers.filter((p) => p.pos === 'FWD').map((p) => p.name);
  const gkNames = formatNameListIndo(gks);
  const defNames = formatNameListIndo(defs);
  const midNames = formatNameListIndo(mids);
  const fwdNames = formatNameListIndo(fwds);

  const headline = pickVariant(week.id + '_bot_pundit', [
    `KOLOM PUNDIT: ${bottomTeam.name} Resmi Jadi "Donatur Poin Paling Dermawan" di Dasar Klasemen ${week.name}!`,
    `BEDAH TAKTIK KOCAK: ${bottomTeam.name} Parkir Paling Bawah (#${bottomRank}) — Main Bola atau Lagi Wisata Keliling Lapangan?`,
    `ANALISIS TAJAM MEJA PUNDIT: ${bottomTeam.name} Kunci Posisi Juru Kunci ${week.name}, Sinyal Gol Masih Hilang di Udara!`
  ]);

  // Paragraf 1: Pembuka ala pundit TV bola + roasting rekor poin & kemenangan
  const recordRoast = bottomTeam.w === 0
    ? `Zero victory alias nihil kemenangan! Dari ${bottomTeam.p} pertandingan, catatannya ${bottomTeam.w} menang, ${bottomTeam.d} imbang, dan ${bottomTeam.l} kali pulang membawa luka batin. Kalau ini rapor sekolah, tintanya sudah merah menyala sampai wali kelas ikut elus dada.`
    : `Dari ${bottomTeam.p} laga yang dijalani, mereka cuma sanggup nyuri ${bottomTeam.w} kemenangan (${bottomTeam.w}M-${bottomTeam.d}S-${bottomTeam.l}K). Itu pun menurut pantauan meja pundit, kelihatannya menang karena lawan lagi kecapekan ketawa atau belum sempat ngopi sebelum kick-off.`;

  const p1 = `Selamat datang di Bedah Taktik Paling Jujur namun Menyakitkan edisi ${week.name}! Sorotan kamera kali ini terpaksa kita arahkan paling bawah—tepat di posisi #${bottomRank}—tempat ${bottomTeam.name} duduk santai menikmati angin sepoi-sepoi dasar klasemen dengan koleksi ${bottomTeam.pts} poin. ${recordRoast}${champion && gapPts > 0 ? ` Jarak ${gapPts} poin dari sang juara ${champion.name} bikin mereka kalau mau ngintip puncak klasemen harus nyewa teropong bintang dulu!` : ''}`;

  // Paragraf 2: Bedah lini belakang & kiper dengan sebut nama pemain
  const gkLine = gkNames
    ? (bottomTeam.ga >= 8
      ? `Di bawah mistar, ${gkNames} pekan ini kayaknya nggak ikut main mini soccer, melainkan ikut program latihan mungut bola dari dalam jaring—kebobolan ${bottomTeam.ga} gol bikin pinggangnya lebih pegal dari kuli panggul!`
      : `Di bawah mistar, ${gkNames} sudah berusaha keras terbang ke kanan-kiri, tapi ya mau gimana lagi, tembakan lawan datangnya lebih deras daripada notifikasi grup WA pas gajian.`)
    : `Gawang mereka harus rela bobol ${bottomTeam.ga} kali dalam ${bottomTeam.p} laga—hampir kayak pintu minimarket yang kebuka otomatis tiap ada orang lewat!`;

  const defLine = defNames
    ? `Sementara di lini belakang, ${defNames} tampil dengan jiwa keramahtamahan kelas hotel bintang lima: setiap kali striker lawan lewat, bukan dijegal malah dikasih karpet merah sambil dipersilakan masuk kotak penalti.`
    : `Barisan pertahanan mereka juga terlihat sangat ramah tamu, sampai-sampai jalan tol bebas hambatan pun kalah mulus dibanding celah lini belakang ${bottomTeam.name}.`;

  const p2 = `Kalau kita bedah dari sudut pandang taktik—meski jujur agak susah nyari taktiknya sebelah mana—masalah paling mencolok ada di sektor pertahanan yang kemasukan ${bottomTeam.ga} gol dengan selisih gol (${sgStr}). ${gkLine} ${defLine}`;

  // Paragraf 3: Bedah lini tengah & lini depan (striker)
  const midLine = midNames
    ? `Naik ke lini tengah, ${midNames} kelihatan seperti lagi main petak umpet sama bola: pas bola lewat kanan mereka lari ke kiri, pas bola lewat tengah mereka lagi sibuk atur napas sambil merenungi nasib.`
    : `Lini tengah juga tampak sering kehilangan sinyal Wi-Fi, sehingga umpan yang niatnya ke teman sendiri malah nyasar manis ke kaki lawan.`;

  let fwdLine;
  if (bottomTeam.gf === 0) {
    fwdLine = fwdNames
      ? `Dan bagian paling legendaris tentu lini depan yang dihuni ${fwdNames}: ZERO GOL alias 0 gol dari ${bottomTeam.p} pertandingan! Ini bukan lagi mandul, ini sudah masuk kategori puasa gol berjamaah—kiper lawan sampai sempat ngecek HP, balas chat, dan pesan es teh karena saking gabutnya!`
      : `Yang paling bikin geleng-geleng kepala, mereka menutup pekan dengan 0 gol dari ${bottomTeam.p} pertandingan—kiper lawan bisa main sambil duduk santai menikmati pemandangan!`;
  } else if (bottomTeam.gf <= bottomTeam.p) {
    fwdLine = fwdNames
      ? `Di lini serang, ${fwdNames} baru bisa menyumbang ${bottomTeam.gf} gol dari ${bottomTeam.p} laga. Gaya ancang-ancang tendangannya sudah mirip Cristiano Ronaldo, tapi akurasinya lebih sering menyapa pagar besi dan atap lapangan daripada jaring gawang!`
      : `Lini depan yang cuma mencetak ${bottomTeam.gf} gol dari ${bottomTeam.p} laga bikin bola lebih sering nyasar ke luar lapangan daripada masuk gawang.`;
  } else {
    fwdLine = fwdNames
      ? `Sebenarnya barisan depan ${fwdNames} sudah lumayan berjuang dengan ${bottomTeam.gf} gol, cuma ya kasihan juga—di depan capek-capek nyetak satu, di belakang langsung dibales sedekah dua sama lawan!`
      : `Lini depan sebenarnya sudah lumayan berjuang dengan ${bottomTeam.gf} gol, tapi sayangnya bocor di belakang jauh lebih kencang daripada keran gol di depan!`;
  }

  const p3 = `${midLine} ${fwdLine}`;

  // Paragraf 4: Hujatan manis penutup + motivasi ngakak
  const p4 = `Meski begitu, meja pundit tetap angkat topi setinggi-tingginya buat mental baja seluruh punggawa ${bottomTeam.name}. Di saat tim lain sibuk rebutan piala, mereka dengan ikhlas mengambil peran paling mulia di ${week.name}: menjadi donatur poin paling dermawan dan penyebar kebahagiaan bagi seluruh lawan! Saran singkat dari pundit: pulang nanti jangan lupa pijat refleksi, isi ulang bensin stamina, dan kalau perlu pasang GPS di sepatu biar pekan depan ketemu lagi sama yang namanya gawang. Tenang bro, dari dasar klasemen cuma ada satu jalan: naik ke atas—kecuali minggu depan kalian betah banget jadi penghuni tetap lantai dasar ya! 😅`;

  const quote = pickVariant(week.id + '_bot_quote', [
    `"Bukan kalah kelas, cuma lagi sedekah poin biar tim lain ikutan bahagia." — Meja Pundit KPR`,
    `"Gaya main sudah Liga Champions, cuma hasil akhirnya masih butuh mukjizat." — Meja Pundit KPR`,
    `"Stamina boleh habis di menit ke-5, yang penting gaya foto tetap nomor satu!" — Meja Pundit KPR`
  ]);

  const paragraphs = [p1, p2, p3, p4];
  return {
    headline,
    quote,
    paragraphs,
    body: paragraphs.join('\n\n')
  };
}

function buildNewsArticleUrl(weekId, articleKey) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('role');
    url.searchParams.set('tab', 'news');
    if (weekId) url.searchParams.set('week', String(weekId));
    if (articleKey) {
      url.searchParams.set('article', String(articleKey));
      url.hash = `news-article-${articleKey}`;
    } else {
      url.searchParams.delete('article');
      url.hash = '';
    }
    return url.toString();
  } catch (e) {
    return `${window.location.origin}${window.location.pathname}?tab=news&week=${encodeURIComponent(weekId || '')}&article=${encodeURIComponent(articleKey || '')}`;
  }
}

async function copyTextSafe(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

export function initNewsDeepLinkFromUrl() {
  try {
    const url = new URL(window.location.href);
    const tab = url.searchParams.get('tab');
    const week = url.searchParams.get('week');
    const article = url.searchParams.get('article');
    if (tab === 'news' || article) {
      store.currentTab = 'news';
      if (week) store.newsWeekId = String(week);
      if (article) store.highlightNewsArticle = String(article);
    }
  } catch (e) {}
}

export async function shareNewsArticleLink(weekId, articleKey) {
  const weeks = (store.appState && store.appState.weeks) || [];
  const week = weeks.find((w) => String(w.id) === String(weekId)) || getActiveWeek();
  if (!week) return;

  const d = computeWeekNewsDigest(week);
  const articlesMap = {
    champions: { label: 'Tim Champions', ...buildChampionsArticle(d) },
    motm: { label: 'MOTM Pekan Ini', ...buildMotmArticle(d) },
    keeper: { label: 'Best Keeper', ...buildBestKeeperArticle(d) },
    topscore: { label: 'Top Score', ...buildTopScorerArticle(d) },
    topassist: { label: 'Top Assist', ...buildTopAssistArticle(d) },
    jurukunci: { label: 'Peringkat Paling Bawah', ...buildBottomTeamArticle(d) }
  };

  const info = articlesMap[articleKey] || articlesMap.champions;
  const shareUrl = buildNewsArticleUrl(week.id, articleKey);

  // Untuk artikel Juru Kunci, sertakan headline + cuplikan pundit kocak agar langsung bikin ngakak saat dibagikan
  let sharePayload = `📰 *KPR News (${week.name})*\n*${info.headline}*\n\n🔗 Baca selengkapnya:\n${shareUrl}`;
  if (articleKey === 'jurukunci') {
    const botNames = d.bottomTeamPlayers.map((p) => p.name).join(', ');
    const leadPara = (info.paragraphs && info.paragraphs[0]) || info.body;
    sharePayload = [
      `🎙️ *KOLOM PUNDIT KPR — ${week.name.toUpperCase()}* 😅`,
      `*${info.headline}*`,
      ``,
      leadPara,
      ...(botNames ? [``, `👥 *Skuad Juru Kunci:* ${botNames}`] : []),
      ``,
      `🔗 Baca hujatan manis lengkapnya di sini:`,
      shareUrl
    ].join('\n');
  }

  const isMobileTouch = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  if (isMobileTouch && navigator.share) {
    try {
      await navigator.share({
        title: `KPR News: ${info.label} — ${week.name}`,
        text: articleKey === 'jurukunci' ? `🎙️ ${info.headline}\n${info.quote || ''}` : `📰 ${info.headline}`,
        url: shareUrl
      });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }

  const copied = await copyTextSafe(sharePayload);
  if (copied) {
    showToast(`Link & cuplikan artikel "${info.label}" berhasil disalin! Siap dibagikan.`);
  } else {
    showToast(`Salin link ini: ${shareUrl}`, 'info');
  }
}

export async function copyJuruKunciArticleWA(weekId) {
  const weeks = (store.appState && store.appState.weeks) || [];
  const week = weeks.find((w) => String(w.id) === String(weekId)) || getActiveWeek();
  if (!week) return;

  const d = computeWeekNewsDigest(week);
  const bot = buildBottomTeamArticle(d);
  const botNames = d.bottomTeamPlayers.map((p) => p.name).join(', ');
  const shareUrl = buildNewsArticleUrl(week.id, 'jurukunci');

  const lines = [
    `🎙️ *KOLOM PUNDIT KPR — EDISI JURU KUNCI (${week.name.toUpperCase()})* 😅`,
    `*${bot.headline}*`,
    ``,
    ...bot.paragraphs.flatMap((p) => [p, ``]),
    ...(bot.quote ? [`_${bot.quote}_`, ``] : []),
    ...(botNames ? [`👥 *Skuad ${d.bottomTeam ? d.bottomTeam.name : ''} Pekan Ini:* ${botNames}`, ``] : []),
    `🔗 Baca versi web & klik profil pemainnya:`,
    shareUrl
  ];

  const copied = await copyTextSafe(lines.join('\n'));
  if (copied) {
    showToast('Artikel pundit kocak Juru Kunci berhasil disalin! Langsung kirim ke Grup WA!');
  } else {
    showToast('Gagal menyalin otomatis. Coba ulangi.', 'error');
  }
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
  if (weeks.length === 0) return { displayWeek: null, latestPlayedWeek: null };

  // Jika dibuka lewat deep-link ?week=..., sinkronkan langsung ke filter Pekan pada navbar
  if (store.newsWeekId) {
    const picked = weeks.find((w) => String(w.id) === String(store.newsWeekId));
    store.newsWeekId = '';
    if (picked && String(store.appState.activeWeekId) !== String(picked.id)) {
      store.appState.activeWeekId = picked.id;
      store.appState.activeMatchId = picked.matches && picked.matches.length > 0 ? picked.matches[0].id : '';
      const navSel = document.getElementById('week-selector');
      if (navSel) navSel.value = picked.id;
      const matchSel = document.getElementById('match-tab-week-filter');
      if (matchSel) matchSel.value = picked.id;
    }
  }

  const active = getActiveWeek();
  let latestPlayedWeek = null;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if ((weeks[i].matches || []).some((m) => m.played)) {
      latestPlayedWeek = weeks[i];
      break;
    }
  }

  return { displayWeek: active || weeks[weeks.length - 1], latestPlayedWeek };
}

export function selectNewsWeek(weekId) {
  const weeks = (store.appState && store.appState.weeks) || [];
  const picked = weeks.find((w) => String(w.id) === String(weekId));
  if (!picked) return;
  store.appState.activeWeekId = picked.id;
  store.appState.activeMatchId = picked.matches && picked.matches.length > 0 ? picked.matches[0].id : '';
  store.newsWeekId = '';
  triggerRenderAll();
  const section = document.getElementById('tab-news');
  if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function renderNewsTab() {
  const container = document.getElementById('news-page-content');
  if (!container) return;

  const weeks = (store.appState && store.appState.weeks) || [];
  const { displayWeek, latestPlayedWeek } = resolveTargetNewsWeek();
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
  const bottomArticle = buildBottomTeamArticle(digest);
  const storySummary = buildWeeklyStorySummary(digest);

  const renderAwardCard = ({ articleKey, badge, badgeIcon, accentBg, accentBorder, accentText, rec, statPill, statSub, article }) => {
    const player = rec ? rec.player : null;
    const team = player ? getPlayerWeekTeam(displayWeek, player.id) : null;
    const rHex = rec ? getRatingBadgeHex(rec.avgRating) : '#52525b';
    const clickAttr = player ? `onclick="openPlayerProfileModal('${player.id}')"` : '';

    return `
      <article id="news-article-${articleKey}" class="bg-kpr-card rounded-2xl border border-kpr-border hover:border-white/15 transition overflow-hidden flex flex-col shadow-lg scroll-mt-24">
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

          <div class="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <span class="text-[10.5px] text-zinc-500 font-semibold">${escapeHtml(displayWeek.name)}</span>
            <button type="button" onclick="shareNewsArticleLink('${displayWeek.id}', '${articleKey}')" class="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-pink-500/20 border border-white/10 hover:border-pink-400/40 text-zinc-200 hover:text-pink-200 text-[11px] font-bold inline-flex items-center gap-1.5 transition" title="Bagikan / salin link artikel ini">
              <i class="fa-solid fa-share-nodes text-[10px]"></i>
              <span>Share Link</span>
            </button>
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
          <div class="flex items-center justify-between gap-2">
            <span class="text-zinc-400">😅 Juru Kunci</span>
            <span class="font-bold text-rose-300 truncate">${d.bottomTeam ? escapeHtml(d.bottomTeam.name) : '-'}</span>
          </div>
        </div>
      </button>
    `;
  }).join('');

  const champTeamObj = digest.champion
    ? (displayWeek.teams || []).find((t) => t.name === digest.champion.name) || { name: digest.champion.name, color: digest.champion.color, logo: digest.champion.logo }
    : null;
  const bottomTeamObj = digest.bottomTeam
    ? (displayWeek.teams || []).find((t) => t.name === digest.bottomTeam.name) || { name: digest.bottomTeam.name, color: digest.bottomTeam.color, logo: digest.bottomTeam.logo }
    : null;

  container.innerHTML = `
    ${digest.playedCount === 0 && latestPlayedWeek && String(latestPlayedWeek.id) !== String(displayWeek.id) ? `
      <div class="rounded-2xl bg-sky-500/10 border border-sky-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-200">
        <div class="flex items-center gap-2">
          <i class="fa-solid fa-bullhorn text-sky-400"></i>
          <span><strong>${escapeHtml(displayWeek.name)}</strong> belum ada match selesai. Ganti lewat filter <strong>Pekan</strong> di navbar atau buka edisi terbaru yang sudah selesai.</span>
        </div>
        <button type="button" onclick="selectNewsWeek('${latestPlayedWeek.id}')" class="px-3 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] font-extrabold transition">Lihat ${escapeHtml(latestPlayedWeek.name)} →</button>
      </div>
    ` : ''}

    <!-- HERO MASTHEAD & BERITA UTAMA TIM CHAMPIONS -->
    <section id="news-article-champions" class="relative rounded-3xl overflow-hidden border border-pink-500/30 bg-gradient-to-br from-[#1f1020] via-[#131318] to-[#0b0b0f] shadow-2xl scroll-mt-24">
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
              <button type="button" onclick="shareNewsArticleLink('${displayWeek.id}', 'champions')" class="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-xs font-extrabold flex items-center gap-1.5 transition" title="Bagikan / salin link artikel Tim Champions">
                <i class="fa-solid fa-share-nodes"></i>
                <span>Share Link</span>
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
          articleKey: 'motm',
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
          articleKey: 'keeper',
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
          articleKey: 'topscore',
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
          articleKey: 'topassist',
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

    <!-- SOROTAN TIM PERINGKAT PALING BAWAH (JURU KUNCI PEKAN INI) -->
    <article id="news-article-jurukunci" class="bg-kpr-card rounded-2xl border border-rose-500/35 overflow-hidden shadow-xl scroll-mt-24">
      <div class="px-4 sm:px-5 py-3 border-b border-rose-500/25 bg-gradient-to-r from-rose-500/15 via-rose-950/20 to-transparent flex flex-wrap items-center justify-between gap-2">
        <span class="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-rose-300">
          <i class="fa-solid fa-arrow-trend-down"></i>
          <span>Peringkat Paling Bawah (Juru Kunci) — ${escapeHtml(displayWeek.name)}</span>
        </span>
        <div class="flex flex-wrap items-center gap-2">
          ${digest.bottomTeam ? `<span class="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-black">#${digest.bottomRank} Klasemen • ${digest.bottomTeam.pts} Poin</span>` : ''}
          <button type="button" onclick="copyJuruKunciArticleWA('${displayWeek.id}')" class="px-3 py-1 rounded-xl bg-green-600/20 hover:bg-green-600/30 border border-green-500/40 text-green-300 text-[11px] font-extrabold inline-flex items-center gap-1.5 transition" title="Salin artikel lengkap ala pundit bola untuk Grup WA">
            <i class="fa-brands fa-whatsapp text-xs"></i>
            <span>Salin Artikel WA</span>
          </button>
          <button type="button" onclick="shareNewsArticleLink('${displayWeek.id}', 'jurukunci')" class="px-3 py-1 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-zinc-200 hover:text-rose-200 text-[11px] font-bold inline-flex items-center gap-1.5 transition" title="Bagikan / salin link artikel Juru Kunci">
            <i class="fa-solid fa-share-nodes text-[10px]"></i>
            <span>Share Link</span>
          </button>
        </div>
      </div>

      <div class="p-4 sm:p-5 space-y-4">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          ${digest.bottomTeam && bottomTeamObj ? `
            <div class="lg:col-span-4 space-y-3">
              <div class="rounded-2xl bg-kpr-elevated/90 border border-rose-500/25 p-4 space-y-3">
                <div class="flex items-center gap-3">
                  ${renderTeamCrestHTML(bottomTeamObj, 'w-14 h-14 rounded-2xl shadow-lg shrink-0', 'text-lg')}
                  <div class="min-w-0">
                    <div class="text-[10px] font-black uppercase tracking-wider text-rose-400">JURU KUNCI • #${digest.bottomRank}</div>
                    <h4 class="text-base sm:text-lg font-black text-white truncate">${escapeHtml(digest.bottomTeam.name)}</h4>
                    <div class="text-[11px] font-bold text-zinc-400">${digest.bottomTeam.w}M • ${digest.bottomTeam.d}S • ${digest.bottomTeam.l}K</div>
                  </div>
                </div>
                <div class="grid grid-cols-3 gap-2 text-center">
                  <div class="rounded-xl bg-zinc-950/80 border border-white/[0.06] py-1.5">
                    <div class="text-[9.5px] text-zinc-500 font-bold">Poin</div>
                    <div class="text-sm font-black text-rose-300">${digest.bottomTeam.pts}</div>
                  </div>
                  <div class="rounded-xl bg-zinc-950/80 border border-white/[0.06] py-1.5">
                    <div class="text-[9.5px] text-zinc-500 font-bold">Gol / Kebobolan</div>
                    <div class="text-sm font-black text-white">${digest.bottomTeam.gf} / ${digest.bottomTeam.ga}</div>
                  </div>
                  <div class="rounded-xl bg-zinc-950/80 border border-white/[0.06] py-1.5">
                    <div class="text-[9.5px] text-zinc-500 font-bold">Selisih Gol</div>
                    <div class="text-sm font-black text-rose-400">${digest.bottomTeam.gf - digest.bottomTeam.ga >= 0 ? '+' : ''}${digest.bottomTeam.gf - digest.bottomTeam.ga}</div>
                  </div>
                </div>
              </div>

              ${bottomArticle.quote ? `
                <div class="rounded-2xl bg-rose-500/[0.07] border border-rose-500/20 p-3.5 space-y-1.5">
                  <div class="text-[10px] font-black uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                    <i class="fa-solid fa-microphone-lines"></i>
                    <span>Kutipan Meja Pundit</span>
                  </div>
                  <p class="text-xs italic text-rose-100/90 leading-relaxed">${escapeHtml(bottomArticle.quote)}</p>
                </div>
              ` : ''}
            </div>
          ` : ''}

          <div class="${digest.bottomTeam ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-3.5">
            <div class="space-y-2.5">
              <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/30 text-[10px] font-black uppercase tracking-wider text-rose-300">
                <i class="fa-solid fa-microphone-lines"></i>
                <span>Kolom Pundit Bola KPR • Bedah Taktik Kocak</span>
              </div>
              <h4 class="text-base sm:text-xl font-black text-white leading-snug">${escapeHtml(bottomArticle.headline)}</h4>
              <div class="space-y-2.5 text-xs sm:text-[13.5px] text-zinc-300 leading-relaxed">
                ${(bottomArticle.paragraphs || [bottomArticle.body]).map((para) => `<p>${escapeHtml(para)}</p>`).join('')}
              </div>
            </div>

            ${digest.bottomTeamPlayers.length > 0 ? `
              <div class="pt-3 border-t border-white/[0.07] space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="text-[10.5px] font-extrabold uppercase tracking-wider text-rose-300/90 flex items-center gap-1.5">
                    <i class="fa-solid fa-users"></i>
                    <span>Daftar Pemain ${escapeHtml(digest.bottomTeam.name)} Pekan Ini</span>
                  </div>
                  <span class="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[10px] font-extrabold text-rose-200">${digest.bottomTeamPlayers.length} Pemain</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  ${digest.bottomTeamPlayers.map((p, idx) => `
                    <button type="button" onclick="openPlayerProfileModal('${p.id}')" class="w-full px-3 py-2 rounded-xl bg-kpr-elevated/90 hover:bg-zinc-800 border border-rose-500/20 hover:border-rose-400/50 transition flex items-center justify-between gap-2.5 text-left group">
                      <div class="flex items-center gap-2.5 min-w-0 flex-1">
                        <span class="text-[10px] font-black text-zinc-500 w-4 shrink-0 text-center tabular-nums">${idx + 1}</span>
                        <img src="${p.photo || buildAvatarDataUri(p.name, bottomTeamObj ? bottomTeamObj.color : '#f43f5e')}" alt="${escapeHtml(p.name)}" class="w-8 h-8 rounded-full object-cover shrink-0 border border-white/15" />
                        <div class="min-w-0 flex-1">
                          <div class="text-xs font-bold text-white truncate group-hover:text-pink-400 transition">${escapeHtml(p.name)}</div>
                          <div class="text-[10px] text-zinc-400 flex items-center gap-1.5 truncate">
                            <span class="font-extrabold text-zinc-300">${escapeHtml(p.pos)}</span>
                            ${p.goals > 0 ? `<span class="text-emerald-400 font-bold">• ${p.goals}G</span>` : ''}
                            ${p.assists > 0 ? `<span class="text-sky-400 font-bold">• ${p.assists}A</span>` : ''}
                          </div>
                        </div>
                      </div>
                      ${p.avgRating > 0 ? `<span class="shrink-0 min-w-[34px] text-center px-1.5 py-0.5 rounded-lg text-[10px] font-black text-white shadow-sm tabular-nums" style="background-color:${getRatingBadgeHex(p.avgRating)};">${formatRatingComma(p.avgRating)}</span>` : ''}
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    </article>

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

  // Jika dibuka lewat link share artikel tertentu, scroll otomatis & highlight kartunya
  if (store.highlightNewsArticle) {
    const targetKey = store.highlightNewsArticle;
    store.highlightNewsArticle = '';
    setTimeout(() => {
      const targetEl = document.getElementById(`news-article-${targetKey}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.classList.add('news-article-highlight');
        setTimeout(() => targetEl.classList.remove('news-article-highlight'), 3500);
      }
    }, 120);
  }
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
  const bot = buildBottomTeamArticle(d);
  const botNames = d.bottomTeamPlayers.map((p) => p.name).join(', ');
  const editionUrl = buildNewsArticleUrl(week.id, '');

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
    `😅 *PERINGKAT PALING BAWAH (#${d.bottomRank}):* ${d.bottomTeam ? `${d.bottomTeam.name} (${d.bottomTeam.pts} Poin | ${d.bottomTeam.w}M-${d.bottomTeam.d}S-${d.bottomTeam.l}K)` : '-'}`,
    `${bot.body}`,
    ...(botNames ? [`👥 *Skuad:* ${botNames}`] : []),
    ``,
    `🔗 Baca lengkap di web: ${editionUrl}`
  ];

  const text = lines.join('\n');
  const copied = await copyTextSafe(text);
  if (copied) {
    showToast('Berita pekanan berhasil disalin! Tinggal paste ke Grup WA!');
  } else {
    showToast('Gagal menyalin otomatis. Coba ulangi.', 'error');
  }
}
