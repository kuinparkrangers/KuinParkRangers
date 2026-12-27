// =========================================================
// CENTRAL APP STORE, SEED DATA & NORMALISASI STATE
// =========================================================

import {
  DEFAULT_ROLE_PINS,
  DEFAULT_RATING_WEIGHTS,
  DEFAULT_WEEKLY_FEE
} from './config.js';
import { buildAvatarDataUri } from './utils.js';

export const store = {
  appState: null,
  envMode: 'staging', // 'staging' (aman di localhost) atau 'production' (Google Sheets live)
  runtimeBackendUrl: '',
  isBackendConnected: false,
  serverAuthSupported: false,
  authToken: '',
  currentRole: 'viewer',
  currentTab: 'news',
  newsWeekId: '',
  userSelectedWeekId: '',
  highlightNewsArticle: '',
  infografisMode: 'match',
  infografisTemplate: 'pitch', // 'pitch' | 'totw' | 'motm' | 'matchday' | 'standings'
  infografisRatio: 'standard', // 'standard' | 'ig_post' | 'square' | 'story'
  squadPngRatio: 'auto', // 'auto' | 'ig_post' | 'ig_square' | 'ig_story'
  pesTeamBadgeModes: {}, // { [teamId]: 'pos' | 'rating' } (toggle lewat tombol L1 / R1)
  matchStatusFilter: 'ALL',
  matchStatsTeamFilter: 'ALL_WEEK', // 'ALL_WEEK' | 'MATCH_TEAMS' | <teamId>
  matchStatsSortBy: 'points', // 'points' | 'avgRating' | 'goals' | 'assists' | 'cleanSheets' | 'motm'
  tempPlayerPhoto: '',
  tempPlayerJerseyPhotos: {},
  tempTeamLogo: '',
  tempSponsorLogo: '',
  tempPartnerLogo: '',
  quickReplaceTeamId: '',
  quickReplaceSponsorId: '',
  quickReplacePartnerId: '',
  currentRenderedTeamCards: [],
  currentScoreBannerData: null,
  activeProfilePlayerId: null,
  autoBalancePreview: null
};

let renderAllCallback = null;
export function registerRenderAll(fn) {
  renderAllCallback = fn;
}
export function triggerRenderAll() {
  if (typeof renderAllCallback === 'function') {
    renderAllCallback();
  }
}

export function buildSampleWeekMatches(weekId, homeTeamId, awayTeamId, homeRoster, awayRoster) {
  const scorePairs = [
    [2, 1], [1, 1], [3, 0], [0, 2], [2, 2], [1, 0],
    [3, 1], [0, 0], [2, 1], [1, 2], [0, 0], [0, 0]
  ];
  const matches = [];
  for (let i = 0; i < 12; i++) {
    const isSwapped = i % 2 === 1;
    const hId = isSwapped ? awayTeamId : homeTeamId;
    const aId = isSwapped ? homeTeamId : awayTeamId;
    const hRos = isSwapped ? awayRoster : homeRoster;
    const aRos = isSwapped ? homeRoster : awayRoster;
    const [gH, gA] = scorePairs[i % scorePairs.length];

    const hLineup = hRos.map((item, idx) => ({
      playerId: item.playerId,
      pos: item.pos,
      goals: i < 10 && idx === hRos.length - 1 ? gH : 0,
      assists: i < 10 && idx === hRos.length - 2 && gH > 0 ? Math.min(gH, 1) : 0,
      saves: i < 10 && item.pos === 'GK' ? ((i + 1) % 3) + 1 : 0,
      ownGoals: 0,
      yellowCards: i === 2 && idx === 1 ? 1 : 0,
      redCards: 0
    }));

    const aLineup = aRos.map((item, idx) => ({
      playerId: item.playerId,
      pos: item.pos,
      goals: i < 10 && idx === aRos.length - 1 ? gA : 0,
      assists: i < 10 && idx === aRos.length - 2 && gA > 0 ? Math.min(gA, 1) : 0,
      saves: i < 10 && item.pos === 'GK' ? ((i + 2) % 3) : 0,
      ownGoals: 0,
      yellowCards: 0,
      redCards: 0
    }));

    matches.push({
      id: `${weekId}_m${i + 1}`,
      title: `Match #${i + 1}`,
      homeTeamId: String(hId),
      awayTeamId: String(aId),
      played: i < 10,
      homeCleanSheetOverride: null,
      awayCleanSheetOverride: null,
      lineups: {
        home: hLineup,
        away: aLineup
      }
    });
  }
  return matches;
}

export function createSeedData() {
  const players = [
    { id: 'p1', name: 'Rizky Pratama', number: '10', preferredPos: 'FWD', photo: buildAvatarDataUri('Rizky Pratama', '#ec4899') },
    { id: 'p2', name: 'Bagas Kurniawan', number: '9', preferredPos: 'FWD', photo: buildAvatarDataUri('Bagas Kurniawan', '#3b82f6') },
    { id: 'p3', name: 'Dimas Saputra', number: '7', preferredPos: 'MID', photo: buildAvatarDataUri('Dimas Saputra', '#10b981') },
    { id: 'p4', name: 'Fajar Nugroho', number: '8', preferredPos: 'MID', photo: buildAvatarDataUri('Fajar Nugroho', '#f59e0b') },
    { id: 'p5', name: 'Arif Hidayat', number: '4', preferredPos: 'DEF', photo: buildAvatarDataUri('Arif Hidayat', '#8b5cf6') },
    { id: 'p6', name: 'Ilham Ramadhan', number: '5', preferredPos: 'DEF', photo: buildAvatarDataUri('Ilham Ramadhan', '#06b6d4') },
    { id: 'p7', name: 'Hendra Wijaya', number: '1', preferredPos: 'GK', photo: buildAvatarDataUri('Hendra Wijaya', '#f43f5e') },
    { id: 'p8', name: 'Bima Sakti', number: '11', preferredPos: 'FWD', photo: buildAvatarDataUri('Bima Sakti', '#eab308') },
    { id: 'p9', name: 'Reza Pahlevi', number: '6', preferredPos: 'MID', photo: buildAvatarDataUri('Reza Pahlevi', '#14b8a6') },
    { id: 'p10', name: 'Yoga Permana', number: '3', preferredPos: 'DEF', photo: buildAvatarDataUri('Yoga Permana', '#6366f1') },
    { id: 'p11', name: 'Andi Setiawan', number: '2', preferredPos: 'DEF', photo: buildAvatarDataUri('Andi Setiawan', '#a855f7') },
    { id: 'p12', name: 'Nanda Putra', number: '12', preferredPos: 'GK', photo: buildAvatarDataUri('Nanda Putra', '#ec4899') },
    { id: 'p13', name: 'Bayu Anggara', number: '14', preferredPos: 'FWD', photo: buildAvatarDataUri('Bayu Anggara', '#22c55e') },
    { id: 'p14', name: 'Sandi Maulana', number: '17', preferredPos: 'MID', photo: buildAvatarDataUri('Sandi Maulana', '#f97316') }
  ];

  const w1PinkRoster = [
    { playerId: 'p7', pos: 'GK' },
    { playerId: 'p5', pos: 'DEF' },
    { playerId: 'p6', pos: 'DEF' },
    { playerId: 'p3', pos: 'MID' },
    { playerId: 'p4', pos: 'MID' },
    { playerId: 'p1', pos: 'FWD' },
    { playerId: 'p13', pos: 'FWD' }
  ];

  const w1BlackRoster = [
    { playerId: 'p12', pos: 'GK' },
    { playerId: 'p10', pos: 'DEF' },
    { playerId: 'p11', pos: 'DEF' },
    { playerId: 'p9', pos: 'MID' },
    { playerId: 'p14', pos: 'MID' },
    { playerId: 'p2', pos: 'FWD' },
    { playerId: 'p8', pos: 'FWD' }
  ];

  const w2PinkRoster = [
    { playerId: 'p7', pos: 'GK' },
    { playerId: 'p5', pos: 'DEF' },
    { playerId: 'p6', pos: 'DEF' },
    { playerId: 'p3', pos: 'MID' },
    { playerId: 'p4', pos: 'MID' },
    { playerId: 'p2', pos: 'FWD' },
    { playerId: 'p13', pos: 'FWD' }
  ];

  const w2BlackRoster = [
    { playerId: 'p12', pos: 'GK' },
    { playerId: 'p10', pos: 'DEF' },
    { playerId: 'p11', pos: 'DEF' },
    { playerId: 'p9', pos: 'MID' },
    { playerId: 'p14', pos: 'MID' },
    { playerId: 'p1', pos: 'FWD' },
    { playerId: 'p8', pos: 'FWD' }
  ];

  const buildPosMap = (ros) => {
    const m = {};
    ros.forEach((r) => { m[r.playerId] = r.pos; });
    return m;
  };

  const defaultAttendance = {};
  const defaultPaymentsW1 = {};
  const defaultPaymentsW2 = {};
  players.forEach((p, idx) => {
    defaultAttendance[p.id] = 'HADIR';
    const isGk = p.preferredPos === 'GK';
    defaultPaymentsW1[p.id] = isGk
      ? { status: 'GRATIS', amount: 0 }
      : { status: 'LUNAS', amount: DEFAULT_WEEKLY_FEE };
    defaultPaymentsW2[p.id] = isGk
      ? { status: 'GRATIS', amount: 0 }
      : { status: idx < 11 ? 'LUNAS' : 'BELUM', amount: DEFAULT_WEEKLY_FEE };
  });

  const weeks = [
    {
      id: 'w1',
      name: 'Pekan 1 — KPR Fun League',
      date: '2026-12-06',
      venue: 'Kuin Mini Soccer Arena',
      attendance: { ...defaultAttendance },
      finance: {
        feePerPlayer: DEFAULT_WEEKLY_FEE,
        fieldCost: 400000,
        otherIncome: 0,
        otherIncomes: [],
        otherExpense: 30000,
        otherExpenses: [
          { id: 'oe_w1_1', label: 'Air Mineral 2 Dus', amount: 20000 },
          { id: 'oe_w1_2', label: 'Es Batu', amount: 10000 }
        ],
        note: 'Sewa lapangan 2 jam',
        payments: defaultPaymentsW1
      },
      teams: [
        {
          id: 'w1_t_pink',
          name: 'KPR PINK',
          color: '#ec4899',
          logo: '',
          playerIds: w1PinkRoster.map((r) => r.playerId),
          playerPositions: buildPosMap(w1PinkRoster)
        },
        {
          id: 'w1_t_black',
          name: 'KPR BLACK',
          color: '#3f3f46',
          logo: '',
          playerIds: w1BlackRoster.map((r) => r.playerId),
          playerPositions: buildPosMap(w1BlackRoster)
        }
      ],
      matches: buildSampleWeekMatches('w1', 'w1_t_pink', 'w1_t_black', w1PinkRoster, w1BlackRoster)
    },
    {
      id: 'w2',
      name: 'Pekan 2 — KPR Fun League',
      date: '2026-12-13',
      venue: 'Kuin Mini Soccer Arena',
      attendance: { ...defaultAttendance },
      finance: {
        feePerPlayer: DEFAULT_WEEKLY_FEE,
        fieldCost: 400000,
        otherIncome: 50000,
        otherIncomes: [
          { id: 'oi_w2_1', label: 'Donasi Tambahan Kas Member', amount: 50000 }
        ],
        otherExpense: 25000,
        otherExpenses: [
          { id: 'oe_w2_1', label: 'Air Mineral', amount: 15000 },
          { id: 'oe_w2_2', label: 'Es Batu & Parkir', amount: 10000 }
        ],
        note: 'Sewa lapangan 2 jam',
        payments: defaultPaymentsW2
      },
      teams: [
        {
          id: 'w2_t_pink',
          name: 'KPR PINK',
          color: '#ec4899',
          logo: '',
          playerIds: w2PinkRoster.map((r) => r.playerId),
          playerPositions: buildPosMap(w2PinkRoster)
        },
        {
          id: 'w2_t_black',
          name: 'KPR BLACK',
          color: '#3f3f46',
          logo: '',
          playerIds: w2BlackRoster.map((r) => r.playerId),
          playerPositions: buildPosMap(w2BlackRoster)
        }
      ],
      matches: buildSampleWeekMatches('w2', 'w2_t_pink', 'w2_t_black', w2PinkRoster, w2BlackRoster)
    }
  ];

  return {
    clubLogo: '',
    rolePins: { ...DEFAULT_ROLE_PINS },
    accessHashes: { super_admin: '', admin: '' },
    ratingWeights: { ...DEFAULT_RATING_WEIGHTS },
    activeWeekId: 'w2',
    activeMatchId: 'w2_m1',
    players,
    weeks,
    clubTransactions: [],
    sponsors: [
      {
        id: 'sp1',
        name: 'PT. BANJAR BAKULA PROPERTI',
        category: 'Official Main Sponsor',
        logo: ''
      },
      {
        id: 'sp2',
        name: 'CV. BAKULA NUSANTARA ENGINEERING',
        category: 'Official Engineering Partner',
        logo: ''
      }
    ]
  };
}

function normalizeLineupEntry(entry, defaultPos = 'MID') {
  return {
    playerId: String(entry.playerId),
    pos: entry.pos || defaultPos,
    goals: Number(entry.goals) || 0,
    assists: Number(entry.assists) || 0,
    saves: Number(entry.saves) || 0,
    ownGoals: Number(entry.ownGoals) || 0,
    yellowCards: Number(entry.yellowCards) || 0,
    redCards: Number(entry.redCards) || 0
  };
}

export function mergeRatingWeights(rawWeights, fallbackWeights = DEFAULT_RATING_WEIGHTS) {
  const fb = fallbackWeights || DEFAULT_RATING_WEIGHTS;
  const rw = (rawWeights && typeof rawWeights === 'object') ? rawWeights : {};
  const legacyBase = rw.base !== undefined ? Number(rw.base) : (fb.base !== undefined ? Number(fb.base) : 6.0);
  return {
    ...DEFAULT_RATING_WEIGHTS,
    ...fb,
    ...rw,
    baseGK: rw.baseGK !== undefined ? Number(rw.baseGK) : (fb.baseGK !== undefined ? Number(fb.baseGK) : legacyBase),
    baseDEF: rw.baseDEF !== undefined ? Number(rw.baseDEF) : (fb.baseDEF !== undefined ? Number(fb.baseDEF) : legacyBase),
    baseMID: rw.baseMID !== undefined ? Number(rw.baseMID) : (fb.baseMID !== undefined ? Number(fb.baseMID) : legacyBase),
    baseFWD: rw.baseFWD !== undefined ? Number(rw.baseFWD) : (fb.baseFWD !== undefined ? Number(fb.baseFWD) : legacyBase),
    winBonus: rw.winBonus !== undefined ? Number(rw.winBonus) : (fb.winBonus !== undefined ? Number(fb.winBonus) : DEFAULT_RATING_WEIGHTS.winBonus),
    saveGK: rw.saveGK !== undefined ? Number(rw.saveGK) : (fb.saveGK !== undefined ? Number(fb.saveGK) : DEFAULT_RATING_WEIGHTS.saveGK),
    ownGoal: rw.ownGoal !== undefined ? Number(rw.ownGoal) : (fb.ownGoal !== undefined ? Number(fb.ownGoal) : DEFAULT_RATING_WEIGHTS.ownGoal),
    yellowCard: rw.yellowCard !== undefined ? Number(rw.yellowCard) : (fb.yellowCard !== undefined ? Number(fb.yellowCard) : DEFAULT_RATING_WEIGHTS.yellowCard),
    redCard: rw.redCard !== undefined ? Number(rw.redCard) : (fb.redCard !== undefined ? Number(fb.redCard) : DEFAULT_RATING_WEIGHTS.redCard)
  };
}

export function getWeekRatingWeights(week) {
  const globalFallback = (store.appState && store.appState.ratingWeights) || DEFAULT_RATING_WEIGHTS;
  if (week && week.ratingWeights && typeof week.ratingWeights === 'object') {
    return mergeRatingWeights(week.ratingWeights, globalFallback);
  }
  return mergeRatingWeights(globalFallback, DEFAULT_RATING_WEIGHTS);
}

export function normalizeState(rawState) {
  const seed = createSeedData();
  const rawWeights = (rawState && rawState.ratingWeights) || {};
  const mergedWeights = mergeRatingWeights(rawWeights, DEFAULT_RATING_WEIGHTS);

  const rawComments = (rawState && rawState.articleComments && typeof rawState.articleComments === 'object')
    ? rawState.articleComments
    : {};
  const normalizedComments = {};
  Object.entries(rawComments).forEach(([k, list]) => {
    if (!Array.isArray(list)) return;
    normalizedComments[String(k)] = list
      .filter((c) => c && String(c.text || '').trim())
      .map((c, idx) => ({
        id: String(c.id || `cmt_${idx + 1}`),
        author: String(c.author || 'Pengunjung KPR').trim().slice(0, 40),
        text: String(c.text || '').trim().slice(0, 500),
        role: String(c.role || 'viewer'),
        createdAt: c.createdAt || new Date().toISOString()
      }));
  });

  const st = {
    ...seed,
    ...(rawState || {}),
    rolePins: { ...DEFAULT_ROLE_PINS, ...((rawState && rawState.rolePins) || {}) },
    accessHashes:
      rawState && rawState.accessHashes && typeof rawState.accessHashes === 'object'
        ? {
            super_admin: String(rawState.accessHashes.super_admin || ''),
            admin: String(rawState.accessHashes.admin || '')
          }
        : { super_admin: '', admin: '' },
    ratingWeights: mergedWeights,
    articleComments: normalizedComments,
    partners: Array.isArray(rawState && rawState.partners)
      ? rawState.partners
          .filter((pt) => pt && (pt.logo || pt.name))
          .map((pt, idx) => ({
            id: String(pt.id || `pt_${idx + 1}`),
            name: String(pt.name || '').trim(),
            logo: pt.logo || ''
          }))
      : [],
    clubTransactions: Array.isArray(rawState && rawState.clubTransactions) ? rawState.clubTransactions : []
  };
  delete st.waGroupUrl;

  if (Array.isArray(st.players)) {
    st.players.forEach((p) => {
      p.id = String(p.id);
      if (!p.preferredPos) p.preferredPos = 'MID';
      const cleanJerseys = {};
      if (p.jerseyPhotos && typeof p.jerseyPhotos === 'object') {
        Object.entries(p.jerseyPhotos).forEach(([k, v]) => {
          const cleanKey = String(k || '').trim().toLowerCase();
          if (cleanKey && typeof v === 'string' && v.trim()) {
            cleanJerseys[cleanKey] = v.trim();
          }
        });
      }
      p.jerseyPhotos = cleanJerseys;
    });
  } else {
    st.players = seed.players;
  }

  if (!Array.isArray(st.weeks) || st.weeks.length === 0) {
    st.weeks = seed.weeks;
  }

  // Master Daftar Tim (dibuat 1x -> otomatis muncul di setiap pekan berikutnya lengkap dengan logo & warna)
  const hasExplicitMasterTeams = Array.isArray(rawState && rawState.masterTeams) && rawState.masterTeams.length > 0;
  if (hasExplicitMasterTeams) {
    const seenKeys = new Set();
    st.masterTeams = [];
    rawState.masterTeams.forEach((mt, idx) => {
      if (!mt || !String(mt.name || '').trim()) return;
      const name = String(mt.name).trim();
      const key = name.toLowerCase();
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      st.masterTeams.push({
        id: String(mt.id || `mt_${idx + 1}`),
        name,
        color: mt.color || '#ec4899',
        logo: mt.logo || ''
      });
    });
  } else {
    const masterMap = new Map();
    st.weeks.forEach((w) => {
      (w.teams || []).forEach((t) => {
        const name = String((t && t.name) || '').trim();
        if (!name) return;
        const key = name.toLowerCase();
        const prev = masterMap.get(key);
        masterMap.set(key, {
          id: (prev && prev.id) || `mt_${masterMap.size + 1}`,
          name,
          color: t.color || (prev && prev.color) || '#ec4899',
          logo: t.logo || (prev && prev.logo) || ''
        });
      });
    });
    st.masterTeams = Array.from(masterMap.values());
  }

  st.masterJerseys = {};
  if (rawState && rawState.masterJerseys && typeof rawState.masterJerseys === 'object') {
    Object.entries(rawState.masterJerseys).forEach(([k, v]) => {
      if (v && typeof v === 'string') {
        st.masterJerseys[String(k).toLowerCase()] = v;
      }
    });
  }

  st.weeks.forEach((w) => {
    w.id = String(w.id);
    w.schedulePoster = w.schedulePoster || '';
    w.championsPoster = w.championsPoster || '';
    w.ratingWeights = mergeRatingWeights(w.ratingWeights, mergedWeights);
    if (!w.attendance || typeof w.attendance !== 'object') {
      w.attendance = {};
      (w.teams || []).forEach((t) => {
        (t.playerIds || []).forEach((pid) => {
          w.attendance[String(pid)] = 'HADIR';
        });
      });
    }
    if (!w.finance || typeof w.finance !== 'object') {
      w.finance = {
        feePerPlayer: DEFAULT_WEEKLY_FEE,
        fieldCost: 0,
        otherIncome: 0,
        otherIncomes: [],
        otherExpense: 0,
        otherExpenses: [],
        note: '',
        payments: {}
      };
    } else {
      w.finance.feePerPlayer = Number(w.finance.feePerPlayer) >= 0 ? Number(w.finance.feePerPlayer) : DEFAULT_WEEKLY_FEE;
      w.finance.fieldCost = Number(w.finance.fieldCost) || 0;
      if (!Array.isArray(w.finance.otherIncomes)) {
        const legacyInc = Number(w.finance.otherIncome) || 0;
        w.finance.otherIncomes = legacyInc > 0
          ? [{ id: `oi_legacy_${w.id}`, label: 'Dana Masuk Lainnya', amount: legacyInc }]
          : [];
      } else {
        w.finance.otherIncomes = w.finance.otherIncomes
          .filter((item) => item && (item.label || Number(item.amount) > 0))
          .map((item, idx) => ({
            id: String(item.id || `oi_${w.id}_${idx}`),
            label: String(item.label || 'Dana Masuk').trim(),
            amount: Math.max(0, Number(item.amount) || 0)
          }));
      }
      w.finance.otherIncome = w.finance.otherIncomes.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      if (!Array.isArray(w.finance.otherExpenses)) {
        const legacyAmt = Number(w.finance.otherExpense) || 0;
        w.finance.otherExpenses = legacyAmt > 0
          ? [{ id: `oe_legacy_${w.id}`, label: w.finance.note || 'Biaya Lainnya', amount: legacyAmt }]
          : [];
      } else {
        w.finance.otherExpenses = w.finance.otherExpenses
          .filter((item) => item && (item.label || Number(item.amount) > 0))
          .map((item, idx) => ({
            id: String(item.id || `oe_${w.id}_${idx}`),
            label: String(item.label || 'Biaya Lainnya').trim(),
            amount: Math.max(0, Number(item.amount) || 0)
          }));
      }
      w.finance.otherExpense = w.finance.otherExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      w.finance.note = w.finance.note || '';
      if (!w.finance.payments || typeof w.finance.payments !== 'object') {
        w.finance.payments = {};
      }
    }

    (w.teams || []).forEach((t) => {
      t.id = String(t.id);
      t.playerIds = Array.isArray(t.playerIds) ? [...new Set(t.playerIds.map((pid) => String(pid)))] : [];
      if (!t.playerPositions) t.playerPositions = {};
    });

    (w.matches || []).forEach((m) => {
      m.id = String(m.id);
      m.homeTeamId = String(m.homeTeamId);
      m.awayTeamId = String(m.awayTeamId);
      if (!m.lineups) m.lineups = { home: [], away: [] };
      if (!Array.isArray(m.lineups.home)) m.lineups.home = [];
      if (!Array.isArray(m.lineups.away)) m.lineups.away = [];
      if (!Array.isArray(m.excludedHomeIds)) m.excludedHomeIds = [];
      if (!Array.isArray(m.excludedAwayIds)) m.excludedAwayIds = [];

      m.lineups.home = m.lineups.home.map((entry) => normalizeLineupEntry(entry));
      m.lineups.away = m.lineups.away.map((entry) => normalizeLineupEntry(entry));

      const homeTeam = (w.teams || []).find((t) => t.id === m.homeTeamId);
      if (homeTeam) {
        homeTeam.playerIds.forEach((pid) => {
          const sPid = String(pid);
          if (!m.excludedHomeIds.includes(sPid) && !m.lineups.home.some((x) => String(x.playerId) === sPid)) {
            m.lineups.home.push(normalizeLineupEntry({
              playerId: sPid,
              pos: (homeTeam.playerPositions && homeTeam.playerPositions[sPid]) || 'MID'
            }));
          }
        });
      }

      const awayTeam = (w.teams || []).find((t) => t.id === m.awayTeamId);
      if (awayTeam) {
        awayTeam.playerIds.forEach((pid) => {
          const sPid = String(pid);
          if (!m.excludedAwayIds.includes(sPid) && !m.lineups.away.some((x) => String(x.playerId) === sPid)) {
            m.lineups.away.push(normalizeLineupEntry({
              playerId: sPid,
              pos: (awayTeam.playerPositions && awayTeam.playerPositions[sPid]) || 'MID'
            }));
          }
        });
      }
    });
  });

  if (!st.weeks.some((w) => w.id === st.activeWeekId)) {
    st.activeWeekId = st.weeks[0].id;
  }
  const activeWeek = st.weeks.find((w) => w.id === st.activeWeekId);
  if (activeWeek && activeWeek.matches.length > 0 && !activeWeek.matches.some((m) => m.id === st.activeMatchId)) {
    st.activeMatchId = activeWeek.matches[0].id;
  }
  return st;
}

export function getActiveWeek() {
  if (!store.appState || !store.appState.weeks) return null;
  return store.appState.weeks.find((w) => w.id === store.appState.activeWeekId) || store.appState.weeks[0];
}

export function getDefaultCompletedWeek(weeks) {
  const list = Array.isArray(weeks) ? weeks : [];
  if (list.length === 0) return null;

  // Prioritas 1: Pekan terbaru yang seluruh match-nya sudah selesai semua
  for (let i = list.length - 1; i >= 0; i--) {
    const matches = Array.isArray(list[i] && list[i].matches) ? list[i].matches : [];
    if (matches.length > 0 && matches.every((m) => Boolean(m && m.played))) {
      return list[i];
    }
  }

  // Prioritas 2: Fallback jika belum ada pekan yang 100% selesai -> pekan terbaru yang punya minimal 1 match selesai
  for (let i = list.length - 1; i >= 0; i--) {
    const matches = Array.isArray(list[i] && list[i].matches) ? list[i].matches : [];
    if (matches.some((m) => Boolean(m && m.played))) {
      return list[i];
    }
  }

  // Prioritas 3: Fallback jika belum ada match yang dimainkan sama sekali -> pekan paling baru
  return list[list.length - 1];
}

export function pickDefaultMatchIdForWeek(week) {
  const matches = (week && Array.isArray(week.matches)) ? week.matches : [];
  if (matches.length === 0) return '';
  const firstUnplayed = matches.find((m) => m && !m.played);
  return (firstUnplayed || matches[0]).id;
}

export function applyDefaultLandingWeek(stateObj) {
  if (!stateObj || !Array.isArray(stateObj.weeks) || stateObj.weeks.length === 0) return;

  // Pertahankan pilihan pekan jika user sudah mengganti pekan secara manual di sesi ini
  if (store.userSelectedWeekId) {
    const manual = stateObj.weeks.find((w) => String(w.id) === String(store.userSelectedWeekId));
    if (manual) {
      stateObj.activeWeekId = manual.id;
      if (!manual.matches || !manual.matches.some((m) => String(m.id) === String(stateObj.activeMatchId))) {
        stateObj.activeMatchId = pickDefaultMatchIdForWeek(manual);
      }
      return;
    }
  }

  // Pertahankan pekan dari deep-link ?week=... jika dibuka dari Share Link artikel
  if (store.newsWeekId) {
    const deep = stateObj.weeks.find((w) => String(w.id) === String(store.newsWeekId));
    if (deep) {
      stateObj.activeWeekId = deep.id;
      stateObj.activeMatchId = pickDefaultMatchIdForWeek(deep);
      return;
    }
  }

  // Default saat membuka link website: event / liga pekanan terakhir yang dibuat
  const target = stateObj.weeks[stateObj.weeks.length - 1];
  if (target) {
    stateObj.activeWeekId = target.id;
    stateObj.activeMatchId = pickDefaultMatchIdForWeek(target);
  }
}

export function getPlayerById(id) {
  const targetId = String(id);
  const found = (store.appState && store.appState.players || []).find((p) => String(p.id) === targetId);
  return found || { id: targetId, name: 'Pemain', number: '', preferredPos: 'MID', photo: '', jerseyPhotos: {} };
}

export const JERSEY_COLOR_PRESETS = [
  { key: 'hijau', label: 'Hijau', hex: '#22c55e' },
  { key: 'kuning', label: 'Kuning', hex: '#eab308' },
  { key: 'biru', label: 'Biru', hex: '#3b82f6' },
  { key: 'putih', label: 'Putih', hex: '#f4f4f5' },
  { key: 'hitam', label: 'Hitam', hex: '#27272a' },
  { key: 'merah', label: 'Merah', hex: '#ef4444' },
  { key: 'pink', label: 'Pink', hex: '#ec4899' },
  { key: 'ungu', label: 'Ungu', hex: '#8b5cf6' },
  { key: 'oranye', label: 'Oranye', hex: '#f97316' },
  { key: 'kiper', label: 'Kiper (GK)', hex: '#06b6d4', isGoalkeeper: true }
];

function classifyHexToJerseyKey(hex) {
  const raw = String(hex || '').trim().replace(/^#/, '');
  let r = 0; let g = 0; let b = 0;
  if (raw.length === 3) {
    r = parseInt(raw[0] + raw[0], 16);
    g = parseInt(raw[1] + raw[1], 16);
    b = parseInt(raw[2] + raw[2], 16);
  } else if (raw.length === 6) {
    r = parseInt(raw.slice(0, 2), 16);
    g = parseInt(raw.slice(2, 4), 16);
    b = parseInt(raw.slice(4, 6), 16);
  } else {
    return '';
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '';

  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (l >= 0.82) return 'putih';
  if (l <= 0.22 || (s <= 0.16 && l < 0.48)) return 'hitam';
  if (s <= 0.16 && l >= 0.48) return 'putih';

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  if (h >= 345 || h < 15) return 'merah';
  if (h < 42) return 'oranye';
  if (h < 72) return 'kuning';
  if (h < 168) return 'hijau';
  if (h < 252) return 'biru';
  if (h < 295) return 'ungu';
  return 'pink';
}

export function detectJerseyColorKey(teamOrColor, teamNameFallback = '') {
  let name = String(teamNameFallback || '').trim().toLowerCase();
  let color = '';

  if (teamOrColor && typeof teamOrColor === 'object') {
    name = String(teamOrColor.name || teamOrColor.teamName || name).trim().toLowerCase();
    color = String(teamOrColor.color || teamOrColor.teamColor || '').trim().toLowerCase();
  } else if (typeof teamOrColor === 'string') {
    const str = teamOrColor.trim().toLowerCase();
    if (JERSEY_COLOR_PRESETS.some((p) => p.key === str)) return str;
    if (str.startsWith('#')) color = str;
    else if (!name) name = str;
  }

  // 1. Cocokkan kata kunci warna pada nama tim (prioritas utama)
  if (name) {
    if (/\b(hijau|ijo|green|emerald|toska|tosca|teal|lime)\b/.test(name)) return 'hijau';
    if (/\b(kuning|yellow|emas|gold|amber)\b/.test(name)) return 'kuning';
    if (/\b(biru|blue|navy|sky|cyan|aqua)\b/.test(name)) return 'biru';
    if (/\b(putih|white|silver|abu|grey|gray)\b/.test(name)) return 'putih';
    if (/\b(hitam|black|dark|gelap)\b/.test(name)) return 'hitam';
    if (/\b(merah|red|maroon|crimson|rose)\b/.test(name)) return 'merah';
    if (/\b(pink|magenta|fuchsia)\b/.test(name)) return 'pink';
    if (/\b(ungu|purple|violet|indigo)\b/.test(name)) return 'ungu';
    if (/\b(oranye|orange|jingga)\b/.test(name)) return 'oranye';
  }

  // 2. Cocokkan dari warna HEX tim (analisis HSL)
  if (color && color.startsWith('#')) {
    return classifyHexToJerseyKey(color);
  }

  return '';
}

export function getPlayerTeamInWeek(week, playerId) {
  if (!week || !playerId) return null;
  const sPid = String(playerId);
  const teams = Array.isArray(week.teams) ? week.teams : [];
  const direct = teams.find((t) => Array.isArray(t.playerIds) && t.playerIds.some((id) => String(id) === sPid));
  if (direct) return direct;

  const matches = Array.isArray(week.matches) ? week.matches : [];
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    if (m.lineups && Array.isArray(m.lineups.home) && m.lineups.home.some((e) => String(e.playerId) === sPid)) {
      return getTeamById(week, m.homeTeamId);
    }
    if (m.lineups && Array.isArray(m.lineups.away) && m.lineups.away.some((e) => String(e.playerId) === sPid)) {
      return getTeamById(week, m.awayTeamId);
    }
  }
  return null;
}

export function getPlayerPosInWeek(week, playerId, teamHint = null) {
  if (!week || !playerId) return '';
  const sPid = String(playerId);
  if (teamHint && teamHint.playerPositions && teamHint.playerPositions[sPid]) {
    return String(teamHint.playerPositions[sPid]).toUpperCase();
  }
  const teams = Array.isArray(week.teams) ? week.teams : [];
  for (const t of teams) {
    if (t.playerPositions && t.playerPositions[sPid]) {
      return String(t.playerPositions[sPid]).toUpperCase();
    }
  }
  const matches = Array.isArray(week.matches) ? week.matches : [];
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    const hEntry = m.lineups && Array.isArray(m.lineups.home)
      ? m.lineups.home.find((e) => String(e.playerId) === sPid)
      : null;
    if (hEntry && hEntry.pos) return String(hEntry.pos).toUpperCase();
    const aEntry = m.lineups && Array.isArray(m.lineups.away)
      ? m.lineups.away.find((e) => String(e.playerId) === sPid)
      : null;
    if (aEntry && aEntry.pos) return String(aEntry.pos).toUpperCase();
  }
  return '';
}

export function getMasterJerseyForTeam(teamOrColor = null, posOverride = null) {
  const mj = (store.appState && store.appState.masterJerseys) || {};
  const pos = posOverride ? String(posOverride).trim().toUpperCase() : '';
  if (pos === 'GK') {
    return mj.kiper || '';
  }
  if (teamOrColor) {
    const colorKey = detectJerseyColorKey(teamOrColor);
    if (colorKey && mj[colorKey]) return mj[colorKey];
  }
  return '';
}

export function getPlayerPhotoForTeam(playerOrId, teamOrColor = null, week = null, posOverride = null) {
  const player = (playerOrId && typeof playerOrId === 'object') ? playerOrId : getPlayerById(playerOrId);
  if (!player) return '';

  const jp = player.jerseyPhotos && typeof player.jerseyPhotos === 'object' ? player.jerseyPhotos : null;
  if (jp && Object.keys(jp).length > 0) {
    const resolvedTeam = teamOrColor || (week ? getPlayerTeamInWeek(week, player.id) : null);

    // 1. Prioritas utama: jika posisinya Goalkeeper (GK) dan foto jersey kiper sudah di-upload
    let effectivePos = posOverride ? String(posOverride).trim().toUpperCase() : '';
    if (!effectivePos && week) {
      effectivePos = getPlayerPosInWeek(week, player.id, resolvedTeam && typeof resolvedTeam === 'object' ? resolvedTeam : null);
    }
    if (!effectivePos) {
      effectivePos = String(player.preferredPos || '').trim().toUpperCase();
    }
    if (effectivePos === 'GK' && jp.kiper) {
      return jp.kiper;
    }

    // 2. Foto jersey sesuai warna tim
    if (resolvedTeam) {
      const colorKey = detectJerseyColorKey(resolvedTeam);
      if (colorKey && jp[colorKey]) return jp[colorKey];
    }
  }
  return player.photo || '';
}

export function getLeagueJerseySlots(extraKeys = []) {
  const slotMap = new Map();
  const presetByKey = new Map(JERSEY_COLOR_PRESETS.map((p) => [p.key, p]));

  const registerTeam = (team) => {
    if (!team) return;
    const key = detectJerseyColorKey(team);
    if (!key) return;
    const preset = presetByKey.get(key) || { key, label: key.toUpperCase(), hex: team.color || '#ec4899' };
    if (!slotMap.has(key)) {
      slotMap.set(key, {
        key,
        label: preset.label,
        hex: team.color || preset.hex,
        teamNames: []
      });
    }
    const entry = slotMap.get(key);
    const tName = String(team.name || '').trim();
    if (tName && !entry.teamNames.includes(tName)) {
      entry.teamNames.push(tName);
    }
  };

  // Urutan prioritas: Master Teams -> Tim Pekan Aktif -> Semua Pekan
  const activeWeek = getActiveWeek();
  ((store.appState && store.appState.masterTeams) || []).forEach(registerTeam);
  if (activeWeek && Array.isArray(activeWeek.teams)) activeWeek.teams.forEach(registerTeam);
  ((store.appState && store.appState.weeks) || []).forEach((w) => {
    (w.teams || []).forEach(registerTeam);
  });

  // Slot tambahan yang pernah di-upload pemain atau ditambahkan manual
  (extraKeys || []).forEach((k) => {
    const cleanKey = String(k || '').trim().toLowerCase();
    if (!cleanKey || cleanKey === 'kiper' || slotMap.has(cleanKey)) return;
    const preset = presetByKey.get(cleanKey) || { key: cleanKey, label: cleanKey.charAt(0).toUpperCase() + cleanKey.slice(1), hex: '#ec4899' };
    slotMap.set(cleanKey, {
      key: cleanKey,
      label: preset.label,
      hex: preset.hex,
      teamNames: []
    });
  });

  // Slot khusus Jersey Kiper (GK) selalu tersedia otomatis
  slotMap.set('kiper', {
    key: 'kiper',
    label: 'Kiper (GK)',
    hex: '#06b6d4',
    isGoalkeeper: true,
    teamNames: ['Otomatis jika posisi GK']
  });

  return Array.from(slotMap.values());
}

export function getTeamById(week, teamId) {
  if (!week) return { id: teamId, name: 'Tim', color: '#ec4899', logo: '', playerIds: [], playerPositions: {} };
  return week.teams.find((t) => String(t.id) === String(teamId)) || {
    id: teamId, name: 'Tim', color: '#ec4899', logo: '', playerIds: [], playerPositions: {}
  };
}

export function getPlayerPreferredPos(playerId, week = null) {
  const sPid = String(playerId);
  if (week && Array.isArray(week.teams)) {
    for (const t of week.teams) {
      if (t.playerPositions && t.playerPositions[sPid]) {
        return t.playerPositions[sPid];
      }
    }
  }
  const master = getPlayerById(sPid);
  return master.preferredPos || 'MID';
}
