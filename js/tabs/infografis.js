// =========================================================
// TAB 2: INFOGRAFIS STATISTIK & TEMPLATE SOSIAL MEDIA
// =========================================================

import {
  store,
  getActiveWeek,
  getPlayerById,
  getTeamById,
  getPlayerPhotoForTeam
} from '../state.js';
import { saveState } from '../backend.js';
import {
  evaluateMatchRatingsAndMOTM,
  computeTeamOfTheWeek,
  computeStandings,
  computeWeekLeaders
} from '../rating.js';
import {
  getSoccerBallSVG,
  getOwnGoalBallSVG,
  getAdidasBootSVG,
  getKeeperGloveSVG,
  buildAvatarDataUri,
  renderTeamCrestHTML,
  getTeamInitials,
  formatRatingComma,
  getRatingBadgeHex,
  computeFormationString,
  escapeHtml
} from '../utils.js';

function extractMatchEvents(ratedHome, ratedAway) {
  const pick = (list, field) =>
    (list || [])
      .filter((e) => (Number(e[field]) || 0) > 0)
      .map((e) => ({
        name: getPlayerById(e.playerId).name,
        count: Number(e[field]) || 0
      }));

  return {
    homeGoals: pick(ratedHome, 'goals'),
    homeAssists: pick(ratedHome, 'assists'),
    homeOG: pick(ratedHome, 'ownGoals'),
    awayGoals: pick(ratedAway, 'goals'),
    awayAssists: pick(ratedAway, 'assists'),
    awayOG: pick(ratedAway, 'ownGoals')
  };
}

function formatEventListText(items) {
  return (items || []).map((x) => `${x.name}${x.count > 1 ? ` (${x.count})` : ''}`).join(', ');
}

function renderStatPartActionButtons(part, targetId = '', compact = true) {
  const sz = compact ? 'w-7 h-7 sm:w-8 sm:h-8' : 'w-8 h-8 sm:w-9 sm:h-9';
  const safePart = escapeHtml(part);
  const safeTarget = escapeHtml(targetId);
  return `
    <div class="inline-flex items-center gap-1.5 shrink-0" onclick="event.stopPropagation()">
      <button type="button" onclick="previewStatPartPNG('${safePart}', '${safeTarget}', this)" class="${sz} rounded-lg bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/35 text-sky-300 text-[11px] flex items-center justify-center transition disabled:opacity-60" title="Preview PNG bagian ini" aria-label="Preview PNG">
        <i class="fa-solid fa-eye"></i>
      </button>
      <button type="button" onclick="downloadStatPartPNG('${safePart}', '${safeTarget}', this)" class="${sz} rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 text-[11px] flex items-center justify-center transition disabled:opacity-60" title="Unduh PNG bagian ini" aria-label="Unduh PNG">
        <i class="fa-solid fa-download"></i>
      </button>
      <button type="button" onclick="shareStatPartToSocial('${safePart}', '${safeTarget}', this)" class="${sz} rounded-lg bg-pink-500/15 hover:bg-pink-500/30 border border-pink-400/35 text-pink-300 text-[11px] flex items-center justify-center transition disabled:opacity-60" title="Share ke Sosmed (IG, TikTok, FB, WA, dll.)" aria-label="Share ke Sosmed">
        <i class="fa-solid fa-share-nodes"></i>
      </button>
    </div>
  `;
}

const TEMPLATE_META = {
  pitch: { label: 'Formasi Per Tim', icon: 'fa-solid fa-shirt text-pink-400 text-xs' },
  totw: { label: 'Team of The Week', icon: 'fa-solid fa-star text-emerald-400 text-xs' },
  motm: { label: 'MOTM Spotlight', icon: 'fa-solid fa-crown text-amber-400 text-xs' },
  matchday: { label: 'Full-Time Card', icon: 'fa-solid fa-futbol text-sky-400 text-xs' },
  standings: { label: 'Klasemen & Leaders', icon: 'fa-solid fa-ranking-star text-violet-400 text-xs' }
};

export function toggleStatisticMenu() {
  const menu = document.getElementById('stat-hamburger-menu');
  const backdrop = document.getElementById('stat-hamburger-backdrop');
  const btn = document.getElementById('stat-menu-toggle-btn');
  const burgerIcon = document.getElementById('stat-menu-burger-icon');
  const chevron = document.getElementById('stat-menu-chevron');
  if (!menu) return;
  const isOpen = !menu.classList.contains('hidden');
  if (isOpen) {
    closeStatisticMenu();
  } else {
    menu.classList.remove('hidden');
    if (backdrop) backdrop.classList.remove('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (burgerIcon) burgerIcon.className = 'fa-solid fa-xmark';
    if (chevron) chevron.style.transform = 'rotate(180deg)';
  }
}

export function closeStatisticMenu() {
  const menu = document.getElementById('stat-hamburger-menu');
  const backdrop = document.getElementById('stat-hamburger-backdrop');
  const btn = document.getElementById('stat-menu-toggle-btn');
  const burgerIcon = document.getElementById('stat-menu-burger-icon');
  const chevron = document.getElementById('stat-menu-chevron');
  if (menu) menu.classList.add('hidden');
  if (backdrop) backdrop.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  if (burgerIcon) burgerIcon.className = 'fa-solid fa-bars';
  if (chevron) chevron.style.transform = '';
}

export function setInfografisMode(mode) {
  store.infografisMode = mode;
  renderInfografisTab();
}

export function setInfografisTemplate(template) {
  store.infografisTemplate = template;
  closeStatisticMenu();
  renderInfografisTab();
}

export function setInfografisRatio(ratio) {
  store.infografisRatio = ratio;
  renderInfografisTab();
}

export function handleInfografisMatchChange(matchId) {
  store.appState.activeMatchId = matchId;
  saveState();
  renderInfografisTab();
}

export function openWeekMatchStatistic(matchId) {
  store.appState.activeMatchId = matchId;
  store.infografisMode = 'match';
  saveState();
  renderInfografisTab();
}

export function renderInfografisTab() {
  const week = getActiveWeek();
  if (!week) return;

  document.getElementById('legend-ball-slot').innerHTML = getSoccerBallSVG(13);
  document.getElementById('legend-boot-slot').innerHTML = getAdidasBootSVG(14);
  document.getElementById('legend-glove-slot').innerHTML = getKeeperGloveSVG(13);

  // Update active template label/icon on Hamburger Menu & highlight active item
  const meta = TEMPLATE_META[store.infografisTemplate] || TEMPLATE_META.pitch;
  const activeLbl = document.getElementById('stat-active-template-label');
  const activeIco = document.getElementById('stat-active-template-icon');
  if (activeLbl) activeLbl.textContent = meta.label;
  if (activeIco) activeIco.className = meta.icon;

  document.querySelectorAll('.info-template-btn').forEach((btn) => {
    const t = btn.getAttribute('data-template');
    const check = btn.querySelector('.info-template-check');
    if (t === store.infografisTemplate) {
      btn.className = 'info-template-btn w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition bg-pink-500/15 border border-pink-400/40 shadow-sm';
      if (check) check.classList.remove('hidden');
    } else {
      btn.className = 'info-template-btn w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition bg-transparent hover:bg-white/[0.06] border border-transparent';
      if (check) check.classList.add('hidden');
    }
  });

  // Ratio selector
  const ratioSel = document.getElementById('info-ratio-select');
  if (ratioSel) ratioSel.value = store.infografisRatio;
  document.dispatchEvent(new CustomEvent('kpr:sync-selects'));

  const btnMatch = document.getElementById('info-mode-match-btn');
  const btnWeek = document.getElementById('info-mode-week-btn');
  const modeWrap = document.getElementById('info-mode-toggle-wrap');
  const matchSel = document.getElementById('info-match-select');
  const teamFilter = document.getElementById('info-team-filter');
  const bannerEl = document.getElementById('infografis-score-banner');
  const gridEl = document.getElementById('infografis-cards-grid');

  const tpl = store.infografisTemplate;

  // Populate match select
  matchSel.innerHTML = week.matches.map((m, idx) => {
    const ht = getTeamById(week, m.homeTeamId);
    const at = getTeamById(week, m.awayTeamId);
    const { scores } = evaluateMatchRatingsAndMOTM(m, week);
    return `<option value="${m.id}" ${m.id === store.appState.activeMatchId ? 'selected' : ''}>Match #${idx + 1}: ${escapeHtml(ht.name)} ${scores.homeScore}-${scores.awayScore} ${escapeHtml(at.name)}</option>`;
  }).join('');

  const prevTeamFilter = teamFilter.value || 'ALL';
  teamFilter.innerHTML = `<option value="ALL">Semua Tim (Side-by-Side)</option>` +
    week.teams.map((t) => `<option value="${t.id}" ${t.id === prevTeamFilter ? 'selected' : ''}>Hanya ${escapeHtml(t.name)}</option>`).join('');

  // Toggle visibility of filter controls per template
  if (modeWrap) modeWrap.classList.toggle('hidden', tpl !== 'pitch');
  teamFilter.classList.toggle('hidden', tpl !== 'pitch');
  const needsMatchSel = (tpl === 'pitch' && store.infografisMode === 'match') || tpl === 'motm' || tpl === 'matchday';
  matchSel.classList.toggle('hidden', !needsMatchSel);

  if (store.infografisMode === 'match') {
    btnMatch.className = 'px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition bg-emerald-500/20 text-emerald-200 border border-emerald-400/30';
    btnWeek.className = 'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition text-zinc-400 hover:text-zinc-100 border border-transparent';
  } else {
    btnWeek.className = 'px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition bg-emerald-500/20 text-emerald-200 border border-emerald-400/30';
    btnMatch.className = 'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition text-zinc-400 hover:text-zinc-100 border border-transparent';
  }

  // Dispatch render per template
  if (tpl === 'totw') {
    bannerEl.innerHTML = '';
    renderTotwTemplate(week, gridEl);
    return;
  }
  if (tpl === 'motm') {
    bannerEl.innerHTML = '';
    renderMotmSpotlightTemplate(week, gridEl);
    return;
  }
  if (tpl === 'matchday') {
    bannerEl.innerHTML = '';
    renderMatchdayResultTemplate(week, gridEl);
    return;
  }
  if (tpl === 'standings') {
    bannerEl.innerHTML = '';
    renderStandingsPosterTemplate(week, gridEl);
    return;
  }

  // DEFAULT TEMPLATE: PITCH (Formasi Per Tim ala Sofascore)
  const selectedTeamId = teamFilter.value;
  const cardsData = buildTeamCardsForInfografis(week, store.infografisMode, store.appState.activeMatchId, selectedTeamId);
  store.currentRenderedTeamCards = cardsData;

  if (store.infografisMode === 'match' && week.matches.length > 0) {
    const matchIdx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
    const m = week.matches[matchIdx >= 0 ? matchIdx : 0];
    const ht = getTeamById(week, m.homeTeamId);
    const at = getTeamById(week, m.awayTeamId);
    const { scores, ratedHome, ratedAway } = evaluateMatchRatingsAndMOTM(m, week);
    const ev = extractMatchEvents(ratedHome, ratedAway);

    store.currentScoreBannerData = {
      type: 'match',
      subtitle: `${week.name} • Match #${matchIdx + 1}`,
      homeName: ht.name,
      homeColor: ht.color || '#ec4899',
      homeLogo: ht.logo || '',
      awayName: at.name,
      awayColor: at.color || '#3f3f46',
      awayLogo: at.logo || '',
      homeScore: scores.homeScore,
      awayScore: scores.awayScore,
      events: ev,
      statusText: m.played ? 'FULL TIME' : 'IN PROGRESS'
    };

    const hasAnyEvent =
      ev.homeGoals.length || ev.homeAssists.length || ev.homeOG.length ||
      ev.awayGoals.length || ev.awayAssists.length || ev.awayOG.length;

    // Simetris: Tim Kiri (Home) = Nama dulu baru Icon (menghadap tengah)
    //           Tim Kanan (Away) = Icon dulu baru Nama (menghadap tengah)
    const renderSideEventsHTML = (goals, assists, og, isLeftSide) => {
      const alignCls = isLeftSide ? 'items-end text-right' : 'items-start text-left';
      const makeRow = (iconHtml, textStr, colorClass) => {
        const iconPill = `<span class="w-4 h-4 rounded-full bg-white/95 inline-flex items-center justify-center shadow-sm shrink-0">${iconHtml}</span>`;
        return isLeftSide
          ? `<div class="inline-flex items-center justify-end gap-2 ${colorClass}"><span>${escapeHtml(textStr)}</span>${iconPill}</div>`
          : `<div class="inline-flex items-center justify-start gap-2 ${colorClass}">${iconPill}<span>${escapeHtml(textStr)}</span></div>`;
      };
      const rows = [];
      goals.forEach((g) => rows.push(makeRow(getSoccerBallSVG(11), `${g.name}${g.count > 1 ? ` (${g.count})` : ''}`, 'text-emerald-200 font-semibold')));
      assists.forEach((a) => rows.push(makeRow(getAdidasBootSVG(12), `${a.name}${a.count > 1 ? ` (${a.count})` : ''}`, 'text-sky-200/90 font-medium')));
      og.forEach((o) => rows.push(makeRow(getOwnGoalBallSVG(11), `${o.name} (OG${o.count > 1 ? ` x${o.count}` : ''})`, 'text-rose-300 font-semibold')));
      return `<div class="flex flex-col gap-1.5 ${alignCls}">${rows.length ? rows.join('') : '<span class="text-zinc-600">-</span>'}</div>`;
    };

    bannerEl.innerHTML = `
      <div class="soft-panel rounded-2xl px-5 py-4 space-y-3.5">
        <div class="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div class="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            ${escapeHtml(week.name)} • Match #${matchIdx + 1}
          </div>
          <div class="flex items-center justify-center gap-4 sm:gap-7">
            <div class="flex items-center gap-2.5">
              ${renderTeamCrestHTML(ht, 'w-8 h-8 rounded-full', 'text-xs')}
              <span class="text-sm sm:text-base font-extrabold text-white">${escapeHtml(ht.name)}</span>
            </div>
            <div class="px-4 py-1.5 rounded-xl bg-zinc-950/80 border border-white/10 flex items-center gap-3 shadow-inner tabular-nums">
              <span class="text-xl sm:text-2xl font-black text-white">${scores.homeScore}</span>
              <span class="text-sm font-bold text-zinc-500">:</span>
              <span class="text-xl sm:text-2xl font-black text-white">${scores.awayScore}</span>
            </div>
            <div class="flex items-center gap-2.5">
              <span class="text-sm sm:text-base font-extrabold text-white">${escapeHtml(at.name)}</span>
              ${renderTeamCrestHTML(at, 'w-8 h-8 rounded-full', 'text-xs')}
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div class="px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wider whitespace-nowrap ${m.played ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/20' : 'bg-amber-500/15 text-amber-300 border border-amber-500/20'}">
              ${m.played ? 'FULL TIME' : 'LIVE / DRAFT'}
            </div>
            ${renderStatPartActionButtons('score_banner')}
          </div>
        </div>
        ${hasAnyEvent ? `
          <div class="pt-3 border-t border-white/[0.07] grid grid-cols-2 gap-4 text-[11px] max-w-2xl mx-auto">
            ${renderSideEventsHTML(ev.homeGoals, ev.homeAssists, ev.homeOG, true)}
            <div class="border-l border-white/[0.08] pl-4">
              ${renderSideEventsHTML(ev.awayGoals, ev.awayAssists, ev.awayOG, false)}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  } else {
    const matchList = week.matches.map((m, idx) => {
      const ht = getTeamById(week, m.homeTeamId);
      const at = getTeamById(week, m.awayTeamId);
      const { scores, ratedHome, ratedAway } = evaluateMatchRatingsAndMOTM(m, week);
      const ev = extractMatchEvents(ratedHome, ratedAway);
      return {
        id: m.id,
        index: idx + 1,
        homeName: ht.name,
        homeColor: ht.color || '#ec4899',
        awayName: at.name,
        awayColor: at.color || '#3f3f46',
        homeScore: scores.homeScore,
        awayScore: scores.awayScore,
        events: ev,
        label: `M${idx + 1}: ${ht.name} ${scores.homeScore} - ${scores.awayScore} ${at.name}`,
        played: Boolean(m.played)
      };
    });
    const playedCount = matchList.filter((m) => m.played).length;

    store.currentScoreBannerData = {
      type: 'week',
      subtitle: `Skor Akhir Pertandingan — ${week.name}`,
      matches: matchList
    };

    bannerEl.innerHTML = matchList.length > 0 ? `
      <div class="soft-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
          <div class="flex items-center gap-2.5">
            <span class="w-8 h-8 rounded-xl bg-pink-500/12 border border-pink-400/20 text-pink-300 flex items-center justify-center text-xs">
              <i class="fa-solid fa-table-cells-large"></i>
            </span>
            <div>
              <div class="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                Skor Akhir Pertandingan — ${escapeHtml(week.name)}
              </div>
              <div class="text-[11px] text-zinc-400">Dilengkapi info Goal, Assist &amp; Own Goal • Klik kartu untuk detail match</div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span class="px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/20 text-emerald-300">${playedCount} Selesai</span>
            <span class="px-2.5 py-1 rounded-lg bg-zinc-900/80 border border-white/[0.08] text-zinc-300">${matchList.length} Match</span>
            ${renderStatPartActionButtons('score_banner')}
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          ${matchList.map((item) => {
            const homeWin = item.played && item.homeScore > item.awayScore;
            const awayWin = item.played && item.awayScore > item.homeScore;
            const ev = item.events;
            const hasEv =
              ev.homeGoals.length || ev.homeAssists.length || ev.homeOG.length ||
              ev.awayGoals.length || ev.awayAssists.length || ev.awayOG.length;

            const buildCardSide = (goals, assists, ogs, isLeft) => {
              const rows = [];
              const pill = (svg) => `<span class="w-3.5 h-3.5 rounded-full bg-white/95 inline-flex items-center justify-center shrink-0">${svg}</span>`;
              const row = (svg, txt, cls) =>
                isLeft
                  ? `<div class="flex items-center justify-end gap-1 min-w-0 ${cls}"><span class="truncate">${escapeHtml(txt)}</span>${pill(svg)}</div>`
                  : `<div class="flex items-center justify-start gap-1 min-w-0 ${cls}">${pill(svg)}<span class="truncate">${escapeHtml(txt)}</span></div>`;

              if (goals.length) rows.push(row(getSoccerBallSVG(9), formatEventListText(goals), 'text-emerald-200/95 font-semibold'));
              if (assists.length) rows.push(row(getAdidasBootSVG(10), formatEventListText(assists), 'text-sky-200/85 font-medium'));
              if (ogs.length) rows.push(row(getOwnGoalBallSVG(9), `OG: ${formatEventListText(ogs)}`, 'text-rose-300 font-semibold'));
              return `<div class="space-y-1 min-w-0">${rows.length ? rows.join('') : '<div class="text-zinc-700 ' + (isLeft ? 'text-right' : 'text-left') + '">-</div>'}</div>`;
            };

            return `
              <button type="button" onclick="openWeekMatchStatistic('${item.id}')" class="group text-left rounded-2xl bg-zinc-900/65 hover:bg-zinc-800/75 border border-white/[0.075] hover:border-pink-400/30 p-3.5 flex flex-col justify-between gap-2.5 transition">
                <div class="space-y-2">
                  <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.06]">
                    <span class="text-[10px] font-extrabold uppercase tracking-wider text-pink-300/90">Match #${item.index}</span>
                    <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-md ${item.played ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/20' : 'bg-zinc-800/90 text-zinc-400 border border-white/[0.07]'}">
                      ${item.played ? 'FT' : 'DRAFT'}
                    </span>
                  </div>
                  <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <div class="flex items-center justify-end gap-1.5 min-w-0">
                      <span class="text-xs font-bold truncate ${homeWin ? 'text-white' : awayWin ? 'text-zinc-400' : 'text-zinc-200'}">${escapeHtml(item.homeName)}</span>
                      <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${item.homeColor};"></span>
                    </div>
                    <div class="min-w-[54px] text-center px-2 py-1 rounded-xl bg-zinc-950/85 border border-white/[0.09] group-hover:border-pink-400/30 text-xs font-black text-white tabular-nums">
                      ${item.homeScore} : ${item.awayScore}
                    </div>
                    <div class="flex items-center justify-start gap-1.5 min-w-0">
                      <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${item.awayColor};"></span>
                      <span class="text-xs font-bold truncate ${awayWin ? 'text-white' : homeWin ? 'text-zinc-400' : 'text-zinc-200'}">${escapeHtml(item.awayName)}</span>
                    </div>
                  </div>
                </div>
                ${hasEv ? `
                  <div class="pt-2 border-t border-white/[0.06] grid grid-cols-2 gap-2 text-[10px] leading-snug">
                    ${buildCardSide(ev.homeGoals, ev.homeAssists, ev.homeOG, true)}
                    <div class="border-l border-white/[0.07] pl-2 min-w-0">
                      ${buildCardSide(ev.awayGoals, ev.awayAssists, ev.awayOG, false)}
                    </div>
                  </div>
                ` : `
                  <div class="pt-2 border-t border-white/[0.06] text-[10px] text-zinc-600 text-center italic">Belum ada gol / assist</div>
                `}
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';
  }

  if (cardsData.length === 0) {
    gridEl.innerHTML = `<div class="col-span-full bg-kpr-card rounded-2xl border border-dashed border-kpr-border p-10 text-center text-xs text-zinc-400">Belum ada data susunan pemain untuk ditampilkan pada statistic ini.</div>`;
    return;
  }

  gridEl.className = cardsData.length === 1
    ? 'grid grid-cols-1 max-w-2xl mx-auto gap-6 items-start'
    : 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start';

  gridEl.innerHTML = cardsData.map((card) => renderSingleSofascoreTeamCard(card)).join('');
}

function renderTotwTemplate(week, gridEl) {
  const bestPlayers = computeTeamOfTheWeek(week, 7);
  if (bestPlayers.length === 0) {
    store.currentRenderedTeamCards = [];
    gridEl.className = 'grid grid-cols-1 max-w-2xl mx-auto';
    gridEl.innerHTML = `<div class="bg-kpr-card rounded-2xl border border-dashed border-kpr-border p-10 text-center text-xs text-zinc-400">Belum ada match selesai pada pekan ini untuk menyusun Team of The Week.</div>`;
    return;
  }

  const avgRating = Math.round((bestPlayers.reduce((s, p) => s + p.rating, 0) / bestPlayers.length) * 10) / 10;
  const totwCard = {
    teamId: 'totw',
    teamName: 'TEAM OF THE WEEK (BEST 7)',
    teamColor: '#f59e0b',
    teamLogo: store.appState.clubLogo || '',
    subtitle: `${week.name} • Pemain Rating Tertinggi Tiap Posisi`,
    formation: computeFormationString(bestPlayers),
    avgRating,
    players: bestPlayers.map((p) => ({
      ...p,
      photo: p.photo || getPlayerPhotoForTeam(p.playerId, { name: p.teamName, color: p.teamColor }, week, p.pos) || buildAvatarDataUri(p.name, p.teamColor)
    }))
  };

  store.currentRenderedTeamCards = [totwCard];
  store.currentScoreBannerData = null;

  gridEl.className = 'grid grid-cols-1 max-w-2xl mx-auto gap-6 items-start';
  gridEl.innerHTML = renderSingleSofascoreTeamCard(totwCard);
}

function renderMotmSpotlightTemplate(week, gridEl) {
  gridEl.className = 'grid grid-cols-1 max-w-xl mx-auto';
  if (!week.matches || week.matches.length === 0) {
    gridEl.innerHTML = `<div class="bg-kpr-card rounded-2xl border border-dashed border-kpr-border p-10 text-center text-xs text-zinc-400">Belum ada pertandingan pada pekan ini.</div>`;
    return;
  }
  const matchIdx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
  const match = week.matches[matchIdx >= 0 ? matchIdx : 0];
  const ht = getTeamById(week, match.homeTeamId);
  const at = getTeamById(week, match.awayTeamId);
  const { scores, motm } = evaluateMatchRatingsAndMOTM(match, week);

  if (!motm) {
    gridEl.innerHTML = `<div class="bg-kpr-card rounded-2xl border border-dashed border-kpr-border p-10 text-center text-xs text-zinc-400">Belum ada pemain pada pertandingan ini.</div>`;
    return;
  }

  const player = getPlayerById(motm.playerId);
  const team = motm.side === 'home' ? ht : at;
  const ratioClass = store.infografisRatio === 'story'
    ? 'aspect-[9/16] max-w-sm mx-auto'
    : store.infografisRatio === 'ig_post'
      ? 'aspect-[4/5] max-w-md mx-auto'
      : 'aspect-square max-w-lg mx-auto';

  gridEl.innerHTML = `
    <div class="w-full ${ratioClass} rounded-3xl border border-amber-400/50 bg-gradient-to-b from-[#1a1510] via-[#121216] to-[#09090b] p-6 sm:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden">
      <div class="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-amber-400/15 blur-3xl"></div>
      <div class="pointer-events-none absolute -bottom-24 -left-24 w-64 h-64 rounded-full bg-pink-500/15 blur-3xl"></div>

      <div class="relative z-10 flex items-start sm:items-center justify-between gap-2.5">
        <div class="min-w-0 flex-1">
          <div class="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">KUIN PARK RANGERS</div>
          <div class="text-[11px] sm:text-xs font-bold text-zinc-400 mt-0.5 leading-snug">${escapeHtml(week.name)} • <span class="whitespace-nowrap">Match #${matchIdx + 1}</span></div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="px-2.5 sm:px-3 py-1 rounded-full bg-amber-400 text-black text-[10.5px] sm:text-[11px] font-black tracking-wider whitespace-nowrap shrink-0">★ MOTM</span>
          ${renderStatPartActionButtons('motm')}
        </div>
      </div>

      <div class="relative z-10 flex flex-col items-center text-center my-auto py-4">
        <div onclick="openPlayerProfileModal('${player.id}')" class="relative cursor-pointer group" title="Lihat Kartu Profil &amp; Statistik Karier">
          <img src="${getPlayerPhotoForTeam(player, team, week, motm.pos) || buildAvatarDataUri(player.name, team.color)}" alt="${escapeHtml(player.name)}" class="w-32 h-32 sm:w-36 sm:h-36 rounded-full object-cover border-4 border-amber-400 shadow-2xl group-hover:scale-105 transition" />
          <span class="absolute -bottom-3 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full text-base font-black text-white shadow-lg" style="background-color:${getRatingBadgeHex(motm.rating)};">
            ${formatRatingComma(motm.rating)}
          </span>
        </div>
        <div class="mt-6 text-[11px] font-black uppercase tracking-widest text-pink-400">${escapeHtml(team.name)} • ${motm.pos}</div>
        <h3 onclick="openPlayerProfileModal('${player.id}')" class="text-2xl sm:text-3xl font-black text-white hover:text-amber-300 cursor-pointer transition mt-1" title="Lihat Kartu Profil &amp; Statistik Karier">${escapeHtml(player.name)}</h3>
        <div class="mt-4 grid grid-cols-3 gap-2.5 w-full max-w-xs">
          <div class="rounded-xl bg-white/5 border border-white/10 p-2.5">
            <div class="text-lg font-black text-emerald-400">${motm.goals || 0}</div>
            <div class="text-[10px] font-bold text-zinc-400 uppercase">Goal</div>
          </div>
          <div class="rounded-xl bg-white/5 border border-white/10 p-2.5">
            <div class="text-lg font-black text-sky-400">${motm.assists || 0}</div>
            <div class="text-[10px] font-bold text-zinc-400 uppercase">Assist</div>
          </div>
          <div class="rounded-xl bg-white/5 border border-white/10 p-2.5">
            <div class="text-lg font-black text-amber-300">${motm.csEligible ? 'YES' : '-'}</div>
            <div class="text-[10px] font-bold text-zinc-400 uppercase">Clean Sheet</div>
          </div>
        </div>
      </div>

      <div class="relative z-10 rounded-2xl bg-black/50 border border-white/10 px-4 py-3 flex items-center justify-between text-xs font-black">
        <span class="text-white truncate">${escapeHtml(ht.name)}</span>
        <span class="px-3 py-1 rounded-lg bg-pink-600/30 border border-pink-500/40 text-white">${scores.homeScore} : ${scores.awayScore}</span>
        <span class="text-white truncate">${escapeHtml(at.name)}</span>
      </div>
    </div>
  `;
}

function renderMatchdayResultTemplate(week, gridEl) {
  gridEl.className = 'grid grid-cols-1 max-w-xl mx-auto';
  if (!week.matches || week.matches.length === 0) {
    gridEl.innerHTML = `<div class="bg-kpr-card rounded-2xl border border-dashed border-kpr-border p-10 text-center text-xs text-zinc-400">Belum ada pertandingan pada pekan ini.</div>`;
    return;
  }
  const matchIdx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
  const match = week.matches[matchIdx >= 0 ? matchIdx : 0];
  const ht = getTeamById(week, match.homeTeamId);
  const at = getTeamById(week, match.awayTeamId);
  const { scores, ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(match, week);
  const motmP = motm ? getPlayerById(motm.playerId) : null;
  const ev = extractMatchEvents(ratedHome, ratedAway);
  const ratioClass = store.infografisRatio === 'story'
    ? 'aspect-[9/16] max-w-sm mx-auto'
    : store.infografisRatio === 'ig_post'
      ? 'aspect-[4/5] max-w-md mx-auto'
      : 'min-h-[520px] max-w-lg mx-auto';

  const renderEventsCol = (goals, assists, og, isLeftSide) => {
    const alignCls = isLeftSide ? 'items-end text-right' : 'items-start text-left';
    const makeRow = (svg, label, cls) => {
      const iconPill = `<span class="w-4 h-4 rounded-full bg-white/95 inline-flex items-center justify-center shadow-sm shrink-0">${svg}</span>`;
      return isLeftSide
        ? `<div class="inline-flex items-center justify-end gap-2 ${cls}"><span>${escapeHtml(label)}</span>${iconPill}</div>`
        : `<div class="inline-flex items-center justify-start gap-2 ${cls}">${iconPill}<span>${escapeHtml(label)}</span></div>`;
    };
    const items = [];
    goals.forEach((g) => items.push(makeRow(getSoccerBallSVG(11), `${g.name}${g.count > 1 ? ` x${g.count}` : ''}`, 'text-emerald-200 font-semibold')));
    assists.forEach((a) => items.push(makeRow(getAdidasBootSVG(12), `${a.name}${a.count > 1 ? ` x${a.count}` : ''}`, 'text-sky-200/90 font-medium')));
    og.forEach((o) => items.push(makeRow(getOwnGoalBallSVG(11), `${o.name} (OG${o.count > 1 ? ` x${o.count}` : ''})`, 'text-rose-300 font-semibold')));
    return `<div class="flex flex-col gap-1.5 ${alignCls}">${items.length ? items.join('') : '<div class="text-zinc-600">-</div>'}</div>`;
  };

  gridEl.innerHTML = `
    <div class="w-full ${ratioClass} rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#19131a] via-[#131318] to-[#0b0b0f] p-6 sm:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden">
      <div class="flex items-start justify-between gap-2">
        <div class="w-24 hidden sm:block"></div>
        <div class="text-center flex-1">
          <div class="text-[10px] font-extrabold uppercase tracking-[0.25em] text-pink-300/90">FULL TIME RESULT</div>
          <h3 class="text-lg font-black text-white mt-1">KUIN PARK RANGERS</h3>
          <div class="text-xs text-zinc-400">${escapeHtml(week.name)} • Match #${matchIdx + 1}</div>
        </div>
        <div class="shrink-0">${renderStatPartActionButtons('matchday')}</div>
      </div>

      <div class="my-auto py-4 space-y-5">
        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 text-center">
          <div class="flex flex-col items-center gap-1.5 sm:gap-2 min-w-0">
            ${renderTeamCrestHTML(ht, 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl shadow-lg shrink-0', 'text-base sm:text-lg')}
            <div class="text-xs sm:text-sm font-extrabold text-white leading-tight break-words w-full">${escapeHtml(ht.name)}</div>
          </div>
          <div class="px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl bg-zinc-950/80 border border-white/10 text-2xl sm:text-4xl font-black text-white shadow-inner tabular-nums whitespace-nowrap shrink-0">
            ${scores.homeScore} : ${scores.awayScore}
          </div>
          <div class="flex flex-col items-center gap-1.5 sm:gap-2 min-w-0">
            ${renderTeamCrestHTML(at, 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl shadow-lg shrink-0', 'text-base sm:text-lg')}
            <div class="text-xs sm:text-sm font-extrabold text-white leading-tight break-words w-full">${escapeHtml(at.name)}</div>
          </div>
        </div>

        <div class="bg-white/[0.03] rounded-2xl border border-white/[0.08] p-4 space-y-2.5">
          <div class="text-[10px] font-bold uppercase tracking-wider text-zinc-500 text-center">Goal • Assist • Own Goal</div>
          <div class="grid grid-cols-2 gap-4 text-[11px]">
            ${renderEventsCol(ev.homeGoals, ev.homeAssists, ev.homeOG, true)}
            <div class="border-l border-white/[0.08] pl-4">
              ${renderEventsCol(ev.awayGoals, ev.awayAssists, ev.awayOG, false)}
            </div>
          </div>
        </div>
      </div>

      <div class="space-y-2 text-center">
        ${motm && motmP ? `
          <div class="rounded-xl bg-amber-400/10 border border-amber-400/25 px-3 py-2 text-xs font-bold text-amber-200">
            👑 MOTM: ${escapeHtml(motmP.name)} (${formatRatingComma(motm.rating)})
          </div>
        ` : ''}
        <div class="text-[10px] text-zinc-500 font-semibold">${escapeHtml(week.venue || 'Kuin Mini Soccer Arena')} • ${escapeHtml(week.date || '')}</div>
      </div>
    </div>
  `;
}

function renderStandingsPosterTemplate(week, gridEl) {
  gridEl.className = 'grid grid-cols-1 max-w-2xl mx-auto';
  const standings = computeStandings([week]);
  const { topScorer, topAssist, bestDefender, bestGoalkeeper, mvp } = computeWeekLeaders([week]);
  const clubLogo = store.appState.clubLogo || '';
  const ratioClass = store.infografisRatio === 'story'
    ? 'max-w-sm mx-auto'
    : store.infografisRatio === 'ig_post'
      ? 'max-w-lg mx-auto'
      : 'max-w-2xl mx-auto';

  const leaderCards = [
    {
      title: 'Top Scorer',
      color: 'text-emerald-400',
      ring: 'border-emerald-400/60',
      rec: topScorer,
      val: topScorer ? `${topScorer.goals} Goal` : '-'
    },
    {
      title: 'Top Assist',
      color: 'text-sky-400',
      ring: 'border-sky-400/60',
      rec: topAssist,
      val: topAssist ? `${topAssist.assists} Assist` : '-'
    },
    {
      title: 'Best Defender',
      color: 'text-indigo-400',
      ring: 'border-indigo-400/60',
      rec: bestDefender,
      val: bestDefender ? `${formatRatingComma(bestDefender.avgRating)} Avg • ${bestDefender.cleanSheets} CS` : '-'
    },
    {
      title: 'Best Goalkeeper',
      color: 'text-teal-300',
      ring: 'border-teal-400/60',
      rec: bestGoalkeeper,
      val: bestGoalkeeper ? `${formatRatingComma(bestGoalkeeper.avgRating)} Avg • ${bestGoalkeeper.cleanSheets} CS` : '-'
    },
    {
      title: 'MVP Pekan',
      color: 'text-amber-400',
      ring: 'border-amber-400',
      rec: mvp,
      val: mvp ? `${mvp.points} Poin (${formatRatingComma(mvp.avgRating)})` : '-'
    }
  ];

  gridEl.innerHTML = `
    <div class="w-full ${ratioClass} rounded-3xl border border-emerald-500/40 bg-gradient-to-b from-[#111b17] via-[#121216] to-[#09090b] p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-2xl">
      <!-- Header with Official Club Logo -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-pink-500 to-zinc-900 p-0.5 shrink-0 shadow-lg">
            <div class="w-full h-full rounded-[14px] bg-kpr-card flex items-center justify-center overflow-hidden">
              ${clubLogo
                ? `<img src="${clubLogo}" alt="KPR Logo" class="w-full h-full object-cover" />`
                : `<div class="text-center leading-none"><div class="text-[10px] font-black text-pink-400">KPR</div><i class="fa-solid fa-shield-halved text-white text-xs"></i></div>`}
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-400">KLASEMEN &amp; LEADERS</div>
            <h3 class="text-sm sm:text-lg font-black text-white leading-tight truncate">KUIN PARK RANGERS</h3>
            <div class="text-[11px] text-zinc-400 truncate">${escapeHtml(week.name)}</div>
          </div>
        </div>
        <span class="self-start sm:self-auto px-2.5 py-1 rounded-xl bg-pink-600/25 border border-pink-500/40 text-pink-300 text-[10px] font-black whitespace-nowrap shrink-0">REKAP PEKAN</span>
      </div>

      <!-- Standings Table with Team Logos -->
      <div class="rounded-2xl bg-black/45 border border-white/10 overflow-hidden">
        <div class="px-3 py-2 border-b border-white/10 bg-white/[0.03] flex items-center justify-between gap-2">
          <span class="text-[10px] font-black uppercase tracking-wider text-zinc-300">Tabel Klasemen Tim</span>
          ${renderStatPartActionButtons('standings_table')}
        </div>
        <div class="overflow-x-auto">
        <table class="w-full text-xs">
          <thead>
            <tr class="bg-white/5 text-zinc-400 text-[10px] uppercase">
              <th class="py-2.5 px-2.5 sm:px-3 text-left"># Tim</th>
              <th class="py-2.5 px-1.5 sm:px-2 text-center whitespace-nowrap">M</th>
              <th class="py-2.5 px-1.5 sm:px-2 text-center whitespace-nowrap">W-D-L</th>
              <th class="py-2.5 px-1.5 sm:px-2 text-center whitespace-nowrap">SG</th>
              <th class="py-2.5 px-2.5 sm:px-3 text-center text-pink-400 whitespace-nowrap">Pts</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/5">
            ${standings.map((s, i) => `
              <tr>
                <td class="py-2.5 px-2.5 sm:px-3">
                  <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span class="text-zinc-400 font-black w-3.5 shrink-0">${i + 1}</span>
                    ${renderTeamCrestHTML(s, 'w-5 h-5 sm:w-6 sm:h-6 rounded-lg shrink-0', 'text-[9px]')}
                    <span class="font-extrabold text-white truncate whitespace-nowrap">${escapeHtml(s.name)}</span>
                  </div>
                </td>
                <td class="py-2.5 px-1.5 sm:px-2 text-center text-zinc-300 font-bold whitespace-nowrap tabular-nums">${s.p}</td>
                <td class="py-2.5 px-1.5 sm:px-2 text-center text-zinc-400 whitespace-nowrap tabular-nums">${s.w}-${s.d}-${s.l}</td>
                <td class="py-2.5 px-1.5 sm:px-2 text-center font-bold whitespace-nowrap tabular-nums ${s.gf - s.ga >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${s.gf - s.ga >= 0 ? '+' : ''}${s.gf - s.ga}</td>
                <td class="py-2.5 px-2.5 sm:px-3 text-center font-black text-pink-400 text-sm whitespace-nowrap tabular-nums">${s.pts}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        </div>
      </div>

      <!-- 5 Leaders with Photos -->
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2 px-1">
          <div class="text-[10px] font-black uppercase tracking-wider text-zinc-400">Awards &amp; Leaders Pekan Ini</div>
          ${renderStatPartActionButtons('leaders_only')}
        </div>
        <div class="grid ${store.infografisRatio === 'story' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-5'} gap-2.5">
          ${leaderCards.map((c, idx) => {
            const p = c.rec ? c.rec.player : null;
            const leaderPos = c.title === 'Best Goalkeeper' ? 'GK' : (c.rec ? c.rec.primaryPos : null);
            const photoSrc = p ? (getPlayerPhotoForTeam(p, null, week, leaderPos) || buildAvatarDataUri(p.name)) : '';
            const spanLast = store.infografisRatio === 'story' && idx === 4 ? 'col-span-2' : (idx === 4 ? 'col-span-2 sm:col-span-1' : '');
            return `
              <div ${p ? `onclick="openPlayerProfileModal('${p.id}')"` : ''} class="${spanLast} ${p ? 'cursor-pointer hover:border-pink-500/50' : ''} rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex flex-col items-center text-center gap-1.5 transition">
                <span class="text-[9px] font-black uppercase tracking-wider ${c.color}">${c.title}</span>
                <div class="w-12 h-12 rounded-full overflow-hidden border-2 ${c.ring} bg-zinc-900 flex items-center justify-center shadow-md">
                  ${photoSrc ? `<img src="${photoSrc}" alt="${escapeHtml(p.name)}" class="w-full h-full object-cover" />` : `<i class="fa-solid fa-user text-zinc-600"></i>`}
                </div>
                <div class="text-[11px] font-extrabold text-white leading-tight line-clamp-2">${p ? escapeHtml(p.name) : '-'}</div>
                <div class="text-[10px] font-black ${c.color}">${c.val}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="text-center text-[10px] text-zinc-500 font-bold">${escapeHtml(week.venue || 'Kuin Mini Soccer Arena')} • ${escapeHtml(week.date || '')}</div>
    </div>
  `;
}

export function buildTeamCardsForInfografis(week, mode, activeMatchId, selectedTeamId) {
  const result = [];

  if (mode === 'match') {
    if (!week.matches || week.matches.length === 0) return [];
    const matchIdx = week.matches.findIndex((m) => m.id === activeMatchId);
    const match = week.matches[matchIdx >= 0 ? matchIdx : 0];
    const { ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(match, week);

    const sides = [
      { side: 'home', team: getTeamById(week, match.homeTeamId), players: ratedHome },
      { side: 'away', team: getTeamById(week, match.awayTeamId), players: ratedAway }
    ];

    sides.forEach((s) => {
      if (selectedTeamId !== 'ALL' && s.team.id !== selectedTeamId) return;
      const mappedPlayers = s.players.map((entry) => {
        const master = getPlayerById(entry.playerId);
        return {
          playerId: entry.playerId,
          name: master.name,
          number: master.number || '',
          photo: getPlayerPhotoForTeam(master, s.team, week, entry.pos || 'MID') || buildAvatarDataUri(master.name, s.team.color),
          pos: entry.pos || 'MID',
          goals: Number(entry.goals) || 0,
          assists: Number(entry.assists) || 0,
          saves: Number(entry.saves) || 0,
          cleanSheets: entry.csEligible ? 1 : 0,
          rating: entry.rating,
          isMotm: Boolean(motm && motm.playerId === entry.playerId && motm.side === s.side)
        };
      });

      const avgRating = mappedPlayers.length > 0
        ? Math.round((mappedPlayers.reduce((sum, p) => sum + p.rating, 0) / mappedPlayers.length) * 10) / 10
        : 6.0;

      result.push({
        teamId: s.team.id,
        teamName: s.team.name,
        teamColor: s.team.color || '#ec4899',
        teamLogo: s.team.logo || '',
        subtitle: `${week.name} • Match #${matchIdx + 1}`,
        formation: computeFormationString(mappedPlayers),
        avgRating,
        players: mappedPlayers
      });
    });
  } else {
    week.teams.forEach((team) => {
      if (selectedTeamId !== 'ALL' && team.id !== selectedTeamId) return;

      const aggMap = {};
      let topPlayerId = null;
      let topAvg = -1;

      week.matches.forEach((m) => {
        const { ratedHome, ratedAway } = evaluateMatchRatingsAndMOTM(m, week);
        const sideList = m.homeTeamId === team.id ? ratedHome : (m.awayTeamId === team.id ? ratedAway : []);
        sideList.forEach((entry) => {
          if (!aggMap[entry.playerId]) {
            const master = getPlayerById(entry.playerId);
            aggMap[entry.playerId] = {
              playerId: entry.playerId,
              name: master.name,
              number: master.number || '',
              photo: getPlayerPhotoForTeam(master, team, week, entry.pos || 'MID') || buildAvatarDataUri(master.name, team.color),
              pos: entry.pos || 'MID',
              goals: 0,
              assists: 0,
              saves: 0,
              cleanSheets: 0,
              ratingSum: 0,
              matchesCount: 0
            };
          }
          aggMap[entry.playerId].pos = entry.pos || aggMap[entry.playerId].pos;
          aggMap[entry.playerId].photo = getPlayerPhotoForTeam(entry.playerId, team, week, aggMap[entry.playerId].pos) || buildAvatarDataUri(aggMap[entry.playerId].name, team.color);
          aggMap[entry.playerId].goals += Number(entry.goals) || 0;
          aggMap[entry.playerId].assists += Number(entry.assists) || 0;
          aggMap[entry.playerId].saves += Number(entry.saves) || 0;
          if (entry.csEligible) aggMap[entry.playerId].cleanSheets += 1;
          aggMap[entry.playerId].ratingSum += entry.rating;
          aggMap[entry.playerId].matchesCount += 1;
        });
      });

      const mappedPlayers = Object.values(aggMap).map((p) => {
        const avg = p.matchesCount > 0 ? Math.round((p.ratingSum / p.matchesCount) * 10) / 10 : 6.0;
        if (avg > topAvg) {
          topAvg = avg;
          topPlayerId = p.playerId;
        }
        return { ...p, rating: avg, isMotm: false };
      });

      mappedPlayers.forEach((p) => {
        if (p.playerId === topPlayerId && mappedPlayers.length > 0) p.isMotm = true;
      });

      const avgRating = mappedPlayers.length > 0
        ? Math.round((mappedPlayers.reduce((sum, p) => sum + p.rating, 0) / mappedPlayers.length) * 10) / 10
        : 6.0;

      result.push({
        teamId: team.id,
        teamName: team.name,
        teamColor: team.color || '#ec4899',
        teamLogo: team.logo || '',
        subtitle: `Rekap ${week.name} (${week.matches.length} Match)`,
        formation: computeFormationString(mappedPlayers),
        avgRating,
        players: mappedPlayers
      });
    });
  }

  return result;
}

function renderSingleSofascoreTeamCard(card) {
  const avgHex = getRatingBadgeHex(card.avgRating);
  const rows = [
    card.players.filter((p) => p.pos === 'GK'),
    card.players.filter((p) => p.pos === 'DEF'),
    card.players.filter((p) => p.pos === 'MID'),
    card.players.filter((p) => p.pos === 'FWD')
  ].filter((row) => row.length > 0);

  return `
    <div class="sofa-pitch-card rounded-2xl border border-white/10 overflow-hidden shadow-2xl">
      <div class="px-3.5 sm:px-4 py-3 sm:py-3.5 bg-[#121215] border-b border-white/10 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <span class="rating-badge-3d px-2 sm:px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-black text-white shrink-0 tabular-nums" style="background-color: ${avgHex};">
            ${formatRatingComma(card.avgRating)}
          </span>
          ${card.teamLogo
            ? `<img src="${card.teamLogo}" alt="${escapeHtml(card.teamName)}" class="w-6 h-6 sm:w-7 sm:h-7 rounded-full object-cover border border-white/25 bg-zinc-900 shrink-0" />`
            : `<div class="w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[10px] font-black text-white border border-white/20 shrink-0" style="background-color: ${card.teamColor};">${escapeHtml(getTeamInitials(card.teamName))}</div>`
          }
          <span class="text-xs sm:text-base font-extrabold text-white tracking-tight truncate">${escapeHtml(card.teamName)}</span>
        </div>
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span class="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[11px] sm:text-xs font-bold text-zinc-300 whitespace-nowrap tabular-nums">${escapeHtml(card.formation)}</span>
          ${renderStatPartActionButtons('team', card.teamId)}
        </div>
      </div>

      <div class="sofa-pitch-3d-stage px-3 sm:px-6 py-6 min-h-[440px] flex flex-col justify-between overflow-hidden">
        <div class="sofa-pitch-3d-floor pointer-events-none">
          <div class="absolute top-0 left-1/2 -translate-x-1/2 w-[56%] h-24 border-x-2 border-b-2 border-white/30"></div>
          <div class="absolute top-0 left-1/2 -translate-x-1/2 w-[28%] h-10 border-x-2 border-b-2 border-white/30"></div>
          <div class="absolute top-24 left-1/2 -translate-x-1/2 w-24 h-8 rounded-b-full border-x-2 border-b-2 border-white/30"></div>
          <div class="absolute bottom-0 left-0 right-0 border-t-2 border-white/30"></div>
          <div class="absolute -bottom-14 left-1/2 -translate-x-1/2 w-28 h-28 rounded-full border-2 border-white/30"></div>
        </div>

        ${rows.length === 0 ? `
          <div class="relative z-10 my-auto text-center text-xs text-zinc-500">Belum ada pemain di formasi tim ini.</div>
        ` : rows.map((row) => `
          <div class="relative z-10 flex items-start justify-around gap-1.5 sm:gap-3 my-2">
            ${row.map((p) => {
              const rHex = getRatingBadgeHex(p.rating);
              const ballIcon = p.goals > 0
                ? `<span class="relative w-5 h-5 rounded-full bg-white flex items-center justify-center shadow-md border border-zinc-300" title="${p.goals} Goal">${getSoccerBallSVG(14)}${p.goals > 1 ? `<span class="absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center leading-none shadow border border-white tabular-nums">${p.goals}</span>` : ''}</span>`
                : '';
              const assistIcon = p.assists > 0
                ? `<span class="relative w-5 h-5 rounded-full bg-white flex items-center justify-center shadow-md border border-zinc-300 ml-1 first:ml-0" title="${p.assists} Assist">${getAdidasBootSVG(14)}${p.assists > 1 ? `<span class="absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-sky-500 text-white text-[9px] font-black flex items-center justify-center leading-none shadow border border-white tabular-nums">${p.assists}</span>` : ''}</span>`
                : '';
              const gloveIcon = (p.pos === 'GK' && p.cleanSheets > 0)
                ? `<span class="w-5 h-5 rounded-full bg-white flex items-center justify-center shadow-md border border-emerald-400 ml-1 first:ml-0" title="Clean Sheet Keeper">${getKeeperGloveSVG(12)}</span>`
                : '';

              return `
                <div onclick="openPlayerProfileModal('${p.playerId}')" class="cursor-pointer flex flex-col items-center text-center w-24 sm:w-28 group">
                  <div class="relative">
                    ${p.isMotm ? `
                      <span class="absolute -top-2 -left-2 z-20 w-5 h-5 rounded-full bg-amber-400 text-black flex items-center justify-center text-[9px] font-black shadow-md" title="Man of The Match">
                        <i class="fa-solid fa-crown"></i>
                      </span>
                    ` : ''}
                    <div class="player-avatar-3d w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#2a2a30] overflow-hidden border-2 ${p.isMotm ? 'border-amber-400' : 'border-white/40'} group-hover:scale-110 transition">
                      <img src="${p.photo}" alt="${escapeHtml(p.name)}" class="w-full h-full object-cover" />
                    </div>
                    <span class="rating-badge-3d absolute -top-1.5 -right-3.5 z-20 px-1.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-black text-white leading-none" style="background-color: ${rHex};">
                      ${formatRatingComma(p.rating)}
                    </span>
                    ${p.goals > 0 ? `
                      <div class="absolute -bottom-1.5 -left-2 z-20 flex items-center">
                        ${ballIcon}
                      </div>
                    ` : ''}
                    ${(p.assists > 0 || (p.pos === 'GK' && p.cleanSheets > 0)) ? `
                      <div class="absolute -bottom-1.5 -right-2.5 z-20 flex items-center">
                        ${assistIcon}${gloveIcon}
                      </div>
                    ` : ''}
                  </div>
                  <div class="player-shadow-3d"></div>

                  <div class="mt-1 flex flex-col items-center justify-center text-[10px] sm:text-[11px] leading-tight w-full px-0.5">
                    <span class="px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-sm border border-white/15 shadow text-white font-bold break-words line-clamp-2 text-center">
                      ${p.number ? `<span class="text-zinc-300 font-semibold mr-0.5">${escapeHtml(p.number)}</span>` : ''}${escapeHtml(p.name)}
                    </span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `).join('')}
      </div>

      <div class="px-4 py-3 bg-[#121215] border-t border-white/10">
        <div class="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-2">Ringkasan Statistik Pemain</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          ${[...card.players].sort((a, b) => b.rating - a.rating).map((p) => `
            <div onclick="openPlayerProfileModal('${p.playerId}')" class="cursor-pointer flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] transition min-w-0">
              <span class="font-bold text-white truncate">${escapeHtml(p.name)}</span>
              <div class="flex items-center gap-1.5 shrink-0">
                ${p.goals > 0 ? `<span class="inline-flex items-center gap-0.5 text-emerald-300 font-extrabold tabular-nums">${getSoccerBallSVG(11)} ${p.goals}</span>` : ''}
                ${p.assists > 0 ? `<span class="inline-flex items-center gap-0.5 text-sky-300 font-extrabold tabular-nums">${getAdidasBootSVG(12)} ${p.assists}</span>` : ''}
                ${(p.pos === 'GK' && p.cleanSheets > 0) ? `<span class="inline-flex items-center gap-0.5 text-amber-300 font-extrabold">${getKeeperGloveSVG(11)} CS</span>` : ''}
                <span class="rating-badge-3d px-1.5 py-0.5 rounded text-[10px] font-black text-white tabular-nums" style="background-color:${getRatingBadgeHex(p.rating)};">${formatRatingComma(p.rating)}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}
