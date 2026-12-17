// =========================================================
// KARTU PROFIL DETAIL PEMAIN (CAREER STATS & TREND CHART)
// =========================================================

import { store, getActiveWeek, getPlayerTeamInWeek, getPlayerPhotoForTeam, JERSEY_COLOR_PRESETS } from './state.js';
import { computePlayerCareerStats } from './rating.js';
import {
  buildAvatarDataUri,
  escapeHtml,
  formatRatingComma,
  getRatingBadgeHex,
  openModal
} from './utils.js';

function shortWeekTick(name, maxLen = 12) {
  const s = String(name || '').trim();
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
}

function buildGoalAssistCleanSheetTrendSVG(trend) {
  if (!trend || trend.length === 0) {
    return `<div class="text-center py-6 text-xs text-zinc-500">Belum ada riwayat pertandingan selesai untuk menampilkan tren Goal, Assist &amp; Clean Sheet.</div>`;
  }

  const width = 440;
  const height = 166;
  const padLeft = 34;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxRaw = Math.max(
    1,
    ...trend.map((t) => Math.max(Number(t.goals) || 0, Number(t.assists) || 0, Number(t.cleanSheets) || 0))
  );
  const maxVal = maxRaw <= 2 ? 2 : maxRaw <= 4 ? 4 : Math.ceil(maxRaw / 2) * 2;
  const tickValues = maxVal <= 2 ? [0, 1, 2] : [0, Math.round(maxVal / 2), maxVal];
  const baseY = padTop + plotH;

  const pts = trend.map((item, idx) => {
    const x = trend.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (trend.length - 1)) * plotW;
    const g = Number(item.goals) || 0;
    const a = Number(item.assists) || 0;
    const cs = Number(item.cleanSheets) || 0;
    const gy = baseY - (g / maxVal) * plotH;
    const ay = baseY - (a / maxVal) * plotH;
    const csy = baseY - (cs / maxVal) * plotH;
    return { x, g, a, cs, gy, ay, csy, ...item };
  });

  const goalPolyline = pts.map((p) => `${p.x.toFixed(1)},${p.gy.toFixed(1)}`).join(' ');
  const goalArea = `${pts[0].x.toFixed(1)},${baseY.toFixed(1)} ${goalPolyline} ${pts[pts.length - 1].x.toFixed(1)},${baseY.toFixed(1)}`;

  const assistPolyline = pts.map((p) => `${p.x.toFixed(1)},${p.ay.toFixed(1)}`).join(' ');
  const assistArea = `${pts[0].x.toFixed(1)},${baseY.toFixed(1)} ${assistPolyline} ${pts[pts.length - 1].x.toFixed(1)},${baseY.toFixed(1)}`;

  const csPolyline = pts.map((p) => `${p.x.toFixed(1)},${p.csy.toFixed(1)}`).join(' ');
  const csArea = `${pts[0].x.toFixed(1)},${baseY.toFixed(1)} ${csPolyline} ${pts[pts.length - 1].x.toFixed(1)},${baseY.toFixed(1)}`;

  const buildClusteredLabels = (p) => {
    const items = [
      { y: p.gy, text: `${p.g}G`, color: '#6ee7b7' },
      { y: p.ay, text: `${p.a}A`, color: '#7dd3fc' },
      { y: p.csy, text: `${p.cs}CS`, color: '#fcd34d' }
    ].sort((u, v) => u.y - v.y);

    const clusters = [];
    items.forEach((it) => {
      const last = clusters[clusters.length - 1];
      if (last && Math.abs(it.y - last.anchorY) < 16) {
        last.entries.push(it);
      } else {
        clusters.push({ anchorY: it.y, entries: [it] });
      }
    });

    return clusters.map((cl) => {
      const labelY = Math.max(12, cl.anchorY - 9);
      const spans = cl.entries
        .map((e, idx) =>
          (idx > 0 ? `<tspan fill="#71717a">/</tspan>` : '') +
          `<tspan fill="${e.color}">${e.text}</tspan>`
        )
        .join('');
      return `<text x="${p.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800">${spans}</text>`;
    }).join('');
  };

  return `
    <svg viewBox="0 0 ${width} ${height}" class="w-full h-44 overflow-visible">
      <defs>
        <linearGradient id="goalTrendGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#34d399" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#34d399" stop-opacity="0.02" />
        </linearGradient>
        <linearGradient id="assistTrendGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.24" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02" />
        </linearGradient>
        <linearGradient id="csTrendGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.24" />
          <stop offset="100%" stop-color="#fbbf24" stop-opacity="0.02" />
        </linearGradient>
      </defs>

      ${tickValues.map((tv) => {
        const ty = baseY - (tv / maxVal) * plotH;
        return `
          <line x1="${padLeft}" y1="${ty.toFixed(1)}" x2="${width - padRight}" y2="${ty.toFixed(1)}" stroke="rgba(255,255,255,${tv === 0 ? '0.14' : '0.07'})" ${tv === 0 ? '' : 'stroke-dasharray="3 3"'} />
          <text x="${padLeft - 8}" y="${(ty + 3).toFixed(1)}" text-anchor="end" fill="#71717a" font-size="9" font-weight="700">${tv}</text>
        `;
      }).join('')}

      ${pts.length > 1 ? `
        <polygon points="${csArea}" fill="url(#csTrendGrad)" />
        <polygon points="${assistArea}" fill="url(#assistTrendGrad)" />
        <polygon points="${goalArea}" fill="url(#goalTrendGrad)" />
        <polyline points="${csPolyline}" fill="none" stroke="#fbbf24" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />
        <polyline points="${assistPolyline}" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        <polyline points="${goalPolyline}" fill="none" stroke="#34d399" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      ` : ''}

      ${pts.map((p) => `
        <g>
          <title>${escapeHtml(p.fullWeekName || p.weekName)}: ${p.g} Goal, ${p.a} Assist, ${p.cs} Clean Sheet (${p.matches} Match)</title>
          <circle cx="${p.x.toFixed(1)}" cy="${p.csy.toFixed(1)}" r="4" fill="#fbbf24" stroke="#09090b" stroke-width="2" />
          <circle cx="${p.x.toFixed(1)}" cy="${p.ay.toFixed(1)}" r="4.2" fill="#38bdf8" stroke="#09090b" stroke-width="2" />
          <circle cx="${p.x.toFixed(1)}" cy="${p.gy.toFixed(1)}" r="4.5" fill="#34d399" stroke="#09090b" stroke-width="2" />
          ${buildClusteredLabels(p)}
          <text x="${p.x.toFixed(1)}" y="${height - 5}" text-anchor="middle" fill="#a1a1aa" font-size="9" font-weight="700">${escapeHtml(shortWeekTick(p.weekName, trend.length > 5 ? 9 : 13))}</text>
        </g>
      `).join('')}
    </svg>
  `;
}

function buildTrendSVG(trend) {
  if (!trend || trend.length === 0) {
    return `<div class="text-center py-6 text-xs text-zinc-500">Belum ada riwayat pertandingan selesai untuk menampilkan grafik tren.</div>`;
  }

  const width = 420;
  const height = 135;
  const padX = 34;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2 - 14;

  const minR = 5.0;
  const maxR = 10.0;

  const pts = trend.map((item, idx) => {
    const x = trend.length === 1 ? width / 2 : padX + (idx / (trend.length - 1)) * plotW;
    const clamped = Math.max(minR, Math.min(maxR, item.avgRating));
    const y = padY + plotH - ((clamped - minR) / (maxR - minR)) * plotH;
    return { x, y, ...item };
  });

  const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPoints = `${pts[0].x.toFixed(1)},${(padY + plotH).toFixed(1)} ${polyline} ${pts[pts.length - 1].x.toFixed(1)},${(padY + plotH).toFixed(1)}`;

  return `
    <svg viewBox="0 0 ${width} ${height}" class="w-full h-36 overflow-visible">
      <defs>
        <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ec4899" stop-opacity="0.38"/>
          <stop offset="100%" stop-color="#ec4899" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${[6, 7, 8, 9].map((val) => {
        const gy = padY + plotH - ((val - minR) / (maxR - minR)) * plotH;
        return `
          <line x1="${padX}" y1="${gy}" x2="${width - padX}" y2="${gy}" stroke="rgba(255,255,255,0.07)" stroke-dasharray="3 3" />
          <text x="${padX - 8}" y="${gy + 3}" text-anchor="end" fill="#71717a" font-size="9" font-weight="700">${val}.0</text>
        `;
      }).join('')}
      ${pts.length > 1 ? `<polygon points="${areaPoints}" fill="url(#trendGrad)" />` : ''}
      ${pts.length > 1 ? `<polyline points="${polyline}" fill="none" stroke="#ec4899" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${pts.map((p) => `
        <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${getRatingBadgeHex(p.avgRating)}" stroke="#09090b" stroke-width="2" />
        <text x="${p.x}" y="${p.y - 9}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">${formatRatingComma(p.avgRating)}</text>
        <text x="${p.x}" y="${height - 4}" text-anchor="middle" fill="#a1a1aa" font-size="9" font-weight="700">${escapeHtml(shortWeekTick(p.weekName, trend.length > 5 ? 9 : 13))}</text>
      `).join('')}
    </svg>
  `;
}

export function openPlayerProfileModal(playerId) {
  const stats = computePlayerCareerStats(playerId);
  if (!stats) return;
  store.activeProfilePlayerId = String(playerId);

  const p = stats.player;
  const activeWeek = getActiveWeek();
  const activeTeam = getPlayerTeamInWeek(activeWeek, p.id);
  const profilePhoto = getPlayerPhotoForTeam(p, activeTeam, activeWeek) || buildAvatarDataUri(p.name, activeTeam ? activeTeam.color : '#ec4899');
  const jerseyEntries = Object.entries(p.jerseyPhotos || {}).filter(([, url]) => typeof url === 'string' && url.trim());
  const presetByKey = new Map(JERSEY_COLOR_PRESETS.map((pr) => [pr.key, pr]));
  const ratingHex = getRatingBadgeHex(stats.avgRating || 6.0);
  const bodyEl = document.getElementById('player-profile-modal-body');
  if (!bodyEl) return;

  const recent = [...stats.recentMatches].reverse().slice(0, 8);

  const playedPositions = ['GK', 'DEF', 'MID', 'FWD'].filter((pos) => stats.posCounts && stats.posCounts[pos] > 0);
  const csBreakdownParts = ['GK', 'DEF', 'MID']
    .filter((pos) => stats.csByPos && stats.csByPos[pos] > 0)
    .map((pos) => `${pos}: ${stats.csByPos[pos]} CS`);

  bodyEl.innerHTML = `
    <!-- FIFA / Sofascore Styled Header Card -->
    <div class="fifa-card-bg rounded-2xl border border-pink-500/35 p-4 sm:p-5 relative overflow-hidden">
      <div class="flex flex-col sm:flex-row items-center sm:items-start gap-4">
        <div class="relative shrink-0">
          <img src="${profilePhoto}" alt="${escapeHtml(p.name)}" class="w-24 h-24 rounded-2xl object-cover border-2 shadow-xl" style="border-color:${activeTeam && activeTeam.color ? activeTeam.color : 'rgba(236,72,153,0.7)'};" />
          <span class="absolute -bottom-2 -right-2 px-2.5 py-0.5 rounded-full text-xs font-black text-white shadow-lg" style="background-color:${ratingHex};">
            ${stats.matches > 0 ? formatRatingComma(stats.avgRating) : '6,0'}
          </span>
        </div>

        <div class="flex-1 text-center sm:text-left min-w-0">
          <div class="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mb-1">
            ${(playedPositions.length > 0 ? playedPositions : [stats.primaryPos]).map((pos, idx) => `
              <span class="px-2 py-0.5 rounded-md ${idx === 0 ? 'bg-pink-500/20 border border-pink-500/40 text-pink-300' : 'bg-white/[0.06] border border-white/15 text-zinc-200'} text-[10px] font-black uppercase">${escapeHtml(pos)}</span>
            `).join('')}
            ${p.number ? `<span class="px-2 py-0.5 rounded-md bg-zinc-900 border border-white/10 text-[10px] font-black text-zinc-200">#${escapeHtml(p.number)}</span>` : ''}
            ${activeTeam ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/50 border border-white/15 text-[10px] font-black text-white"><span class="w-2 h-2 rounded-full" style="background-color:${activeTeam.color || '#ec4899'};"></span>${escapeHtml(activeTeam.name)}</span>` : ''}
            ${stats.motmCount > 0 ? `<span class="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-black text-amber-300"><i class="fa-solid fa-crown mr-1"></i>${stats.motmCount}x MOTM</span>` : ''}
          </div>
          <h4 class="text-xl font-black text-white truncate">${escapeHtml(p.name)}</h4>
          <p class="text-xs text-zinc-400 mt-0.5">Win Rate <strong class="text-emerald-400">${stats.winRate}%</strong> • Rating Tertinggi <strong class="text-amber-300">${stats.bestRating > 0 ? formatRatingComma(stats.bestRating) : '-'}</strong> • Total Poin <strong class="text-pink-400">${stats.points}</strong></p>
          ${jerseyEntries.length > 0 ? `
            <div class="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
              <span class="text-[9.5px] font-bold uppercase tracking-wider text-zinc-400">Koleksi Jersey:</span>
              ${jerseyEntries.map(([k, url]) => {
                const pr = presetByKey.get(k);
                const label = pr ? pr.label : k;
                const hex = pr ? pr.hex : '#ec4899';
                return `
                  <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/45 border border-white/10 text-[9.5px] font-bold text-zinc-200" title="Jersey ${escapeHtml(label)}">
                    <img src="${url}" alt="${escapeHtml(label)}" class="w-4 h-4 rounded-full object-cover border" style="border-color:${hex};" />
                    <span>${escapeHtml(label)}</span>
                  </span>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      </div>

      <!-- KPI Grid -->
      <div class="grid grid-cols-4 sm:grid-cols-8 gap-2 mt-4 pt-4 border-t border-white/10 text-center">
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-white">${stats.matches}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">Main</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-emerald-400">${stats.wins}-${stats.draws}-${stats.losses}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">M-S-K</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-emerald-300">${stats.goals}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">Goal</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-sky-400">${stats.assists}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">Assist</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-teal-300">${stats.cleanSheets}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">CS</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-amber-300">${stats.motmCount}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">MOTM</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-yellow-400">${stats.yellowCards}/${stats.redCards}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">KK/KM</div>
        </div>
        <div class="rounded-xl bg-black/40 p-2">
          <div class="text-sm font-black text-pink-400">${stats.points}</div>
          <div class="text-[9px] font-bold uppercase text-zinc-400">Poin</div>
        </div>
      </div>

      ${(stats.gkMatches > 0 || csBreakdownParts.length > 0) ? `
        <div class="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          ${stats.gkMatches > 0 ? `
            <div class="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30">
              <span class="font-black text-cyan-300"><i class="fa-solid fa-hand mr-1"></i>Kiper (${stats.gkMatches} Laga GK):</span>
              <span class="font-extrabold text-rose-300">Kebobolan ${stats.gkConceded}</span>
              <span class="text-zinc-500">•</span>
              <span class="font-bold text-amber-300">${stats.gkAvgConceded.toFixed(2).replace('.', ',')}/Match</span>
              <span class="text-zinc-500">•</span>
              <span class="font-extrabold text-emerald-300">${stats.gkCleanSheets} CS GK</span>
            </div>
          ` : ''}
          ${csBreakdownParts.length > 0 ? `
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-500/10 border border-teal-400/25 text-teal-200 font-bold">
              <i class="fa-solid fa-shield text-teal-400"></i>
              <span>Rincian CS: ${escapeHtml(csBreakdownParts.join(' • '))}</span>
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>

    <!-- Rating Trend Chart -->
    <div class="bg-kpr-elevated/70 rounded-2xl border border-kpr-border p-4">
      <div class="flex items-center justify-between mb-2">
        <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
          <i class="fa-solid fa-chart-line text-pink-500"></i>
          <span>Tren Rata-Rata Rating Per Pekan</span>
        </h5>
        <span class="text-[10px] text-zinc-500">${stats.weeklyTrend.length} pekan tercatat</span>
      </div>
      ${buildTrendSVG(stats.weeklyTrend)}
    </div>

    <!-- Weekly Goal, Assist & Clean Sheet Trend Line Chart -->
    <div class="bg-kpr-elevated/70 rounded-2xl border border-kpr-border p-4">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
          <i class="fa-solid fa-chart-line text-emerald-400"></i>
          <span>Tren Goal, Assist &amp; Clean Sheet Per Pekan</span>
        </h5>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold">
          <span class="flex items-center gap-1.5 text-emerald-300">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block"></span>
            Goal (${stats.goals})
          </span>
          <span class="flex items-center gap-1.5 text-sky-300">
            <span class="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block"></span>
            Assist (${stats.assists})
          </span>
          <span class="flex items-center gap-1.5 text-amber-300">
            <span class="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block"></span>
            Clean Sheet (${stats.cleanSheets})
          </span>
        </div>
      </div>
      ${buildGoalAssistCleanSheetTrendSVG(stats.weeklyTrend)}
    </div>

    <!-- Rincian Formasi, Clean Sheet & Kebobolan Kiper Per Pekan -->
    ${stats.weeklyTrend.length > 0 ? `
      <div class="bg-kpr-elevated/60 rounded-2xl border border-kpr-border p-4 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
            <i class="fa-solid fa-layer-group text-cyan-400"></i>
            <span>Rekap Formasi, CS &amp; Kebobolan Per Pekan</span>
          </h5>
          <span class="text-[10px] text-zinc-500">Sesuai posisi bermain tiap pekan</span>
        </div>
        <div class="space-y-1.5">
          ${[...stats.weeklyTrend].reverse().map((wt) => {
            const weekRoles = ['GK', 'DEF', 'MID', 'FWD'].filter((pos) => wt.posCounts && wt.posCounts[pos] > 0);
            const posLabel = weekRoles.length > 0 ? weekRoles.join('/') : (wt.weekPos || 'MID');
            return `
              <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 border border-white/[0.06] text-xs">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="px-2 py-0.5 rounded-md ${posLabel.includes('GK') ? 'bg-cyan-500/20 border border-cyan-400/35 text-cyan-300' : 'bg-white/[0.06] border border-white/10 text-zinc-200'} text-[10px] font-black shrink-0">${escapeHtml(posLabel)}</span>
                  <div class="min-w-0">
                    <div class="font-bold text-white truncate">${escapeHtml(wt.fullWeekName || wt.weekName)}</div>
                    <div class="text-[10px] text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>${wt.matches} Match</span>
                      <span class="text-emerald-300 font-bold">${wt.goals}G</span>
                      <span class="text-sky-300 font-bold">${wt.assists}A</span>
                      <span class="text-teal-300 font-bold">${wt.cleanSheets} CS</span>
                      ${wt.gkMatches > 0 ? `<span class="text-rose-300 font-extrabold">• Kebobolan GK: ${wt.gkConceded} (${wt.gkMatches}L)</span>` : ''}
                    </div>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-full text-[11px] font-black text-white shrink-0 tabular-nums" style="background-color:${getRatingBadgeHex(wt.avgRating)};">${formatRatingComma(wt.avgRating)}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : ''}

    <!-- Rekor Goal ke Gawang Kiper Lawan -->
    ${stats.goalsVsGk && stats.goalsVsGk.length > 0 ? `
      <div class="bg-kpr-elevated/60 rounded-2xl border border-kpr-border p-4 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
            <i class="fa-solid fa-bullseye text-rose-400"></i>
            <span>Rekor Goal ke Gawang Kiper Lawan</span>
          </h5>
          <span class="text-[10px] text-zinc-500">Total ${stats.goalsVsGk.reduce((sum, g) => sum + g.goals, 0)} goal tercatat</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${stats.goalsVsGk.map((g) => `
            <button type="button" onclick="openPlayerProfileModal('${escapeHtml(g.gkId)}')" class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/[0.06] hover:border-cyan-400/35 text-xs text-left transition">
              <div class="flex items-center gap-2 min-w-0">
                <span class="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-[9.5px] font-black text-cyan-300 shrink-0">GK</span>
                <div class="min-w-0">
                  <div class="font-bold text-white truncate">${escapeHtml(g.gkName)}</div>
                  <div class="text-[10px] text-zinc-400">${g.matches} laga cetak goal</div>
                </div>
              </div>
              <span class="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-300 font-black text-xs shrink-0 tabular-nums">${g.goals} Goal</span>
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <!-- Rekor Assist ke Pemain & Menerima Assist Dari -->
    ${((stats.assistsTo && stats.assistsTo.length > 0) || (stats.assistedBy && stats.assistedBy.length > 0) || stats.assists > 0 || stats.goals > 0) ? (() => {
      const showAssistsTo = stats.assistsTo.length > 0 || stats.assists > 0;
      const showAssistedBy = stats.assistedBy.length > 0 || stats.goals > 0;
      const gridColsCls = showAssistsTo && showAssistedBy ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1';
      return `
      <div class="grid ${gridColsCls} gap-3">
        ${showAssistsTo ? `
          <div class="bg-kpr-elevated/60 rounded-2xl border border-kpr-border p-4 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <i class="fa-solid fa-shoe-prints text-sky-400"></i>
                  <span>Memberi Assist Ke</span>
                </h5>
                <p class="text-[10px] text-zinc-500 mt-0.5">Rekor umpan berbuah goal untuk rekan setim</p>
              </div>
              <span class="text-[10px] font-bold text-sky-300 shrink-0">${stats.assists} Total Assist</span>
            </div>
            ${stats.assistsTo.length > 0 ? `
              <div class="space-y-1.5">
                ${stats.assistsTo.map((item) => `
                  <button type="button" onclick="openPlayerProfileModal('${escapeHtml(item.playerId)}')" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/[0.06] hover:border-sky-400/35 text-xs text-left transition">
                    <div class="min-w-0">
                      <div class="font-bold text-white truncate">${escapeHtml(item.name)}</div>
                      <div class="text-[10px] text-zinc-400">Cetak ${item.count} goal dari umpannya</div>
                    </div>
                    <span class="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 font-black text-[11px] shrink-0 tabular-nums">${item.count} Assist</span>
                  </button>
                `).join('')}
              </div>
            ` : `
              <div class="text-[11px] text-zinc-500 py-1">Belum ada rincian penerima assist tercatat (gunakan panel Goal + Pemberi Assist di Match Center).</div>
            `}
          </div>
        ` : ''}

        ${showAssistedBy ? (() => {
          const assistedTotal = stats.assistedBy.reduce((sum, x) => sum + x.count, 0);
          const soloGoals = Math.max(0, stats.goals - assistedTotal);
          return `
          <div class="bg-kpr-elevated/60 rounded-2xl border border-kpr-border p-4 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <i class="fa-solid fa-handshake-angle text-emerald-400"></i>
                  <span>Goal Dari Umpan</span>
                </h5>
                <p class="text-[10px] text-zinc-500 mt-0.5">Rekor pemberi assist saat pemain ini mencetak goal</p>
              </div>
              <span class="text-[10px] font-bold text-emerald-300 shrink-0">${stats.goals} Total Goal</span>
            </div>
            ${stats.assistedBy.length > 0 ? `
              <div class="space-y-1.5">
                ${stats.assistedBy.map((item) => `
                  <button type="button" onclick="openPlayerProfileModal('${escapeHtml(item.playerId)}')" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/[0.06] hover:border-emerald-400/35 text-xs text-left transition">
                    <div class="min-w-0">
                      <div class="font-bold text-white truncate">${escapeHtml(item.name)}</div>
                      <div class="text-[10px] text-zinc-400">Memberi umpan untuk ${item.count} goal</div>
                    </div>
                    <span class="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-black text-[11px] shrink-0 tabular-nums">${item.count} Goal</span>
                  </button>
                `).join('')}
                ${soloGoals > 0 ? `<div class="text-[10px] text-zinc-500 px-1 pt-0.5">+ ${soloGoals} goal lainnya tanpa catatan umpan / solo goal</div>` : ''}
              </div>
            ` : `
              <div class="text-[11px] text-zinc-500 py-1">Belum ada rincian pemberi assist tercatat (gunakan panel Goal + Pemberi Assist di Match Center).</div>
            `}
          </div>
        `;
        })() : ''}
      </div>
    `;
    })() : ''}

    <!-- Recent Matches -->
    <div class="bg-kpr-elevated/50 rounded-2xl border border-kpr-border p-4 space-y-2">
      <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
        <i class="fa-solid fa-clock-rotate-left text-emerald-400"></i>
        <span>Riwayat Pertandingan Terakhir</span>
      </h5>
      ${recent.length === 0 ? `
        <div class="text-xs text-zinc-500 py-3 text-center">Belum ada catatan pertandingan selesai.</div>
      ` : `
        <div class="space-y-1.5 max-h-44 overflow-y-auto pr-1">
          ${recent.map((rm) => `
            <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 border border-white/5 text-xs">
              <div class="min-w-0">
                <div class="font-bold text-white truncate">
                  ${escapeHtml(rm.teamName)} <span class="text-pink-400 font-black mx-1">${escapeHtml(rm.scoreLabel)}</span> ${escapeHtml(rm.oppName)}
                </div>
                <div class="text-[10px] text-zinc-400">${escapeHtml(rm.weekName)} • ${escapeHtml(rm.matchLabel)} • ${escapeHtml(rm.pos)}${rm.goals ? ` • ${rm.goals}G` : ''}${rm.assists ? ` • ${rm.assists}A` : ''}${rm.cleanSheet ? ` • CS` : ''}${rm.pos === 'GK' && rm.conceded !== null ? ` • Kebobolan ${rm.conceded}` : ''}</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${rm.isMotm ? `<span class="text-amber-400 text-xs" title="MOTM"><i class="fa-solid fa-crown"></i></span>` : ''}
                <span class="px-2 py-0.5 rounded-full text-[11px] font-black text-white" style="background-color:${getRatingBadgeHex(rm.rating)};">${formatRatingComma(rm.rating)}</span>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;

  bodyEl.scrollTop = 0;
  openModal('modal-player-profile');
  bodyEl.scrollTop = 0;
  requestAnimationFrame(() => {
    bodyEl.scrollTop = 0;
  });
}
