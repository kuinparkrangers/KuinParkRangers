// =========================================================
// KARTU PROFIL DETAIL PEMAIN (CAREER STATS & TREND CHART)
// =========================================================

import { store } from './state.js';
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

function buildGoalAssistTrendSVG(trend) {
  if (!trend || trend.length === 0) {
    return `<div class="text-center py-6 text-xs text-zinc-500">Belum ada riwayat pertandingan selesai untuk menampilkan grafik Goal &amp; Assist.</div>`;
  }

  const width = 440;
  const height = 158;
  const padLeft = 30;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxRaw = Math.max(
    1,
    ...trend.map((t) => Math.max(Number(t.goals) || 0, Number(t.assists) || 0))
  );
  const maxVal = maxRaw <= 2 ? 2 : maxRaw <= 4 ? 4 : Math.ceil(maxRaw / 2) * 2;
  const tickValues = maxVal <= 2 ? [0, 1, 2] : [0, Math.round(maxVal / 2), maxVal];

  const groupSlotW = plotW / trend.length;
  const barW = Math.min(20, Math.max(10, groupSlotW * 0.28));
  const barGap = Math.min(6, Math.max(3, barW * 0.25));

  return `
    <svg viewBox="0 0 ${width} ${height}" class="w-full h-40 overflow-visible">
      <defs>
        <linearGradient id="goalBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#34d399" />
          <stop offset="100%" stop-color="#059669" />
        </linearGradient>
        <linearGradient id="assistBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#38bdf8" />
          <stop offset="100%" stop-color="#0284c7" />
        </linearGradient>
      </defs>

      ${tickValues.map((tv) => {
        const gy = padTop + plotH - (tv / maxVal) * plotH;
        return `
          <line x1="${padLeft}" y1="${gy}" x2="${width - padRight}" y2="${gy}" stroke="rgba(255,255,255,${tv === 0 ? '0.14' : '0.07'})" ${tv === 0 ? '' : 'stroke-dasharray="3 3"'} />
          <text x="${padLeft - 7}" y="${gy + 3}" text-anchor="end" fill="#71717a" font-size="9" font-weight="700">${tv}</text>
        `;
      }).join('')}

      ${trend.map((item, idx) => {
        const g = Number(item.goals) || 0;
        const a = Number(item.assists) || 0;
        const centerX = padLeft + groupSlotW * (idx + 0.5);
        const gx = centerX - barW - barGap / 2;
        const ax = centerX + barGap / 2;

        const gH = g > 0 ? Math.max(6, (g / maxVal) * plotH) : 3;
        const aH = a > 0 ? Math.max(6, (a / maxVal) * plotH) : 3;
        const gy = padTop + plotH - gH;
        const ay = padTop + plotH - aH;

        return `
          <g>
            <title>${escapeHtml(item.fullWeekName || item.weekName)}: ${g} Goal, ${a} Assist (${item.matches} Match)</title>
            <rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${barW.toFixed(1)}" height="${gH.toFixed(1)}" rx="4" fill="${g > 0 ? 'url(#goalBarGrad)' : 'rgba(52,211,153,0.18)'}" />
            <text x="${(gx + barW / 2).toFixed(1)}" y="${(gy - 5).toFixed(1)}" text-anchor="middle" fill="${g > 0 ? '#6ee7b7' : '#52525b'}" font-size="9.5" font-weight="800">${g}</text>

            <rect x="${ax.toFixed(1)}" y="${ay.toFixed(1)}" width="${barW.toFixed(1)}" height="${aH.toFixed(1)}" rx="4" fill="${a > 0 ? 'url(#assistBarGrad)' : 'rgba(56,189,248,0.18)'}" />
            <text x="${(ax + barW / 2).toFixed(1)}" y="${(ay - 5).toFixed(1)}" text-anchor="middle" fill="${a > 0 ? '#7dd3fc' : '#52525b'}" font-size="9.5" font-weight="800">${a}</text>

            <text x="${centerX.toFixed(1)}" y="${height - 6}" text-anchor="middle" fill="#a1a1aa" font-size="9" font-weight="700">${escapeHtml(shortWeekTick(item.weekName, trend.length > 5 ? 9 : 13))}</text>
          </g>
        `;
      }).join('')}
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
  const ratingHex = getRatingBadgeHex(stats.avgRating || 6.0);
  const bodyEl = document.getElementById('player-profile-modal-body');
  if (!bodyEl) return;

  const recent = [...stats.recentMatches].reverse().slice(0, 8);

  bodyEl.innerHTML = `
    <!-- FIFA / Sofascore Styled Header Card -->
    <div class="fifa-card-bg rounded-2xl border border-pink-500/35 p-4 sm:p-5 relative overflow-hidden">
      <div class="flex flex-col sm:flex-row items-center sm:items-start gap-4">
        <div class="relative shrink-0">
          <img src="${p.photo || buildAvatarDataUri(p.name)}" alt="${escapeHtml(p.name)}" class="w-24 h-24 rounded-2xl object-cover border-2 border-pink-500/70 shadow-xl" />
          <span class="absolute -bottom-2 -right-2 px-2.5 py-0.5 rounded-full text-xs font-black text-white shadow-lg" style="background-color:${ratingHex};">
            ${stats.matches > 0 ? formatRatingComma(stats.avgRating) : '6,0'}
          </span>
        </div>

        <div class="flex-1 text-center sm:text-left min-w-0">
          <div class="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mb-1">
            <span class="px-2 py-0.5 rounded-md bg-pink-500/20 border border-pink-500/40 text-[10px] font-black text-pink-300 uppercase">${escapeHtml(stats.primaryPos)}</span>
            ${p.number ? `<span class="px-2 py-0.5 rounded-md bg-zinc-900 border border-white/10 text-[10px] font-black text-zinc-200">#${escapeHtml(p.number)}</span>` : ''}
            ${stats.motmCount > 0 ? `<span class="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-black text-amber-300"><i class="fa-solid fa-crown mr-1"></i>${stats.motmCount}x MOTM</span>` : ''}
          </div>
          <h4 class="text-xl font-black text-white truncate">${escapeHtml(p.name)}</h4>
          <p class="text-xs text-zinc-400 mt-0.5">Win Rate <strong class="text-emerald-400">${stats.winRate}%</strong> • Rating Tertinggi <strong class="text-amber-300">${stats.bestRating > 0 ? formatRatingComma(stats.bestRating) : '-'}</strong> • Total Poin <strong class="text-pink-400">${stats.points}</strong></p>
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
          <div class="text-[9px] font-bold uppercase text-zinc-400">Gol</div>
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

    <!-- Weekly Goal & Assist Chart -->
    <div class="bg-kpr-elevated/70 rounded-2xl border border-kpr-border p-4">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h5 class="text-xs font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
          <i class="fa-solid fa-chart-column text-emerald-400"></i>
          <span>Grafik Goal &amp; Assist Per Pekan</span>
        </h5>
        <div class="flex items-center gap-3 text-[10px] font-bold">
          <span class="flex items-center gap-1.5 text-emerald-300">
            <span class="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block"></span>
            Goal (${stats.goals})
          </span>
          <span class="flex items-center gap-1.5 text-sky-300">
            <span class="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block"></span>
            Assist (${stats.assists})
          </span>
        </div>
      </div>
      ${buildGoalAssistTrendSVG(stats.weeklyTrend)}
    </div>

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
                <div class="text-[10px] text-zinc-400">${escapeHtml(rm.weekName)} • ${escapeHtml(rm.matchLabel)} • ${rm.pos}${rm.goals ? ` • ${rm.goals}G` : ''}${rm.assists ? ` • ${rm.assists}A` : ''}</div>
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

  openModal('modal-player-profile');
}
