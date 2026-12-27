// =========================================================
// HIGH-RES PNG POSTER EXPORTER (ALL TEMPLATES + PLAYER CARD)
// =========================================================

import {
  store,
  getActiveWeek,
  getPlayerById,
  getTeamById,
  getPlayerPhotoForTeam,
  getMasterJerseyForTeam,
  detectJerseyColorKey
} from './state.js';
import {
  isGoogleAppsScriptEnv,
  runGasMethod,
  getBackendApiUrl,
  isGasExecUrl,
  saveState,
  publishSlidesToMakeWebhook
} from './backend.js';
import {
  buildRsvpLineupWhatsAppText,
  buildRecapWhatsAppText,
  buildFinanceWhatsAppText
} from './whatsappShare.js';
import {
  evaluateMatchRatingsAndMOTM,
  computeStandings,
  computePlayersStats,
  computeGoalkeeperStats,
  computeWeekLeaders,
  computePlayerCareerStats
} from './rating.js';
import { getMatchWeekFilteredStats } from './tabs/match.js';
import { renderInfografisTab } from './tabs/infografis.js';
import {
  calcWeekFinanceSummary,
  calcTotalClubBalance,
  getAllWeeklyFinanceRows
} from './tabs/finance.js';
import { canAccessFinance } from './auth.js';
import {
  getSoccerBallSVG,
  getOwnGoalBallSVG,
  getAdidasBootSVG,
  getKeeperGloveSVG,
  buildAvatarDataUri,
  getTeamInitials,
  formatRatingComma,
  formatRupiah,
  getRatingBadgeHex,
  openModal,
  closeModal,
  showToast,
  resolveRecapScopeWeeks
} from './utils.js';

let cachedVectorIcons = null;
let lastPreviewPoster = null;

function svgToImage(svgMarkup) {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svgMarkup);
  });
}

function loadStaticAssetImg(src) {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

async function getVectorIconImages() {
  if (cachedVectorIcons) return cachedVectorIcons;
  const [ball, boot, glove, og] = await Promise.all([
    loadStaticAssetImg('./assets/icon-ball.png?v=2.71'),
    loadStaticAssetImg('./assets/icon-boot.png?v=2.71'),
    svgToImage(getKeeperGloveSVG(48)),
    svgToImage(getOwnGoalBallSVG(48))
  ]);
  cachedVectorIcons = { ball, boot, glove, og };
  return cachedVectorIcons;
}

export async function preloadImagesForCanvas(urls) {
  const resolvedMap = {};
  const externalUrls = [];

  (urls || []).forEach((u) => {
    if (!u || typeof u !== 'string') return;
    if (u.startsWith('data:image/')) {
      resolvedMap[u] = u;
    } else if (!externalUrls.includes(u)) {
      externalUrls.push(u);
    }
  });

  if (externalUrls.length === 0) return resolvedMap;

  try {
    if (isGoogleAppsScriptEnv()) {
      const gasRes = await runGasMethod('apiGetImagesBase64Batch', externalUrls);
      if (gasRes && gasRes.ok && gasRes.images) Object.assign(resolvedMap, gasRes.images);
    } else {
      const apiUrl = getBackendApiUrl();
      if (apiUrl && isGasExecUrl(apiUrl)) {
        const resp = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'imagesBase64Batch', urls: externalUrls })
        });
        if (resp.ok) {
          const json = await resp.json();
          if (json && json.ok && json.images) Object.assign(resolvedMap, json.images);
        }
      }
    }
  } catch (err) {}

  const remaining = externalUrls.filter((u) => !resolvedMap[u]);
  await Promise.all(
    remaining.map(async (src) => {
      try {
        const resp = await fetch(src, { mode: 'cors', credentials: 'omit' });
        if (resp.ok) {
          const blob = await resp.blob();
          const b64 = await new Promise((res) => {
            const reader = new FileReader();
            reader.onloadend = () => res(reader.result);
            reader.onerror = () => res(null);
            reader.readAsDataURL(blob);
          });
          if (b64) {
            resolvedMap[src] = b64;
            return;
          }
        }
      } catch (err) {}
    })
  );

  return resolvedMap;
}

function makeCanvasHelpers(ctx, preloadedMap, vectorIcons = {}) {
  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const loadImgSafe = async (src, fallbackSrc) => {
    const resolvedDataUrl =
      src && preloadedMap[src]
        ? preloadedMap[src]
        : src && src.startsWith('data:image/')
        ? src
        : null;
    const finalSrc = resolvedDataUrl || fallbackSrc;
    if (!finalSrc) return null;

    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => {
        if (fallbackSrc && finalSrc !== fallbackSrc) {
          const fb = new Image();
          fb.onload = () => resolve(fb);
          fb.onerror = () => resolve(null);
          fb.src = fallbackSrc;
        } else {
          resolve(null);
        }
      };
      im.src = finalSrc;
    });
  };

  const drawIconBadge = (img, cx, cy, r, strokeColor = '#d4d4d8', imgScale = 0.78) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();

    if (img) {
      const sz = r * 2 * imgScale;
      ctx.drawImage(img, cx - sz / 2, cy - sz / 2, sz, sz);
    }
    ctx.restore();
  };

  const drawSoccerBall = (cx, cy, r) => {
    if (vectorIcons && vectorIcons.ball) {
      drawIconBadge(vectorIcons.ball, cx, cy, r, '#d4d4d8', 0.84);
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#18181b';
    ctx.stroke();
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const px = cx + Math.cos(ang) * (r * 0.42);
      const py = cy + Math.sin(ang) * (r * 0.42);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const drawAdidasBoot = (cx, cy, r) => {
    if (vectorIcons && vectorIcons.boot) {
      drawIconBadge(vectorIcons.boot, cx, cy, r, '#d4d4d8', 0.84);
      return;
    }
    drawIconBadge(null, cx, cy, r, '#d4d4d8');
  };

  const drawGlove = (cx, cy, r) => {
    if (vectorIcons && vectorIcons.glove) {
      drawIconBadge(vectorIcons.glove, cx, cy, r, '#10b981', 0.8);
      return;
    }
    drawIconBadge(null, cx, cy, r, '#10b981');
  };

  const drawOwnGoalBall = (cx, cy, r) => {
    if (vectorIcons && vectorIcons.og) {
      drawIconBadge(vectorIcons.og, cx, cy, r, '#fca5a5', 0.84);
      return;
    }
    drawIconBadge(null, cx, cy, r, '#ef4444');
  };

  const drawEventIcon = (type, cx, cy, r) => {
    if (type === 'goal') drawSoccerBall(cx, cy, r);
    else if (type === 'assist') drawAdidasBoot(cx, cy, r);
    else if (type === 'og') drawOwnGoalBall(cx, cy, r);
    else if (type === 'glove') drawGlove(cx, cy, r);
  };

  const wrapTextLines = (text, maxWidth, maxLines = 2) => {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    words.forEach((word) => {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) current = test;
      else {
        if (current) lines.push(current);
        current = word;
      }
    });
    if (current) lines.push(current);
    return lines.slice(0, maxLines);
  };

  return {
    roundRect,
    loadImgSafe,
    drawSoccerBall,
    drawAdidasBoot,
    drawGlove,
    drawOwnGoalBall,
    drawEventIcon,
    wrapTextLines
  };
}

function triggerDownloadCanvas(canvas, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

const INSTAGRAM_RATIO_PRESETS = {
  ig_post: { w: 1080, h: 1350, label: 'IG Post 4:5', slug: 'IG_Post_4x5' },
  ig_square: { w: 1080, h: 1080, label: 'IG Square 1:1', slug: 'IG_Square_1x1' },
  square: { w: 1080, h: 1080, label: 'IG Square 1:1', slug: 'IG_Square_1x1' },
  ig_story: { w: 1080, h: 1920, label: 'IG Story 9:16', slug: 'IG_Story_9x16' },
  story: { w: 1080, h: 1920, label: 'IG Story 9:16', slug: 'IG_Story_9x16' }
};

function fitCanvasToPresetRatio(rawCanvas, ratioKey) {
  const preset = INSTAGRAM_RATIO_PRESETS[ratioKey];
  if (!preset || !rawCanvas) return rawCanvas;
  if (rawCanvas.width === preset.w && rawCanvas.height === preset.h) return rawCanvas;

  const out = document.createElement('canvas');
  out.width = preset.w;
  out.height = preset.h;
  const ctx = out.getContext('2d');

  // Latar belakang stadion gelap gradasi KPR agar menyatu mulus tanpa tepi hitam kasar
  const bg = ctx.createLinearGradient(0, 0, 0, preset.h);
  bg.addColorStop(0, '#140c14');
  bg.addColorStop(0.5, '#0b0b0f');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, preset.w, preset.h);

  const glowTop = ctx.createRadialGradient(preset.w * 0.85, preset.h * 0.08, 20, preset.w * 0.85, preset.h * 0.08, preset.w * 0.65);
  glowTop.addColorStop(0, 'rgba(236,72,153,0.14)');
  glowTop.addColorStop(1, 'rgba(236,72,153,0)');
  ctx.fillStyle = glowTop;
  ctx.fillRect(0, 0, preset.w, preset.h);

  const pad = 0;
  const availW = preset.w - pad * 2;
  const availH = preset.h - pad * 2;
  const scale = Math.min(availW / rawCanvas.width, availH / rawCanvas.height);
  const drawW = Math.round(rawCanvas.width * scale);
  const drawH = Math.round(rawCanvas.height * scale);
  const dx = Math.round((preset.w - drawW) / 2);
  const dy = Math.round((preset.h - drawH) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rawCanvas, dx, dy, drawW, drawH);
  return out;
}

export function setSquadPngRatio(ratio) {
  store.squadPngRatio = ratio || 'auto';
  const sel = document.getElementById('squad-png-ratio-select');
  if (sel && sel.value !== store.squadPngRatio) sel.value = store.squadPngRatio;
}

async function renderCurrentStatisticPoster() {
  const tpl = store.infografisTemplate;
  let result;
  if (tpl === 'motm') result = await renderMotmPosterCanvas();
  else if (tpl === 'matchday') result = await renderMatchdayPosterCanvas();
  else if (tpl === 'standings') result = await renderStandingsPosterCanvas();
  else result = await renderPitchOrTotwCanvas();

  if (result && result.canvas) {
    const preset = INSTAGRAM_RATIO_PRESETS[store.infografisRatio];
    if (preset) {
      result.canvas = fitCanvasToPresetRatio(result.canvas, store.infografisRatio);
      if (result.filename) {
        result.filename = result.filename.replace(/\.png$/i, `_${preset.slug}.png`);
      }
    }
  }
  return result;
}

export async function downloadInfografisPNG() {
  const dlBtn = document.getElementById('btn-download-infografis-png');
  const originalBtnHtml = dlBtn ? dlBtn.innerHTML : '';
  if (dlBtn) {
    dlBtn.disabled = true;
    dlBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }

  try {
    const result = await renderCurrentStatisticPoster();
    if (!result || !result.canvas) return;
    triggerDownloadCanvas(result.canvas, result.filename);
    showToast('Poster Statistic PNG berhasil diunduh!');
  } finally {
    if (dlBtn) {
      dlBtn.disabled = false;
      dlBtn.innerHTML = originalBtnHtml;
    }
  }
}

function openSharePreviewFallback(canvas, blob, file, filename, caption) {
  lastPreviewPoster = {
    canvas,
    blob,
    file,
    filename,
    caption
  };
  const imgEl = document.getElementById('png-preview-modal-img');
  const metaEl = document.getElementById('png-preview-modal-meta');
  if (imgEl && canvas) imgEl.src = canvas.toDataURL('image/png', 1.0);
  if (metaEl && canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const orient = h >= w ? 'POTRAIT' : 'LANDSCAPE';
    metaEl.textContent = `${orient} • ${w} × ${h} px`;
  }
  openModal('modal-png-preview');
}

async function copyImageAndCaptionFallback(blob, caption) {
  let copiedImage = false;
  let copiedCaption = false;
  try {
    if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      copiedImage = true;
    }
  } catch (err) {
    copiedImage = false;
  }
  if (!copiedImage) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(caption);
        copiedCaption = true;
      }
    } catch (err) {
      copiedCaption = false;
    }
  }
  return { copiedImage, copiedCaption };
}

async function shareCanvasPosterToWhatsApp(canvas, filename, caption) {
  const blob = await canvasToPngBlob(canvas);
  if (!blob) {
    showToast('Gagal mengonversi poster menjadi gambar PNG.', 'error');
    return;
  }

  const finalCaption = (caption || 'KUIN PARK RANGERS — Update Terbaru').trim();
  const file = new File([blob], filename, { type: 'image/png' });

  // 1. Mobile / Browser dengan Web Share API Level 2 (langsung share gambar + keterangan ke WhatsApp)
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'KUIN PARK RANGERS',
        text: finalCaption
      });
      showToast('Gambar & teks keterangan diteruskan ke WhatsApp!');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      // Jika user gesture habis saat render (NotAllowedError di Safari), buka modal Preview agar 1-tap share langsung jalan
      if (err && err.name === 'NotAllowedError') {
        openSharePreviewFallback(canvas, blob, file, filename, finalCaption);
        showToast('Poster siap! Ketuk ikon WhatsApp / Share pada preview untuk langsung membagikan.', 'info');
        return;
      }
    }
  }

  // 2. Fallback Desktop (tanpa auto-download): Salin PNG ke Clipboard + Buka WhatsApp Forward dengan teks keterangan
  const { copiedImage } = await copyImageAndCaptionFallback(blob, finalCaption);
  const waForwardUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(finalCaption)}`;
  window.open(waForwardUrl, '_blank', 'noopener');

  showToast(
    copiedImage
      ? 'WhatsApp terbuka dengan keterangan! Gambar tersalin ke clipboard (tekan ⌘+V / Ctrl+V di chat).'
      : 'WhatsApp terbuka dengan keterangan! Gunakan Preview jika ingin menyalin atau mengunduh gambar.',
    'success'
  );
}

async function shareCanvasToSocialMedia(canvas, filename, caption) {
  const blob = await canvasToPngBlob(canvas);
  if (!blob) {
    showToast('Gagal mengonversi poster menjadi gambar PNG.', 'error');
    return;
  }

  const finalCaption = (caption || 'KUIN PARK RANGERS — Statistic Terbaru #KuinParkRangers').trim();
  const file = new File([blob], filename, { type: 'image/png' });

  // 1. Mobile / Browser dengan Web Share API Level 2 (Share Sheet: IG, TikTok, FB, X, Threads, WA, dll.)
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'KUIN PARK RANGERS',
        text: finalCaption
      });
      showToast('Poster & caption berhasil dibagikan ke sosial media!');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (err && err.name === 'NotAllowedError') {
        openSharePreviewFallback(canvas, blob, file, filename, finalCaption);
        showToast('Poster siap! Ketuk ikon Share / WhatsApp pada preview untuk langsung membagikan.', 'info');
        return;
      }
    }
  }

  // 2. Fallback Desktop (tanpa auto-download): Salin PNG / caption ke Clipboard + tampilkan preview siap bagikan
  const { copiedImage, copiedCaption } = await copyImageAndCaptionFallback(blob, finalCaption);
  openSharePreviewFallback(canvas, blob, file, filename, finalCaption);
  showToast(
    copiedImage
      ? 'Gambar tersalin ke clipboard! Siap di-paste ke IG, TikTok, FB, X, atau WA.'
      : copiedCaption
      ? 'Caption disalin ke clipboard! Siap dibagikan beserta gambar dari preview.'
      : 'Preview poster siap dibagikan beserta keterangannya.',
    'success'
  );
}

export async function previewStatisticPNG() {
  const btn = document.getElementById('btn-preview-statistic-png');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const result = await renderCurrentStatisticPoster();
    if (!result || !result.canvas) return;
    lastPreviewPoster = {
      canvas: result.canvas,
      filename: result.filename,
      caption: result.caption || 'KUIN PARK RANGERS — Statistic Terbaru'
    };
    const imgEl = document.getElementById('png-preview-modal-img');
    const metaEl = document.getElementById('png-preview-modal-meta');
    if (imgEl) imgEl.src = result.canvas.toDataURL('image/png', 1.0);
    if (metaEl) {
      const w = result.canvas.width;
      const h = result.canvas.height;
      const orient = h >= w ? 'POTRAIT' : 'LANDSCAPE';
      metaEl.textContent = `${orient} • ${w} × ${h} px`;
    }
    openModal('modal-png-preview');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function shareStatisticToWA() {
  const waBtn = document.getElementById('btn-share-statistic-wa');
  const originalHtml = waBtn ? waBtn.innerHTML : '';
  if (waBtn) {
    waBtn.disabled = true;
    waBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }

  try {
    const result = await renderCurrentStatisticPoster();
    if (!result || !result.canvas) return;
    await shareCanvasPosterToWhatsApp(
      result.canvas,
      result.filename,
      result.caption || 'KUIN PARK RANGERS — Statistic Terbaru'
    );
  } finally {
    if (waBtn) {
      waBtn.disabled = false;
      waBtn.innerHTML = originalHtml;
    }
  }
}

export function downloadPreviewModalPNG() {
  if (lastPreviewPoster && lastPreviewPoster.canvas) {
    triggerDownloadCanvas(lastPreviewPoster.canvas, lastPreviewPoster.filename);
    showToast('Gambar PNG berhasil diunduh!');
    return;
  }
  downloadInfografisPNG();
}

export async function shareStatisticToSocial() {
  const btn = document.getElementById('btn-share-statistic-social');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const result = await renderCurrentStatisticPoster();
    if (!result || !result.canvas) return;
    await shareCanvasToSocialMedia(
      result.canvas,
      result.filename,
      result.caption || 'KUIN PARK RANGERS — Statistic Terbaru'
    );
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function sharePreviewModalToWA() {
  if (lastPreviewPoster && lastPreviewPoster.file && navigator.canShare && navigator.canShare({ files: [lastPreviewPoster.file] })) {
    try {
      await navigator.share({
        files: [lastPreviewPoster.file],
        title: 'KUIN PARK RANGERS',
        text: lastPreviewPoster.caption || 'KUIN PARK RANGERS — Update Terbaru'
      });
      showToast('Gambar & teks keterangan diteruskan ke WhatsApp!');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  if (lastPreviewPoster && lastPreviewPoster.canvas) {
    await shareCanvasPosterToWhatsApp(
      lastPreviewPoster.canvas,
      lastPreviewPoster.filename,
      lastPreviewPoster.caption
    );
    return;
  }
  await shareStatisticToWA();
}

export async function sharePreviewModalToSocial() {
  if (lastPreviewPoster && lastPreviewPoster.file && navigator.canShare && navigator.canShare({ files: [lastPreviewPoster.file] })) {
    try {
      await navigator.share({
        files: [lastPreviewPoster.file],
        title: 'KUIN PARK RANGERS',
        text: lastPreviewPoster.caption || 'KUIN PARK RANGERS — Statistic Terbaru'
      });
      showToast('Poster & caption berhasil dibagikan ke sosial media!');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  if (lastPreviewPoster && lastPreviewPoster.canvas) {
    await shareCanvasToSocialMedia(
      lastPreviewPoster.canvas,
      lastPreviewPoster.filename,
      lastPreviewPoster.caption
    );
    return;
  }
  await shareStatisticToSocial();
}

function getActiveSponsors() {
  return (store.appState && Array.isArray(store.appState.sponsors) ? store.appState.sponsors : []).filter(
    (s) => s && (s.name || s.logo)
  );
}

function getActivePartners() {
  return (store.appState && Array.isArray(store.appState.partners) ? store.appState.partners : []).filter(
    (p) => p && (p.logo || p.name)
  );
}

function hasFooterBrandItems(sponsors) {
  return (sponsors && sponsors.length > 0) || getActivePartners().length > 0;
}

function getSponsorLogoUrls() {
  return [
    ...getActiveSponsors().map((s) => s.logo),
    ...getActivePartners().map((p) => p.logo)
  ].filter(Boolean);
}

function computeSponsorBarMetrics(sponsors, canvasW) {
  const mainList = Array.isArray(sponsors) ? sponsors : [];
  const partners = getActivePartners();
  if (mainList.length === 0 && partners.length === 0) {
    return {
      height: 0, rows: 0, cols: 0, itemH: 0, rowGap: 12, sponsorsBlockH: 0,
      partnersCount: 0, partnerCols: 0, partnerRows: 0, partnerLogoSize: 48,
      partnerTileW: 64, partnerTileH: 64, partnerGapX: 12, partnerRowGap: 10, hasPartnerNames: false
    };
  }
  let cols = 0;
  let rows = 0;
  const itemH = canvasW < 760 ? 84 : 94;
  const rowGap = 12;
  let sponsorsBlockH = 0;
  if (mainList.length > 0) {
    const maxPerRow = canvasW < 620 ? 1 : (canvasW < 920 || mainList.length === 4 ? 2 : 3);
    cols = Math.min(maxPerRow, mainList.length);
    rows = Math.ceil(mainList.length / cols);
    sponsorsBlockH = 42 + rows * itemH + (rows - 1) * rowGap;
  }
  let partnerCols = 0;
  let partnerRows = 0;
  const partnerLogoSize = canvasW < 700 ? 44 : 52;
  const hasPartnerNames = partners.some((p) => Boolean(p && String(p.name || '').trim()));
  const partnerTileW = hasPartnerNames ? (canvasW < 700 ? 78 : 92) : (partnerLogoSize + 14);
  const partnerTileH = hasPartnerNames ? (partnerLogoSize + 28) : (partnerLogoSize + 14);
  const partnerGapX = 12;
  const partnerRowGap = 10;
  let partnersBlockH = 0;
  if (partners.length > 0) {
    const availW = Math.max(200, canvasW - 32);
    const maxPCols = Math.max(2, Math.floor((availW + partnerGapX) / (partnerTileW + partnerGapX)));
    partnerCols = Math.min(maxPCols, partners.length);
    partnerRows = Math.ceil(partners.length / partnerCols);
    const headerGap = mainList.length > 0 ? 38 : 36;
    partnersBlockH = headerGap + partnerRows * partnerTileH + (partnerRows - 1) * partnerRowGap;
  }
  return {
    height: sponsorsBlockH + partnersBlockH + 16,
    rows, cols, itemH, rowGap, sponsorsBlockH,
    partnersCount: partners.length, partnerCols, partnerRows,
    partnerLogoSize, partnerTileW, partnerTileH, partnerGapX, partnerRowGap, hasPartnerNames
  };
}

function getSponsorBarMetrics(sponsors, canvasW) {
  // Hilangkan sponsor pada bagian bawah saat unduh / export gambar poster lain
  return {
    height: 0,
    rows: 0,
    cols: 0,
    itemH: 0,
    rowGap: 12,
    sponsorsBlockH: 0,
    partnersCount: 0,
    partnerCols: 0,
    partnerRows: 0,
    partnerLogoSize: 48,
    partnerTileW: 64,
    partnerTileH: 64,
    partnerGapX: 12,
    partnerRowGap: 10,
    hasPartnerNames: false
  };
}

async function drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, opts) {
  return;
}

async function renderSponsorsFooterBlock(ctx, roundRect, loadImgSafe, sponsors, opts) {
  const mainList = Array.isArray(sponsors) ? sponsors : [];
  const partners = getActivePartners();
  if (mainList.length === 0 && partners.length === 0) return;

  const { x, y, width } = opts;
  const metrics = computeSponsorBarMetrics(mainList, width);
  const {
    height,
    cols,
    itemH,
    rowGap,
    sponsorsBlockH,
    partnerCols,
    partnerRows,
    partnerLogoSize,
    partnerTileW,
    partnerTileH,
    partnerGapX,
    partnerRowGap,
    hasPartnerNames
  } = metrics;

  // Panel luar sponsor & official partners
  roundRect(x, y, width, height, 18);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(236,72,153,0.28)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const innerPad = 16;
  const gapX = 14;
  const availW = width - innerPad * 2;

  // Helper wrap teks penuh (tidak pernah memotong nama sponsor dengan "...")
  const wrapFullText = (text, maxW, startSize, minSize, maxLines) => {
    const clean = String(text || '').trim();
    if (!clean) return { lines: [''], fontSize: startSize };
    const words = clean.split(/\s+/);

    for (let sz = startSize; sz >= minSize; sz -= 1) {
      ctx.font = `800 ${sz}px Inter, Arial, sans-serif`;
      const lines = [];
      let current = '';
      let overflowedWord = false;

      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (ctx.measureText(w).width > maxW) {
          overflowedWord = true;
          break;
        }
        const test = current ? `${current} ${w}` : w;
        if (ctx.measureText(test).width <= maxW) {
          current = test;
        } else {
          if (current) lines.push(current);
          current = w;
        }
      }
      if (current) lines.push(current);
      if (!overflowedWord && lines.length <= maxLines) {
        return { lines, fontSize: sz };
      }
    }

    // Jika masih sangat panjang pada ukuran minimum, bungkus karakter tanpa memotong teks
    ctx.font = `800 ${minSize}px Inter, Arial, sans-serif`;
    const fallbackLines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const test = cur ? `${cur} ${words[i]}` : words[i];
      if (ctx.measureText(test).width <= maxW || !cur) {
        cur = test;
      } else {
        fallbackLines.push(cur);
        cur = words[i];
      }
    }
    if (cur) fallbackLines.push(cur);
    return { lines: fallbackLines, fontSize: minSize };
  };

  // 1. SPONSOR UTAMA
  if (mainList.length > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f472b6';
    ctx.font = width < 700 ? '900 12px Inter, Arial, sans-serif' : '900 14px Inter, Arial, sans-serif';
    ctx.fillText(partners.length > 0 ? 'OFFICIAL SPONSORS' : 'OFFICIAL SPONSORS & PARTNERS', x + width / 2, y + 26);

    const totalRows = Math.ceil(mainList.length / cols);
    for (let r = 0; r < totalRows; r++) {
      const rowItems = mainList.slice(r * cols, (r + 1) * cols);
      const maxItemW = Math.min(540, (availW - (cols - 1) * gapX) / cols);
      const rowTotalW = rowItems.length * maxItemW + (rowItems.length - 1) * gapX;
      const rowStartX = x + (width - rowTotalW) / 2;
      const ry = y + 42 + r * (itemH + rowGap);

      for (let c = 0; c < rowItems.length; c++) {
        const sp = rowItems[c];
        const ix = rowStartX + c * (maxItemW + gapX);

        roundRect(ix, ry, maxItemW, itemH, 14);
        ctx.fillStyle = 'rgba(9,9,11,0.82)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.11)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const logoBoxSize = itemH - 18;
        const lx = ix + 10;
        const ly = ry + 9;
        const spImg = sp.logo ? await loadImgSafe(sp.logo, null) : null;

        if (spImg && spImg.width > 0 && spImg.height > 0) {
          roundRect(lx, ly, logoBoxSize, logoBoxSize, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 1;
          ctx.stroke();
          const padLogo = 4;
          const maxDraw = logoBoxSize - padLogo * 2;
          const scale = Math.min(maxDraw / spImg.width, maxDraw / spImg.height);
          const dw = spImg.width * scale;
          const dh = spImg.height * scale;
          ctx.save();
          roundRect(lx + 2, ly + 2, logoBoxSize - 4, logoBoxSize - 4, 4);
          ctx.clip();
          ctx.drawImage(spImg, lx + (logoBoxSize - dw) / 2, ly + (logoBoxSize - dh) / 2, dw, dh);
          ctx.restore();
        } else {
          roundRect(lx, ly, logoBoxSize, logoBoxSize, 6);
          ctx.fillStyle = 'rgba(236,72,153,0.15)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(236,72,153,0.4)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#f472b6';
          ctx.font = '900 18px Inter, Arial, sans-serif';
          ctx.fillText(getTeamInitials(sp.name || 'SP'), lx + logoBoxSize / 2, ly + logoBoxSize / 2 + 6.5);
        }

        const textX = lx + logoBoxSize + 14;
        const textMaxW = Math.max(60, maxItemW - (logoBoxSize + 34));
        const startNameSz = width < 700 ? 13.5 : 16;
        const minNameSz = width < 700 ? 10 : 11;
        const wrapped = wrapFullText(sp.name || 'Official Sponsor', textMaxW, startNameSz, minNameSz, 2);

        const lineH = wrapped.fontSize + 3.5;
        const catSize = width < 700 ? 10.5 : 12.5;
        const totalBlockH = wrapped.lines.length * lineH + 4 + catSize;
        const startTextY = ry + (itemH - totalBlockH) / 2 + wrapped.fontSize * 0.85;

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${wrapped.fontSize}px Inter, Arial, sans-serif`;
        wrapped.lines.forEach((lineStr, lIdx) => {
          ctx.fillText(lineStr, textX, startTextY + lIdx * lineH);
        });

        const catText = String(sp.category || 'Official Sponsor').trim();
        let finalCatSz = catSize;
        ctx.font = `600 ${finalCatSz}px Inter, Arial, sans-serif`;
        while (finalCatSz > 9 && ctx.measureText(catText).width > textMaxW) {
          finalCatSz -= 0.5;
          ctx.font = `600 ${finalCatSz}px Inter, Arial, sans-serif`;
        }
        ctx.fillStyle = '#a1a1aa';
        ctx.fillText(catText, textX, startTextY + wrapped.lines.length * lineH + 2);
      }
    }
  }

  // 2. OFFICIAL PARTNERS (Ukuran lebih kecil di bawah Sponsor Utama)
  if (partners.length > 0) {
    const pBaseY = y + sponsorsBlockH;
    if (mainList.length > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 24, pBaseY + 12);
      ctx.lineTo(x + width - 24, pBaseY + 12);
      ctx.stroke();
    }

    const labelY = mainList.length > 0 ? pBaseY + 29 : pBaseY + 24;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = width < 700 ? '800 10px Inter, Arial, sans-serif' : '800 11px Inter, Arial, sans-serif';
    ctx.fillText('OFFICIAL PARTNERS', x + width / 2, labelY);

    const gridStartY = mainList.length > 0 ? pBaseY + 38 : pBaseY + 36;
    for (let pr = 0; pr < partnerRows; pr++) {
      const rowPartners = partners.slice(pr * partnerCols, (pr + 1) * partnerCols);
      const rowW = rowPartners.length * partnerTileW + (rowPartners.length - 1) * partnerGapX;
      const startX = x + (width - rowW) / 2;
      const py = gridStartY + pr * (partnerTileH + partnerRowGap);

      for (let pc = 0; pc < rowPartners.length; pc++) {
        const pt = rowPartners[pc];
        const px = startX + pc * (partnerTileW + partnerGapX);

        roundRect(px, py, partnerTileW, partnerTileH, 10);
        ctx.fillStyle = 'rgba(9,9,11,0.78)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const lx = px + (partnerTileW - partnerLogoSize) / 2;
        const ly = hasPartnerNames ? py + 6 : py + (partnerTileH - partnerLogoSize) / 2;
        const ptImg = pt.logo ? await loadImgSafe(pt.logo, null) : null;

        if (ptImg && ptImg.width > 0 && ptImg.height > 0) {
          roundRect(lx, ly, partnerLogoSize, partnerLogoSize, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fill();
          const padLogo = 3;
          const maxDraw = partnerLogoSize - padLogo * 2;
          const scale = Math.min(maxDraw / ptImg.width, maxDraw / ptImg.height);
          const dw = ptImg.width * scale;
          const dh = ptImg.height * scale;
          ctx.save();
          roundRect(lx + 1, ly + 1, partnerLogoSize - 2, partnerLogoSize - 2, 5);
          ctx.clip();
          ctx.drawImage(ptImg, lx + (partnerLogoSize - dw) / 2, ly + (partnerLogoSize - dh) / 2, dw, dh);
          ctx.restore();
        } else {
          roundRect(lx, ly, partnerLogoSize, partnerLogoSize, 6);
          ctx.fillStyle = 'rgba(236,72,153,0.14)';
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#f472b6';
          ctx.font = '800 13px Inter, Arial, sans-serif';
          ctx.fillText(getTeamInitials(pt.name || 'OP'), lx + partnerLogoSize / 2, ly + partnerLogoSize / 2 + 4.5);
        }

        if (hasPartnerNames && pt.name) {
          const pName = String(pt.name).trim();
          let pSz = width < 700 ? 9 : 10;
          ctx.font = `700 ${pSz}px Inter, Arial, sans-serif`;
          while (pSz > 7.5 && ctx.measureText(pName).width > partnerTileW - 8) {
            pSz -= 0.5;
            ctx.font = `700 ${pSz}px Inter, Arial, sans-serif`;
          }
          ctx.textAlign = 'center';
          ctx.fillStyle = '#d4d4d8';
          ctx.fillText(pName, px + partnerTileW / 2, py + partnerTileH - 7);
        }
      }
    }
  }
}

async function renderPitchOrTotwCanvas(opts = {}) {
  const { onlyTeamId = '', hideScoreBanner = false, bannerOnly = false } = opts || {};
  const allCards = store.currentRenderedTeamCards || [];
  let cards = allCards;
  if (bannerOnly) {
    if (!store.currentScoreBannerData) {
      showToast('Tidak ada data skor pertandingan untuk diunduh.', 'error');
      return null;
    }
    cards = [];
  } else {
    if (onlyTeamId) {
      cards = allCards.filter((c) => String(c.teamId) === String(onlyTeamId));
    }
    if (!cards || cards.length === 0) {
      showToast('Tidak ada data statistic untuk diunduh.', 'error');
      return null;
    }
  }

  const activeSubtitle =
    (cards[0] && cards[0].subtitle) ||
    (allCards[0] && allCards[0].subtitle) ||
    (getActiveWeek() ? getActiveWeek().name : 'KUIN PARK RANGERS');

  showToast('Merender poster PNG resolusi tinggi...', 'info');
  const sponsors = getActiveSponsors();
  const urlsToPreload = [...getSponsorLogoUrls()];
  if (store.appState.clubLogo) urlsToPreload.push(store.appState.clubLogo);
  cards.forEach((c) => {
    if (c.teamLogo) urlsToPreload.push(c.teamLogo);
    (c.players || []).forEach((p) => { if (p.photo) urlsToPreload.push(p.photo); });
  });
  const [preloadedMap, vectorIcons] = await Promise.all([
    preloadImagesForCanvas(urlsToPreload),
    getVectorIconImages()
  ]);

  const cardWidth = 540;
  const gap = 28;
  const padding = 32;
  const hidePitchHeader = !bannerOnly && (Boolean(onlyTeamId) || store.infografisTemplate !== 'totw');
  const headerHeight = hidePitchHeader ? 0 : 114;
  const cardHeight = 760;

  // Potrait 2 kolom per baris (mis. 4 tim = 2x2 baris potrait, bukan 4 kolom melebar)
  const gridCols = bannerOnly ? 2 : Math.min(2, cards.length);
  const gridRows = bannerOnly ? 0 : Math.ceil(cards.length / gridCols);

  let totalWidth = padding * 2 + gridCols * cardWidth + (gridCols - 1) * gap;
  let scoreBannerBoxHeight = 0;
  let scoreBannerHeight = 0;
  const weekGridCols = 2;
  const weekCellH = 104;
  const weekCellGap = 12;

  const buildCanvasMatchRows = (ev, side) => {
    if (!ev) return [];
    const goals = side === 'home' ? (ev.homeGoals || []) : (ev.awayGoals || []);
    const assists = side === 'home' ? (ev.homeAssists || []) : (ev.awayAssists || []);
    const ogs = side === 'home' ? (ev.homeOG || []) : (ev.awayOG || []);
    const rows = [];
    goals.forEach((g) => rows.push({ type: 'goal', text: `${g.name}${g.count > 1 ? ` (${g.count})` : ''}`, color: '#a7f3d0' }));
    assists.forEach((a) => rows.push({ type: 'assist', text: `${a.name}${a.count > 1 ? ` (${a.count})` : ''}`, color: '#bae6fd' }));
    ogs.forEach((o) => rows.push({ type: 'og', text: `${o.name} (OG${o.count > 1 ? ` x${o.count}` : ''})`, color: '#fda4af' }));
    return rows;
  };

  let matchHomeRows = [];
  let matchAwayRows = [];
  const showBanner = Boolean(store.currentScoreBannerData) && !hideScoreBanner;

  if (showBanner) {
    if (store.currentScoreBannerData.type === 'week') {
      const mCount = (store.currentScoreBannerData.matches || []).length;
      const rowsCount = Math.max(1, Math.ceil(mCount / weekGridCols));
      scoreBannerBoxHeight = 46 + rowsCount * weekCellH + (rowsCount - 1) * weekCellGap + 16;
      scoreBannerHeight = scoreBannerBoxHeight + 22;
    } else {
      matchHomeRows = buildCanvasMatchRows(store.currentScoreBannerData.events, 'home');
      matchAwayRows = buildCanvasMatchRows(store.currentScoreBannerData.events, 'away');
      const maxEventRows = Math.min(5, Math.max(matchHomeRows.length, matchAwayRows.length));
      scoreBannerBoxHeight = maxEventRows > 0 ? 78 + maxEventRows * 28 + 16 : 74;
      scoreBannerHeight = scoreBannerBoxHeight + 22;
    }
  }

  const cardsBlockHeight = bannerOnly ? 0 : (gridRows * cardHeight + (gridRows - 1) * gap);
  const sponsorMetrics = bannerOnly
    ? computeSponsorBarMetrics(sponsors, totalWidth - padding * 2)
    : getSponsorBarMetrics(sponsors, totalWidth - padding * 2);
  const sponsorSpace = sponsorMetrics.height > 0 ? sponsorMetrics.height + 22 : 0;

  let totalHeight = padding * 2 + headerHeight + scoreBannerHeight + cardsBlockHeight + sponsorSpace;

  // Sesuaikan tinggi kanvas agar pas dengan rasio Instagram (4:5, 1:1, 9:16) tanpa space kosong atas/bawah
  const activePreset = INSTAGRAM_RATIO_PRESETS[store.infografisRatio];
  const isStorySingle = !bannerOnly && store.infografisRatio === 'story' && cards.length === 1;
  if (isStorySingle) {
    totalWidth = 604;
    const storySp = getSponsorBarMetrics(sponsors, totalWidth - padding * 2);
    totalHeight = Math.max(1074, padding * 2 + headerHeight + scoreBannerHeight + cardHeight + (storySp.height > 0 ? storySp.height + 22 : 0));
  } else if (activePreset && (bannerOnly || gridRows > 0)) {
    const targetH = Math.round((totalWidth * activePreset.h) / activePreset.w);
    if (targetH > totalHeight) {
      totalHeight = targetH;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = totalWidth * 2;
  canvas.height = totalHeight * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  const { roundRect, loadImgSafe, drawSoccerBall, drawAdidasBoot, drawGlove, drawEventIcon, wrapTextLines } =
    makeCanvasHelpers(ctx, preloadedMap, vectorIcons);

  const bgGrad = ctx.createLinearGradient(0, 0, 0, totalHeight);
  bgGrad.addColorStop(0, '#14111a');
  bgGrad.addColorStop(0.25, '#0b0b0f');
  bgGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  if (headerHeight > 0) {
  // Header dengan Logo Club KPR + Judul + Badge Orientasi (ukuran besar & jelas)
  const clubLogoImg = store.appState.clubLogo ? await loadImgSafe(store.appState.clubLogo, null) : null;
  const logoSz = 74;
  const logoY = padding + 10;
  if (clubLogoImg) {
    ctx.save();
    roundRect(padding, logoY, logoSz, logoSz, 16);
    ctx.clip();
    ctx.drawImage(clubLogoImg, padding, logoY, logoSz, logoSz);
    ctx.restore();
    roundRect(padding, logoY, logoSz, logoSz, 16);
    ctx.strokeStyle = 'rgba(236,72,153,0.7)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    roundRect(padding, logoY, logoSz, logoSz, 16);
    ctx.fillStyle = '#18181f';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,72,153,0.7)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 24px Inter, Arial, sans-serif';
    ctx.fillText('KPR', padding + logoSz / 2, logoY + 46);
  }

  const titleX = padding + logoSz + 18;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f472b6';
  ctx.font = '900 14px Inter, Arial, sans-serif';
  const headerEyebrow = bannerOnly
    ? (store.currentScoreBannerData.type === 'week' ? 'HASIL LIGA PEKANAN • SKOR AKHIR' : 'HASIL PERTANDINGAN • FULL TIME')
    : store.infografisTemplate === 'totw'
    ? 'TEAM OF THE WEEK • OFFICIAL LINEUP'
    : onlyTeamId
    ? 'OFFICIAL STATISTIC • FORMASI TIM'
    : 'OFFICIAL STATISTIC & FORMASI PER TIM';
  ctx.fillText(headerEyebrow, titleX, logoY + 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', titleX, logoY + 51);

  ctx.fillStyle = '#d4d4d8';
  ctx.font = '600 15.5px Inter, Arial, sans-serif';
  ctx.fillText(activeSubtitle, titleX, logoY + 74);

  if (totalWidth >= 900) {
    const modePillTxt = bannerOnly
      ? (store.currentScoreBannerData.type === 'week'
          ? `${(store.currentScoreBannerData.matches || []).length} MATCH • PEKAN INI`
          : 'MATCH SCOREBOARD')
      : store.infografisTemplate === 'totw'
      ? 'BEST 7 PEKAN INI'
      : `${cards.length} TIM • ${store.infografisMode === 'week' ? 'AKHIR LIGA PEKANAN' : 'AKHIR MATCH'}`;
    ctx.font = '800 13.5px Inter, Arial, sans-serif';
    const pillW = Math.max(180, ctx.measureText(modePillTxt).width + 34);
    roundRect(totalWidth - padding - pillW, logoY + 18, pillW, 38, 19);
    ctx.fillStyle = 'rgba(236,72,153,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,72,153,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f9a8d4';
    ctx.fillText(modePillTxt, totalWidth - padding - pillW / 2, logoY + 42);
  }
  }

  const bannerContentH = scoreBannerBoxHeight + sponsorSpace;
  let cursorY = bannerOnly && activePreset
    ? Math.max(padding + headerHeight, Math.round(padding + headerHeight + (totalHeight - padding * 2 - headerHeight - bannerContentH) / 2))
    : (padding + headerHeight);
  if (showBanner) {
    const bannerW = totalWidth - padding * 2;
    roundRect(padding, cursorY, bannerW, scoreBannerBoxHeight, 16);
    ctx.fillStyle = '#16161b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (store.currentScoreBannerData.type === 'match') {
      const midX = totalWidth / 2;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 22px Inter, Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(store.currentScoreBannerData.homeName, midX - 82, cursorY + 45);

      roundRect(midX - 66, cursorY + 15, 132, 44, 12);
      ctx.fillStyle = '#09090b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(236,72,153,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 24px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${store.currentScoreBannerData.homeScore}  :  ${store.currentScoreBannerData.awayScore}`, midX, cursorY + 45);

      ctx.textAlign = 'left';
      ctx.font = '900 22px Inter, Arial, sans-serif';
      ctx.fillText(store.currentScoreBannerData.awayName, midX + 82, cursorY + 45);

      if (matchHomeRows.length > 0 || matchAwayRows.length > 0) {
        const divY = cursorY + 70;
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(padding + 18, divY);
        ctx.lineTo(totalWidth - padding - 18, divY);
        ctx.stroke();

        // Garis pemisah tengah vertikal halus
        ctx.beginPath();
        ctx.moveTo(midX, divY + 8);
        ctx.lineTo(midX, cursorY + scoreBannerBoxHeight - 10);
        ctx.stroke();

        ctx.font = '700 15.5px Inter, Arial, sans-serif';
        matchHomeRows.slice(0, 5).forEach((row, idx) => {
          const ry = divY + 25 + idx * 28;
          drawEventIcon(row.type, midX - 20, ry - 4.5, 10);
          ctx.fillStyle = row.color;
          ctx.textAlign = 'right';
          ctx.fillText(row.text, midX - 38, ry);
        });

        matchAwayRows.slice(0, 5).forEach((row, idx) => {
          const ry = divY + 25 + idx * 28;
          drawEventIcon(row.type, midX + 20, ry - 4.5, 10);
          ctx.fillStyle = row.color;
          ctx.textAlign = 'left';
          ctx.fillText(row.text, midX + 38, ry);
        });
      }
    } else {
      const mList = store.currentScoreBannerData.matches || [];
      ctx.fillStyle = '#f472b6';
      ctx.font = '900 15px Inter, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText((store.currentScoreBannerData.subtitle || 'SKOR AKHIR PERTANDINGAN').toUpperCase(), padding + 16, cursorY + 28);

      const innerPad = 16;
      const cellW = (bannerW - innerPad * 2 - (weekGridCols - 1) * weekCellGap) / weekGridCols;
      mList.forEach((mItem, idx) => {
        const r = Math.floor(idx / weekGridCols);
        const c = idx % weekGridCols;
        const cx = padding + innerPad + c * (cellW + weekCellGap);
        const cy = cursorY + 42 + r * (weekCellH + weekCellGap);

        roundRect(cx, cy, cellW, weekCellH, 12);
        ctx.fillStyle = '#0f0f14';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.11)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#f472b6';
        ctx.font = '900 12.5px Inter, Arial, sans-serif';
        ctx.fillText(`M#${mItem.index || idx + 1}`, cx + 14, cy + 20);

        ctx.textAlign = 'right';
        ctx.fillStyle = mItem.played ? '#34d399' : '#71717a';
        ctx.font = '800 12px Inter, Arial, sans-serif';
        ctx.fillText(mItem.played ? 'FT' : 'DRAFT', cx + cellW - 14, cy + 20);

        const midCellX = cx + cellW / 2;
        roundRect(midCellX - 38, cy + 16, 76, 30, 8);
        ctx.fillStyle = '#09090b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 17px Inter, Arial, sans-serif';
        ctx.fillText(`${mItem.homeScore} : ${mItem.awayScore}`, midCellX, cy + 37);

        ctx.fillStyle = '#ffffff';
        ctx.font = '800 15.5px Inter, Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(String(mItem.homeName || '').slice(0, 15), midCellX - 48, cy + 36.5);
        ctx.textAlign = 'left';
        ctx.fillText(String(mItem.awayName || '').slice(0, 15), midCellX + 48, cy + 36.5);

        // Symmetric Goal / Assist / OG icons besar & tajam di tengah sel
        const ev = mItem.events || {};
        const hGoalTxt = (ev.homeGoals || []).map((x) => x.name.split(' ')[0] + (x.count > 1 ? `(${x.count})` : '')).join(', ');
        const aGoalTxt = (ev.awayGoals || []).map((x) => x.name.split(' ')[0] + (x.count > 1 ? `(${x.count})` : '')).join(', ');
        const hAstTxt = (ev.homeAssists || []).map((x) => x.name.split(' ')[0]).join(', ');
        const aAstTxt = (ev.awayAssists || []).map((x) => x.name.split(' ')[0]).join(', ');
        const hOgTxt = (ev.homeOG || []).map((x) => x.name.split(' ')[0]).join(', ');
        const aOgTxt = (ev.awayOG || []).map((x) => x.name.split(' ')[0]).join(', ');

        const hasCellEv = hGoalTxt || aGoalTxt || hAstTxt || aAstTxt || hOgTxt || aOgTxt;
        if (hasCellEv) {
          ctx.font = '700 13.5px Inter, Arial, sans-serif';
          // Row 1: Goals (atau OG jika tidak ada goal)
          const r1Y = cy + 68;
          if (hGoalTxt) {
            drawSoccerBall(midCellX - 15, r1Y - 4, 8.5);
            ctx.fillStyle = '#a7f3d0';
            ctx.textAlign = 'right';
            ctx.fillText(hGoalTxt.slice(0, 22), midCellX - 28, r1Y);
          } else if (hOgTxt) {
            drawEventIcon('og', midCellX - 15, r1Y - 4, 8.5);
            ctx.fillStyle = '#fda4af';
            ctx.textAlign = 'right';
            ctx.fillText(`OG: ${hOgTxt.slice(0, 18)}`, midCellX - 28, r1Y);
          }
          if (aGoalTxt) {
            drawSoccerBall(midCellX + 15, r1Y - 4, 8.5);
            ctx.fillStyle = '#a7f3d0';
            ctx.textAlign = 'left';
            ctx.fillText(aGoalTxt.slice(0, 22), midCellX + 28, r1Y);
          } else if (aOgTxt) {
            drawEventIcon('og', midCellX + 15, r1Y - 4, 8.5);
            ctx.fillStyle = '#fda4af';
            ctx.textAlign = 'left';
            ctx.fillText(`OG: ${aOgTxt.slice(0, 18)}`, midCellX + 28, r1Y);
          }

          // Row 2: Assists
          const r2Y = cy + 91;
          if (hAstTxt) {
            drawAdidasBoot(midCellX - 15, r2Y - 4, 8.5);
            ctx.fillStyle = '#bae6fd';
            ctx.textAlign = 'right';
            ctx.fillText(hAstTxt.slice(0, 22), midCellX - 28, r2Y);
          }
          if (aAstTxt) {
            drawAdidasBoot(midCellX + 15, r2Y - 4, 8.5);
            ctx.fillStyle = '#bae6fd';
            ctx.textAlign = 'left';
            ctx.fillText(aAstTxt.slice(0, 22), midCellX + 28, r2Y);
          }
        } else {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#52525b';
          ctx.font = '700 13px Inter, Arial, sans-serif';
          ctx.fillText('-', midCellX, cy + 76);
        }
      });
    }
    cursorY += scoreBannerHeight;
  }

  const finalSponsorMetrics = bannerOnly
    ? computeSponsorBarMetrics(sponsors, totalWidth - padding * 2)
    : getSponsorBarMetrics(sponsors, totalWidth - padding * 2);
  const finalSponsorSpace = finalSponsorMetrics.height > 0 ? finalSponsorMetrics.height + 22 : 0;
  const effectiveCardHeight = (isStorySingle || (!bannerOnly && activePreset && gridRows > 0))
    ? Math.max(cardHeight, Math.floor((totalHeight - cursorY - padding - finalSponsorSpace - (gridRows - 1) * gap) / Math.max(1, gridRows)))
    : cardHeight;

  for (let idx = 0; idx < cards.length; idx++) {
    const card = cards[idx];
    const rowIdx = Math.floor(idx / gridCols);
    const colIdx = idx % gridCols;
    const itemsInThisRow = Math.min(gridCols, cards.length - rowIdx * gridCols);
    const rowContentW = itemsInThisRow * cardWidth + (itemsInThisRow - 1) * gap;
    const rowStartX = (totalWidth - rowContentW) / 2;
    const x = rowStartX + colIdx * (cardWidth + gap);
    const y = cursorY + rowIdx * (effectiveCardHeight + gap);

    roundRect(x, y, cardWidth, effectiveCardHeight, 18);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const cardHeaderH = 72;
    ctx.save();
    roundRect(x, y, cardWidth, cardHeaderH, 18);
    ctx.clip();
    ctx.fillStyle = '#121216';
    ctx.fillRect(x, y, cardWidth, cardHeaderH);
    ctx.restore();

    const draw3DRatingPill = (bx, by, bw, bh, br, bgColor, labelTxt, fontStr) => {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRect(bx, by, bw, bh, br);
      ctx.fillStyle = bgColor;
      ctx.fill();
      ctx.restore();

      ctx.save();
      roundRect(bx, by, bw, bh, br);
      ctx.clip();
      const gloss = ctx.createLinearGradient(0, by, 0, by + bh);
      gloss.addColorStop(0, 'rgba(255,255,255,0.34)');
      gloss.addColorStop(0.5, 'rgba(255,255,255,0.02)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = gloss;
      ctx.fillRect(bx, by, bw, bh);
      ctx.restore();

      roundRect(bx, by, bw, bh, br);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.font = fontStr;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 2;
      ctx.shadowOffsetY = 1;
      ctx.fillText(labelTxt, bx + bw / 2, by + bh * 0.68);
      ctx.restore();
    };

    draw3DRatingPill(x + 18, y + 20, 58, 32, 16, getRatingBadgeHex(card.avgRating), formatRatingComma(card.avgRating), '900 16.5px Inter, Arial, sans-serif');

    const teamLogoImg = card.teamLogo ? await loadImgSafe(card.teamLogo, null) : null;
    if (teamLogoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + 104, y + 36, 18, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(teamLogoImg, x + 86, y + 18, 36, 36);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x + 104, y + 36, 18, 0, Math.PI * 2);
      ctx.fillStyle = card.teamColor;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px Inter, Arial, sans-serif';
      ctx.fillText(getTeamInitials(card.teamName), x + 104, y + 41);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 20px Inter, Arial, sans-serif';
    ctx.fillText(card.teamName, x + 132, y + 43);
    const nameW = ctx.measureText(card.teamName).width;
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '700 16px Inter, Arial, sans-serif';
    ctx.fillText(card.formation, x + 144 + nameW, y + 43);

    const pitchTop = y + cardHeaderH;
    const pitchH = effectiveCardHeight - cardHeaderH;

    // 3D Green Turf Background & Perspective Field Markings
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, pitchTop);
    ctx.lineTo(x + cardWidth, pitchTop);
    ctx.lineTo(x + cardWidth, y + effectiveCardHeight - 18);
    ctx.quadraticCurveTo(x + cardWidth, y + effectiveCardHeight, x + cardWidth - 18, y + effectiveCardHeight);
    ctx.lineTo(x + 18, y + effectiveCardHeight);
    ctx.quadraticCurveTo(x, y + effectiveCardHeight, x, y + effectiveCardHeight - 18);
    ctx.closePath();
    ctx.clip();

    const turfGrad = ctx.createRadialGradient(
      x + cardWidth * 0.5, pitchTop + pitchH * 0.35, 30,
      x + cardWidth * 0.5, pitchTop + pitchH * 0.5, cardWidth * 0.85
    );
    turfGrad.addColorStop(0, '#166534');
    turfGrad.addColorStop(0.65, '#0f4725');
    turfGrad.addColorStop(1, '#072614');
    ctx.fillStyle = turfGrad;
    ctx.fillRect(x, pitchTop, cardWidth, pitchH);

    // 3D Perspective mowed stripes
    const stripeCount = 10;
    const stripeH = pitchH / stripeCount;
    for (let s = 0; s < stripeCount; s++) {
      if (s % 2 === 0) {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.08)';
        ctx.fillRect(x, pitchTop + s * stripeH, cardWidth, stripeH);
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(x, pitchTop + s * stripeH, cardWidth, stripeH);
      }
    }

    // Perspective outer boundary & pitch markings
    const topInset = 24;
    const botInset = 10;
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + topInset, pitchTop + 8);
    ctx.lineTo(x + cardWidth - topInset, pitchTop + 8);
    ctx.lineTo(x + cardWidth - botInset, y + effectiveCardHeight - 8);
    ctx.lineTo(x + botInset, y + effectiveCardHeight - 8);
    ctx.closePath();
    ctx.stroke();

    // Penalty box & 6-yard box at top (perspective)
    ctx.strokeRect(x + cardWidth * 0.22, pitchTop + 8, cardWidth * 0.56, 102);
    ctx.strokeRect(x + cardWidth * 0.36, pitchTop + 8, cardWidth * 0.28, 44);
    ctx.beginPath();
    ctx.arc(x + cardWidth / 2, pitchTop + 110, 38, 0, Math.PI);
    ctx.stroke();

    // Center circle arc at bottom
    ctx.beginPath();
    ctx.arc(x + cardWidth / 2, y + effectiveCardHeight - 8, 56, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Inner 3D vignette shadow
    const vig = ctx.createLinearGradient(0, pitchTop, 0, y + effectiveCardHeight);
    vig.addColorStop(0, 'rgba(0,0,0,0.32)');
    vig.addColorStop(0.15, 'rgba(0,0,0,0)');
    vig.addColorStop(0.85, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(x, pitchTop, cardWidth, pitchH);
    ctx.restore();

    const rows = [
      card.players.filter((p) => p.pos === 'GK'),
      card.players.filter((p) => p.pos === 'DEF'),
      card.players.filter((p) => p.pos === 'MID'),
      card.players.filter((p) => p.pos === 'FWD')
    ].filter((r) => r.length > 0);

    const rowSpacing = pitchH / (rows.length + 0.38);

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      const cy = pitchTop + rowSpacing * (rIdx + 0.62);
      const colSpacing = cardWidth / (row.length + 1);

      for (let cIdx = 0; cIdx < row.length; cIdx++) {
        const p = row[cIdx];
        const cx = x + colSpacing * (cIdx + 1);
        const avatarR = row.length >= 4 ? 30 : 36;

        // 3D Ground shadow under player on grass
        ctx.save();
        const shGrad = ctx.createRadialGradient(cx, cy + avatarR + 4, 2, cx, cy + avatarR + 4, avatarR * 0.9);
        shGrad.addColorStop(0, 'rgba(0,0,0,0.62)');
        shGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.ellipse(cx, cy + avatarR + 4, avatarR * 0.85, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3D Avatar rim & shadow
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.58)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, avatarR + 2.8, 0, Math.PI * 2);
        ctx.fillStyle = p.isMotm ? '#facc15' : 'rgba(255,255,255,0.45)';
        ctx.fill();
        ctx.restore();

        const fallbackAvatar = buildAvatarDataUri(p.name, card.teamColor);
        const imgObj = await loadImgSafe(p.photo || fallbackAvatar, fallbackAvatar);
        if (imgObj) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, avatarR, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(imgObj, cx - avatarR, cy - avatarR, avatarR * 2, avatarR * 2);
          // Subtle 3D spherical sheen
          const sheen = ctx.createRadialGradient(cx - avatarR * 0.35, cy - avatarR * 0.35, 2, cx, cy, avatarR);
          sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
          sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
          sheen.addColorStop(1, 'rgba(0,0,0,0.28)');
          ctx.fillStyle = sheen;
          ctx.fillRect(cx - avatarR, cy - avatarR, avatarR * 2, avatarR * 2);
          ctx.restore();
        }

        if (p.isMotm) {
          ctx.beginPath();
          ctx.arc(cx - avatarR + 4, cy - avatarR + 4, 12, 0, Math.PI * 2);
          ctx.fillStyle = '#facc15';
          ctx.fill();
          ctx.fillStyle = '#000000';
          ctx.font = '900 13px Inter, Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('★', cx - avatarR + 4, cy - avatarR + 8.5);
        }

        draw3DRatingPill(cx + 15, cy - avatarR - 6, 46, 24, 12, getRatingBadgeHex(p.rating), formatRatingComma(p.rating), '900 14.5px Inter, Arial, sans-serif');

        // Ikon Goal di kiri bawah & Assist/OG/Glove di kanan bawah foto pemain
        const badgeR = row.length >= 4 ? 10.5 : 12;
        const badgeStep = row.length >= 4 ? 22 : 25;
        const iconY = cy + avatarR - 2;

        const drawCountCornerBadge = (bx, by, count, bgHex) => {
          const txt = String(count);
          ctx.save();
          const pillW = txt.length > 1 ? 18 : 15;
          const pillH = 14;
          const px = bx + badgeR - pillW * 0.55;
          const py = by - badgeR - pillH * 0.35;
          roundRect(px, py, pillW, pillH, 7);
          ctx.fillStyle = bgHex;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 9.5px Inter, Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(txt, px + pillW / 2, py + 10.5);
          ctx.restore();
        };

        if ((p.goals || 0) > 0) {
          const leftX = cx - avatarR + 4;
          drawSoccerBall(leftX, iconY, badgeR);
          if (p.goals > 1) drawCountCornerBadge(leftX, iconY, p.goals, '#10b981');
        }

        let rightOffsetX = cx + avatarR - 4;
        if ((p.assists || 0) > 0) {
          drawAdidasBoot(rightOffsetX, iconY, badgeR);
          if (p.assists > 1) drawCountCornerBadge(rightOffsetX, iconY, p.assists, '#0ea5e9');
          rightOffsetX += badgeStep;
        }
        if ((p.ownGoals || 0) > 0) {
          drawEventIcon('og', rightOffsetX, iconY, badgeR);
          rightOffsetX += badgeStep;
        }
        if (p.pos === 'GK' && (p.cleanSheets || 0) > 0) {
          drawGlove(rightOffsetX, iconY, badgeR);
        }

        ctx.textAlign = 'center';
        const fullNameLabel = `${p.number ? p.number + ' ' : ''}${p.name}`;
        ctx.font = row.length >= 4 ? '800 13.5px Inter, Arial, sans-serif' : '800 15px Inter, Arial, sans-serif';
        const wrappedLines = wrapTextLines(fullNameLabel, Math.max(106, colSpacing - 6), 2);
        const maxLineW = wrappedLines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
        const pillW = Math.min(colSpacing - 4, maxLineW + 16);
        const pillH = wrappedLines.length * 18 + 8;
        const pillY = cy + avatarR + 8;
        roundRect(cx - pillW / 2, pillY, pillW, pillH, 7);
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        wrappedLines.forEach((lineStr, lIdx) => {
          ctx.fillText(lineStr, cx, pillY + 17 + lIdx * 18);
        });
      }
    }
  }

  // Bar Official Sponsors & Partners di bagian bawah poster (hanya untuk bannerOnly / Skor Akhir Pertandingan)
  if (bannerOnly && hasFooterBrandItems(sponsors)) {
    const spY = cursorY;
    await renderSponsorsFooterBlock(ctx, roundRect, loadImgSafe, sponsors, {
      x: padding,
      y: spY,
      width: totalWidth - padding * 2
    });
  }

  if (bannerOnly) {
    return {
      canvas,
      filename: `KPR_Skor_Pertandingan_${Date.now()}.png`,
      caption: `⚽ *HASIL PERTANDINGAN — KUIN PARK RANGERS*\n${activeSubtitle}`
    };
  }
  if (onlyTeamId && cards[0]) {
    const teamSlug = String(cards[0].teamName || 'Tim').replace(/[^a-zA-Z0-9]+/g, '_');
    return {
      canvas,
      filename: `KPR_Statistic_${teamSlug}_${Date.now()}.png`,
      caption: `⚽ *${cards[0].teamName} — KUIN PARK RANGERS*\n${activeSubtitle} • Rating Tim: ${formatRatingComma(cards[0].avgRating)}`
    };
  }

  return {
    canvas,
    filename: `KPR_Statistic_${store.infografisTemplate.toUpperCase()}_${Date.now()}.png`,
    caption: `⚽ *KUIN PARK RANGERS — ${store.infografisTemplate === 'totw' ? 'TEAM OF THE WEEK' : 'STATISTIC PER TIM'}*\n${activeSubtitle}`
  };
}

async function renderMotmPosterCanvas() {
  const week = getActiveWeek();
  if (!week || !week.matches.length) return null;
  const matchIdx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
  const match = week.matches[matchIdx >= 0 ? matchIdx : 0];
  const ht = getTeamById(week, match.homeTeamId);
  const at = getTeamById(week, match.awayTeamId);
  const { scores, motm } = evaluateMatchRatingsAndMOTM(match, week);
  if (!motm) return;

  const player = getPlayerById(motm.playerId);
  const team = motm.side === 'home' ? ht : at;
  const playerPhoto = getPlayerPhotoForTeam(player, team, week, motm.pos);
  const sponsors = getActiveSponsors();
  const preloaded = await preloadImagesForCanvas([playerPhoto, ...getSponsorLogoUrls()].filter(Boolean));

  const W = 1080;
  const activePreset = INSTAGRAM_RATIO_PRESETS[store.infografisRatio];
  const baseH = activePreset ? activePreset.h : 1080;
  const spMetrics = getSponsorBarMetrics(sponsors, W - 120);
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 36 : 0;
  const H = baseH + spExtra;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1e160d');
  grad.addColorStop(0.5, '#121216');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#facc15';
  ctx.font = '900 28px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KUIN PARK RANGERS • MAN OF THE MATCH', W / 2, baseH * 0.11);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.fillText(`${week.name} • Match #${matchIdx + 1}`, W / 2, baseH * 0.15);

  const cy = baseH * 0.43;
  const r = 155;
  ctx.beginPath();
  ctx.arc(W / 2, cy, r + 10, 0, Math.PI * 2);
  ctx.fillStyle = '#facc15';
  ctx.fill();

  const fb = buildAvatarDataUri(player.name, team.color);
  const img = await loadImgSafe(playerPhoto || fb, fb);
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, W / 2 - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }

  roundRect(W / 2 - 70, cy + r - 24, 140, 52, 26);
  ctx.fillStyle = getRatingBadgeHex(motm.rating);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Inter, Arial, sans-serif';
  ctx.fillText(formatRatingComma(motm.rating), W / 2, cy + r + 12);

  ctx.fillStyle = '#f472b6';
  ctx.font = '800 26px Inter, Arial, sans-serif';
  ctx.fillText(`${team.name} • ${motm.pos}`, W / 2, cy + r + 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px Inter, Arial, sans-serif';
  ctx.fillText(player.name, W / 2, cy + r + 150);

  // KPI boxes
  const statsY = cy + r + 195;
  const boxW = 240;
  const startX = (W - (boxW * 3 + 48)) / 2;
  const kpis = [
    { label: 'GOALS', val: String(motm.goals || 0), color: '#34d399' },
    { label: 'ASSISTS', val: String(motm.assists || 0), color: '#38bdf8' },
    { label: 'CLEAN SHEET', val: motm.csEligible ? 'YES' : '-', color: '#fbbf24' }
  ];
  kpis.forEach((k, i) => {
    const bx = startX + i * (boxW + 24);
    roundRect(bx, statsY, boxW, 115, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.fillStyle = k.color;
    ctx.font = '900 42px Inter, Arial, sans-serif';
    ctx.fillText(k.val, bx + boxW / 2, statsY + 62);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '800 18px Inter, Arial, sans-serif';
    ctx.fillText(k.label, bx + boxW / 2, statsY + 95);
  });

  // Score footer
  const footY = baseH - 140;
  roundRect(120, footY, W - 240, 80, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(236,72,153,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Inter, Arial, sans-serif';
  ctx.fillText(`${ht.name}   ${scores.homeScore}  :  ${scores.awayScore}   ${at.name}`, W / 2, footY + 50);

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: 60,
      y: baseH - 28,
      width: W - 120
    });
  }

  return {
    canvas,
    filename: `KPR_MOTM_${player.name.replace(/\s+/g, '_')}_${Date.now()}.png`,
    caption: `👑 *MAN OF THE MATCH — KUIN PARK RANGERS*\n${player.name} (${team.name}) — Rating ${formatRatingComma(motm.rating)}\n${week.name} • Match #${matchIdx + 1}`
  };
}

async function renderMatchdayPosterCanvas() {
  const week = getActiveWeek();
  if (!week || !week.matches.length) return null;
  const matchIdx = week.matches.findIndex((m) => m.id === store.appState.activeMatchId);
  const match = week.matches[matchIdx >= 0 ? matchIdx : 0];
  const ht = getTeamById(week, match.homeTeamId);
  const at = getTeamById(week, match.awayTeamId);
  const { scores, ratedHome, ratedAway, motm } = evaluateMatchRatingsAndMOTM(match, week);

  const sponsors = getActiveSponsors();
  const W = 1080;
  const activePreset = INSTAGRAM_RATIO_PRESETS[store.infografisRatio];
  const baseH = activePreset ? activePreset.h : 1080;
  const spMetrics = getSponsorBarMetrics(sponsors, W - 120);
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 36 : 0;
  const H = baseH + spExtra;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const [preloaded, vectorIcons] = await Promise.all([
    preloadImagesForCanvas([ht.logo, at.logo, ...getSponsorLogoUrls()].filter(Boolean)),
    getVectorIconImages()
  ]);
  const { roundRect, loadImgSafe, drawEventIcon } = makeCanvasHelpers(ctx, preloaded, vectorIcons);

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#220f1c');
  grad.addColorStop(0.5, '#121216');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ec4899';
  ctx.font = '900 28px Inter, Arial, sans-serif';
  ctx.fillText('FULL TIME RESULT', W / 2, baseH * 0.11);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', W / 2, baseH * 0.17);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.fillText(`${week.name} • Match #${matchIdx + 1}`, W / 2, baseH * 0.21);

  const midY = baseH * 0.41;
  roundRect(W / 2 - 140, midY - 65, 280, 130, 28);
  ctx.fillStyle = '#09090b';
  ctx.fill();
  ctx.strokeStyle = '#ec4899';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px Inter, Arial, sans-serif';
  ctx.fillText(`${scores.homeScore} : ${scores.awayScore}`, W / 2, midY + 26);

  const drawTeamCrest = async (team, cx) => {
    const img = team.logo ? await loadImgSafe(team.logo, null) : null;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, midY - 20, 62, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - 62, midY - 82, 124, 124);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(cx, midY - 20, 62, 0, Math.PI * 2);
      ctx.fillStyle = team.color || '#ec4899';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 36px Inter, Arial, sans-serif';
      ctx.fillText(getTeamInitials(team.name), cx, midY - 8);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px Inter, Arial, sans-serif';
    ctx.fillText(team.name, cx, midY + 86);
  };

  await drawTeamCrest(ht, 220);
  await drawTeamCrest(at, W - 220);

  // Events: Goal, Assist & Own Goal dengan ikon vektor SVG simetris di tengah
  const buildSideEventLines = (list) => {
    const out = [];
    list.filter((e) => (e.goals || 0) > 0).forEach((e) => {
      out.push({
        type: 'goal',
        text: `${getPlayerById(e.playerId).name}${e.goals > 1 ? ` x${e.goals}` : ''}`,
        color: '#a7f3d0'
      });
    });
    list.filter((e) => (e.assists || 0) > 0).forEach((e) => {
      out.push({
        type: 'assist',
        text: `${getPlayerById(e.playerId).name}${e.assists > 1 ? ` x${e.assists}` : ''}`,
        color: '#bae6fd'
      });
    });
    list.filter((e) => (e.ownGoals || 0) > 0).forEach((e) => {
      out.push({
        type: 'og',
        text: `${getPlayerById(e.playerId).name} (OG${e.ownGoals > 1 ? ` x${e.ownGoals}` : ''})`,
        color: '#fda4af'
      });
    });
    return out;
  };

  const hLines = buildSideEventLines(ratedHome);
  const aLines = buildSideEventLines(ratedAway);
  const scY = midY + 130;
  const scH = 275;
  roundRect(90, scY, W - 180, scH, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '800 15px Inter, Arial, sans-serif';
  ctx.fillText('GOAL  •  ASSIST  •  OWN GOAL', W / 2, scY + 32);

  // Garis pemisah tengah vertikal halus
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(W / 2, scY + 48);
  ctx.lineTo(W / 2, scY + scH - 18);
  ctx.stroke();

  ctx.font = '700 20px Inter, Arial, sans-serif';
  hLines.slice(0, 6).forEach((line, i) => {
    const ry = scY + 76 + i * 33;
    drawEventIcon(line.type, W / 2 - 24, ry - 6, 12);
    ctx.fillStyle = line.color;
    ctx.textAlign = 'right';
    ctx.fillText(line.text, W / 2 - 46, ry);
  });
  aLines.slice(0, 6).forEach((line, i) => {
    const ry = scY + 76 + i * 33;
    drawEventIcon(line.type, W / 2 + 24, ry - 6, 12);
    ctx.fillStyle = line.color;
    ctx.textAlign = 'left';
    ctx.fillText(line.text, W / 2 + 46, ry);
  });

  if (motm) {
    const mp = getPlayerById(motm.playerId);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 26px Inter, Arial, sans-serif';
    ctx.fillText(`★ MOTM: ${mp.name} (${formatRatingComma(motm.rating)})`, W / 2, baseH - 120);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '700 20px Inter, Arial, sans-serif';
  ctx.fillText(`${week.venue || 'Kuin Mini Soccer Arena'} • ${week.date || ''}`, W / 2, baseH - 64);

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: 60,
      y: baseH - 32,
      width: W - 120
    });
  }

  return {
    canvas,
    filename: `KPR_FullTime_M${matchIdx + 1}_${Date.now()}.png`,
    caption: `⚽ *FULL TIME — KUIN PARK RANGERS*\n${ht.name} ${scores.homeScore} : ${scores.awayScore} ${at.name}\n${week.name} • Match #${matchIdx + 1}`
  };
}

async function renderStandingsPosterCanvas() {
  const week = getActiveWeek();
  if (!week) return null;
  const standings = computeStandings([week]);
  const { topScorer, topAssist, bestDefender, bestGoalkeeper, mvp } = computeWeekLeaders([week]);
  const clubLogo = store.appState.clubLogo || '';

  const leaderDefs = [
    { title: 'TOP SCORER', color: '#34d399', rec: topScorer, val: topScorer ? `${topScorer.goals} Goal` : '-' },
    { title: 'TOP ASSIST', color: '#38bdf8', rec: topAssist, val: topAssist ? `${topAssist.assists} Assist` : '-' },
    { title: 'BEST DEFENDER', color: '#818cf8', rec: bestDefender, val: bestDefender ? `${formatRatingComma(bestDefender.avgRating)} • ${bestDefender.cleanSheets} CS` : '-' },
    { title: 'BEST GK', color: '#2dd4bf', rec: bestGoalkeeper, val: bestGoalkeeper ? `${formatRatingComma(bestGoalkeeper.avgRating)} • ${bestGoalkeeper.cleanSheets} CS` : '-' },
    { title: 'MVP PEKAN', color: '#fbbf24', rec: mvp, val: mvp ? `${mvp.points} Poin` : '-' }
  ];

  const sponsors = getActiveSponsors();
  const urls = [...getSponsorLogoUrls()];
  if (clubLogo) urls.push(clubLogo);
  standings.forEach((s) => { if (s.logo) urls.push(s.logo); });
  leaderDefs.forEach((l) => {
    const lPos = l.title === 'BEST GK' ? 'GK' : (l.rec ? l.rec.primaryPos : null);
    const lp = l.rec && l.rec.player ? getPlayerPhotoForTeam(l.rec.player, null, week, lPos) : '';
    if (lp) urls.push(lp);
  });
  const preloaded = await preloadImagesForCanvas(urls);

  const isStory = store.infografisRatio === 'story';
  const W = 1080;
  const headY = isStory ? 110 : 72;
  const tableY = headY + 140;
  const rowH = 74;
  const tableH = 58 + Math.max(1, standings.length) * rowH;
  const leadStartY = tableY + tableH + (isStory ? 70 : 44);
  const cardH = 245;
  const gapY = 24;
  const contentBottomY = leadStartY + 26 + cardH * 2 + gapY;
  const spMetrics = getSponsorBarMetrics(sponsors, W - 160);
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 28 : 0;
  const H = Math.max(isStory ? 1920 : 1220, contentBottomY + 28 + spExtra + 58);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0f1f19');
  grad.addColorStop(0.5, '#121216');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Header with Official Club Logo
  const logoR = 46;
  const logoCx = 80 + logoR;
  const logoCy = headY + 46;
  const clubImg = clubLogo ? await loadImgSafe(clubLogo, null) : null;
  if (clubImg) {
    ctx.save();
    roundRect(80, headY, logoR * 2, logoR * 2, 22);
    ctx.clip();
    ctx.drawImage(clubImg, 80, headY, logoR * 2, logoR * 2);
    ctx.restore();
    roundRect(80, headY, logoR * 2, logoR * 2, 22);
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else {
    roundRect(80, headY, logoR * 2, logoR * 2, 22);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 28px Inter, Arial, sans-serif';
    ctx.fillText('KPR', logoCx, logoCy + 10);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.font = '900 22px Inter, Arial, sans-serif';
  ctx.fillText('KLASEMEN & LEADERS PEKANAN', 194, headY + 26);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', 194, headY + 72);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 20px Inter, Arial, sans-serif';
  ctx.fillText(`${week.name} • ${week.venue || ''}`, 194, headY + 104);

  // Standings Table with Team Logos
  roundRect(80, tableY, W - 160, tableH, 24);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '800 18px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('# TIM', 112, tableY + 38);
  ctx.textAlign = 'center';
  ctx.fillText('M', 605, tableY + 38);
  ctx.fillText('W-D-L', 715, tableY + 38);
  ctx.fillText('SG', 835, tableY + 38);
  ctx.fillStyle = '#f472b6';
  ctx.fillText('PTS', 935, tableY + 38);

  for (let idx = 0; idx < standings.length; idx++) {
    const s = standings[idx];
    const rowTop = tableY + 58 + idx * rowH;
    const ry = rowTop + 44;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '900 22px Inter, Arial, sans-serif';
    ctx.fillText(`${idx + 1}.`, 112, ry);

    // Team Logo Crest
    const tCx = 172;
    const tCy = rowTop + 36;
    const tImg = s.logo ? await loadImgSafe(s.logo, null) : null;
    if (tImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tCx, tCy, 20, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(tImg, tCx - 20, tCy - 20, 40, 40);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(tCx, tCy, 20, 0, Math.PI * 2);
      ctx.fillStyle = s.color || '#ec4899';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 14px Inter, Arial, sans-serif';
      ctx.fillText(getTeamInitials(s.name), tCx, tCy + 5);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px Inter, Arial, sans-serif';
    ctx.fillText(s.name, 204, ry);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#d4d4d8';
    ctx.font = '700 22px Inter, Arial, sans-serif';
    ctx.fillText(String(s.p), 605, ry);
    ctx.fillText(`${s.w}-${s.d}-${s.l}`, 715, ry);
    const sg = s.gf - s.ga;
    ctx.fillStyle = sg >= 0 ? '#34d399' : '#fb7185';
    ctx.fillText(`${sg >= 0 ? '+' : ''}${sg}`, 835, ry);
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 28px Inter, Arial, sans-serif';
    ctx.fillText(String(s.pts), 935, ry);
  }

  // 5 Leaders Grid (Row 1: 3 cards, Row 2: 2 centered cards) WITH Player Photos
  ctx.textAlign = 'center';
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '800 18px Inter, Arial, sans-serif';
  ctx.fillText('AWARDS & LEADERS PEKAN INI', W / 2, leadStartY);

  const cardW = 290;
  const gapX = 25;

  const drawLeaderCard = async (l, bx, by) => {
    roundRect(bx, by, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = l.color;
    ctx.font = '900 16px Inter, Arial, sans-serif';
    ctx.fillText(l.title, bx + cardW / 2, by + 34);

    const p = l.rec ? l.rec.player : null;
    const acx = bx + cardW / 2;
    const acy = by + 104;
    const ar = 48;

    ctx.beginPath();
    ctx.arc(acx, acy, ar + 3, 0, Math.PI * 2);
    ctx.fillStyle = l.color;
    ctx.fill();

    if (p) {
      const fb = buildAvatarDataUri(p.name, l.color);
      const lPos = l.title === 'BEST GK' ? 'GK' : (l.rec ? l.rec.primaryPos : null);
      const im = await loadImgSafe(getPlayerPhotoForTeam(p, null, week, lPos) || fb, fb);
      if (im) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(acx, acy, ar, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(im, acx - ar, acy - ar, ar * 2, ar * 2);
        ctx.restore();
      }
    } else {
      ctx.beginPath();
      ctx.arc(acx, acy, ar, 0, Math.PI * 2);
      ctx.fillStyle = '#18181b';
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.fillText(p ? p.name.slice(0, 18) : '-', bx + cardW / 2, by + 188);

    ctx.fillStyle = l.color;
    ctx.font = '900 20px Inter, Arial, sans-serif';
    ctx.fillText(l.val, bx + cardW / 2, by + 220);
  };

  // Row 1 (Top Scorer, Top Assist, Best Defender)
  const row1StartX = (W - (cardW * 3 + gapX * 2)) / 2;
  const row1Y = leadStartY + 26;
  for (let i = 0; i < 3; i++) {
    await drawLeaderCard(leaderDefs[i], row1StartX + i * (cardW + gapX), row1Y);
  }

  // Row 2 (Best Goalkeeper, MVP Pekan)
  const row2StartX = (W - (cardW * 2 + gapX)) / 2;
  const row2Y = row1Y + cardH + gapY;
  for (let i = 3; i < 5; i++) {
    await drawLeaderCard(leaderDefs[i], row2StartX + (i - 3) * (cardW + gapX), row2Y);
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: 80,
      y: H - spMetrics.height - 68,
      width: W - 160
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '700 18px Inter, Arial, sans-serif';
  ctx.fillText(`KUIN PARK RANGERS FC • ${week.venue || 'Kuin Mini Soccer Arena'} • ${week.date || ''}`, W / 2, H - 30);

  return {
    canvas,
    filename: `KPR_Klasemen_Leaders_${Date.now()}.png`,
    caption: `🏆 *KLASEMEN & LEADERS — KUIN PARK RANGERS*\n${week.name}`
  };
}

export async function downloadPlayerCardPNG() {
  const playerId = store.activeProfilePlayerId;
  if (!playerId) return;
  const stats = computePlayerCareerStats(playerId);
  if (!stats) return;

  showToast('Membuat Kartu Pemain PNG...', 'info');
  const p = stats.player;
  const activeWeek = getActiveWeek();
  const cardPhoto = getPlayerPhotoForTeam(p, null, activeWeek);
  const sponsors = getActiveSponsors();
  const preloaded = await preloadImagesForCanvas([cardPhoto, ...getSponsorLogoUrls()].filter(Boolean));

  const W = 720;
  const spMetrics = getSponsorBarMetrics(sponsors, W - 96);
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 24 : 0;
  const H = 980 + spExtra;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  // Outer card gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#2a1020');
  grad.addColorStop(0.45, '#121218');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  roundRect(24, 24, W - 48, H - 48, 36);
  ctx.strokeStyle = 'rgba(236,72,153,0.6)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Top rating & pos (FIFA style)
  ctx.textAlign = 'left';
  ctx.fillStyle = getRatingBadgeHex(stats.avgRating || 6.0);
  ctx.font = '900 84px Inter, Arial, sans-serif';
  ctx.fillText(stats.matches > 0 ? formatRatingComma(stats.avgRating) : '6,0', 68, 148);

  ctx.fillStyle = '#f472b6';
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.fillText(stats.primaryPos, 74, 196);

  if (p.number) {
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '800 28px Inter, Arial, sans-serif';
    ctx.fillText(`#${p.number}`, 74, 236);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', W - 68, 92);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 18px Inter, Arial, sans-serif';
  ctx.fillText('OFFICIAL PLAYER CARD', W - 68, 120);

  // Avatar
  const fb = buildAvatarDataUri(p.name, '#ec4899');
  const img = await loadImgSafe(cardPhoto || fb, fb);
  const cx = W / 2 + 65;
  const cy = 280;
  const ar = 135;
  ctx.beginPath();
  ctx.arc(cx, cy, ar + 6, 0, Math.PI * 2);
  ctx.fillStyle = '#ec4899';
  ctx.fill();
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, ar, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, cx - ar, cy - ar, ar * 2, ar * 2);
    ctx.restore();
  }

  // Nameplate
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px Inter, Arial, sans-serif';
  ctx.fillText(p.name.toUpperCase(), W / 2, 495);

  ctx.fillStyle = '#34d399';
  ctx.font = '800 22px Inter, Arial, sans-serif';
  const gkSummaryText = stats.gkMatches > 0 ? `  •  GK Kebobolan ${stats.gkConceded} (${stats.gkMatches}L)` : '';
  ctx.fillText(`Win Rate ${stats.winRate}%  •  Best ${stats.bestRating ? formatRatingComma(stats.bestRating) : '-'}  •  ${stats.motmCount}x MOTM${gkSummaryText}`, W / 2, 536, W - 96);

  // Stat grid (2x3)
  const cells = [
    { label: 'MATCHES', val: String(stats.matches), color: '#ffffff' },
    { label: 'GOALS', val: String(stats.goals), color: '#34d399' },
    { label: 'ASSISTS', val: String(stats.assists), color: '#38bdf8' },
    { label: 'CLEAN SHEETS', val: String(stats.cleanSheets), color: '#2dd4bf' },
    { label: 'M - S - K', val: `${stats.wins}-${stats.draws}-${stats.losses}`, color: '#818cf8' },
    { label: 'TOTAL POIN', val: String(stats.points), color: '#f472b6' }
  ];

  const cw = 186;
  const ch = 128;
  const startX = (W - (cw * 3 + 36)) / 2;
  const startY = 580;

  cells.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const bx = startX + col * (cw + 18);
    const by = startY + row * (ch + 18);
    roundRect(bx, by, cw, ch, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.fillStyle = c.color;
    ctx.font = '900 44px Inter, Arial, sans-serif';
    ctx.fillText(c.val, bx + cw / 2, by + 68);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '800 16px Inter, Arial, sans-serif';
    ctx.fillText(c.label, bx + cw / 2, by + 104);
  });

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: 48,
      y: startY + ch * 2 + 18 + 26,
      width: W - 96
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '700 18px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS FC • MATCH CENTER', W / 2, H - 48);

  triggerDownloadCanvas(canvas, `KPR_PlayerCard_${p.name.replace(/\s+/g, '_')}.png`);
  showToast(`Kartu Profil ${p.name} berhasil diunduh (PNG)!`);
}

// =========================================================
// REKAP AKUMULASI PNG EXPORTER & WA GROUP IMAGE SHARE
// =========================================================
async function renderRecapPosterCanvas() {
  const scopeSel = document.getElementById('recap-week-filter');
  const sortSel = document.getElementById('recap-sort-by');
  const scope = scopeSel ? scopeSel.value : 'ALL';
  const sortBy = sortSel ? sortSel.value : 'points';
  const { targetWeeks, scopeLabel, isMultiWeek } = resolveRecapScopeWeeks(store.appState.weeks || [], scope);
  const scopeTitle = scope === 'ALL' ? 'Akumulasi Semua Pekan' : scopeLabel;

  let standings = computeStandings(targetWeeks);
  let statsList = computePlayersStats(targetWeeks);
  if (isMultiWeek) {
    standings = standings.filter((s) => s.p > 0);
    statsList = statsList.filter((r) => r.matches > 0);
  }

  statsList.sort((a, b) => {
    if (sortBy === 'avgRating') return b.avgRating - a.avgRating || b.points - a.points;
    if (sortBy === 'goals') return b.goals - a.goals || b.assists - a.assists;
    if (sortBy === 'assists') return b.assists - a.assists || b.goals - a.goals;
    if (sortBy === 'motm') return b.motmCount - a.motmCount || b.points - a.points;
    return b.points - a.points || b.avgRating - a.avgRating || b.goals - a.goals;
  });

  const topPoints = [...statsList].sort((a, b) => b.points - a.points || b.avgRating - a.avgRating)[0] || null;
  const topScorer = [...statsList].sort((a, b) => b.goals - a.goals)[0] || null;
  const topAssist = [...statsList].sort((a, b) => b.assists - a.assists)[0] || null;
  const topMotm = [...statsList].sort((a, b) => b.motmCount - a.motmCount)[0] || null;

  const clubLogo = store.appState.clubLogo || '';
  const sponsors = getActiveSponsors();
  const visiblePlayers = statsList.slice(0, 18);
  const photoWeek = scope !== 'ALL' ? targetWeeks[0] : getActiveWeek();

  const urls = [...getSponsorLogoUrls()];
  if (clubLogo) urls.push(clubLogo);
  standings.forEach((s) => { if (s.logo) urls.push(s.logo); });
  [topPoints, topScorer, topAssist, topMotm].forEach((x) => {
    const ph = x && x.player ? getPlayerPhotoForTeam(x.player, null, photoWeek) : '';
    if (ph) urls.push(ph);
  });
  visiblePlayers.forEach((r) => {
    const ph = r.player ? getPlayerPhotoForTeam(r.player, null, photoWeek) : '';
    if (ph) urls.push(ph);
  });

  const preloaded = await preloadImagesForCanvas(urls);

  const W = 1120;
  const pad = 48;
  const headerH = 118;
  const highlightsH = 128;
  const standRowH = 54;
  const standBoxH = 52 + Math.max(1, standings.length) * standRowH;
  const pRowH = 52;
  const playersBoxH = 56 + Math.max(1, visiblePlayers.length) * pRowH;
  const spMetrics = getSponsorBarMetrics(sponsors, W - pad * 2);
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 24 : 0;
  const footerH = 60;
  const H = pad + headerH + 22 + highlightsH + 24 + standBoxH + 24 + playersBoxH + spExtra + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#16121b');
  grad.addColorStop(0.5, '#101015');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Header + Club Logo
  let y = pad;
  const clubImg = clubLogo ? await loadImgSafe(clubLogo, null) : null;
  if (clubImg) {
    ctx.save();
    roundRect(pad, y, 76, 76, 18);
    ctx.clip();
    ctx.drawImage(clubImg, pad, y, 76, 76);
    ctx.restore();
    roundRect(pad, y, 76, 76, 18);
    ctx.strokeStyle = 'rgba(236,72,153,0.6)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    roundRect(pad, y, 76, 76, 18);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,72,153,0.6)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 22px Inter, Arial, sans-serif';
    ctx.fillText('KPR', pad + 38, y + 46);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f472b6';
  ctx.font = '900 15px Inter, Arial, sans-serif';
  ctx.fillText('REKAP AKUMULASI & KLASEMEN', pad + 94, y + 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', pad + 94, y + 56);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 15px Inter, Arial, sans-serif';
  ctx.fillText(`Cakupan: ${scopeTitle} • ${statsList.length} Pemain Aktif`, pad + 94, y + 80);

  y += headerH;

  // 4 Highlight Cards
  const hCards = [
    { label: 'MVP / TOTAL POIN', color: '#f472b6', item: topPoints, val: topPoints ? `${topPoints.points} Poin` : '-' },
    { label: 'TOP SKOR', color: '#34d399', item: topScorer, val: topScorer ? `${topScorer.goals} Goal` : '-' },
    { label: 'TOP ASSIST', color: '#38bdf8', item: topAssist, val: topAssist ? `${topAssist.assists} Assist` : '-' },
    { label: 'KOLEKTOR MOTM', color: '#fbbf24', item: topMotm, val: topMotm ? `${topMotm.motmCount}x MOTM` : '-' }
  ];
  const hGap = 16;
  const hCardW = (W - pad * 2 - hGap * 3) / 4;

  for (let i = 0; i < hCards.length; i++) {
    const hc = hCards[i];
    const hx = pad + i * (hCardW + hGap);
    roundRect(hx, y, hCardW, highlightsH, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const p = hc.item ? hc.item.player : null;
    const acx = hx + 44;
    const acy = y + highlightsH / 2;
    const ar = 28;
    ctx.beginPath();
    ctx.arc(acx, acy, ar + 2, 0, Math.PI * 2);
    ctx.fillStyle = hc.color;
    ctx.fill();
    if (p) {
      const fb = buildAvatarDataUri(p.name, hc.color);
      const im = await loadImgSafe(getPlayerPhotoForTeam(p, null, photoWeek) || fb, fb);
      if (im) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(acx, acy, ar, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(im, acx - ar, acy - ar, ar * 2, ar * 2);
        ctx.restore();
      }
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = hc.color;
    ctx.font = '900 11px Inter, Arial, sans-serif';
    ctx.fillText(hc.label, hx + 84, y + 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px Inter, Arial, sans-serif';
    ctx.fillText(p ? p.name.slice(0, 15) : '-', hx + 84, y + 68);
    ctx.fillStyle = hc.color;
    ctx.font = '900 18px Inter, Arial, sans-serif';
    ctx.fillText(hc.val, hx + 84, y + 96);
  }

  y += highlightsH + 24;

  // Standings Table
  roundRect(pad, y, W - pad * 2, standBoxH, 18);
  ctx.fillStyle = 'rgba(20,20,26,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '800 12px Inter, Arial, sans-serif';
  ctx.fillText('#  KLASEMEN TIM', pad + 20, y + 32);
  ctx.textAlign = 'center';
  const sCols = [
    { label: 'MAIN', x: 560 },
    { label: 'M', x: 635 },
    { label: 'S', x: 700 },
    { label: 'K', x: 765 },
    { label: 'GM', x: 830 },
    { label: 'GK', x: 895 },
    { label: 'SG', x: 960 },
    { label: 'POIN', x: 1028, color: '#f472b6' }
  ];
  sCols.forEach((c) => {
    ctx.fillStyle = c.color || '#a1a1aa';
    ctx.fillText(c.label, c.x, y + 32);
  });

  for (let i = 0; i < standings.length; i++) {
    const s = standings[i];
    const rowY = y + 52 + i * standRowH;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(pad + 16, rowY);
    ctx.lineTo(W - pad - 16, rowY);
    ctx.stroke();

    const midY = rowY + 33;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '900 15px Inter, Arial, sans-serif';
    ctx.fillText(`${i + 1}`, pad + 22, midY);

    const tImg = s.logo ? await loadImgSafe(s.logo, null) : null;
    if (tImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pad + 64, rowY + 27, 14, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(tImg, pad + 50, rowY + 13, 28, 28);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(pad + 64, rowY + 27, 14, 0, Math.PI * 2);
      ctx.fillStyle = s.color || '#ec4899';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 10px Inter, Arial, sans-serif';
      ctx.fillText(getTeamInitials(s.name), pad + 64, rowY + 31);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px Inter, Arial, sans-serif';
    ctx.fillText(s.name, pad + 88, midY);

    ctx.textAlign = 'center';
    ctx.font = '700 15px Inter, Arial, sans-serif';
    ctx.fillStyle = '#d4d4d8';
    ctx.fillText(String(s.p), 560, midY);
    ctx.fillStyle = '#34d399';
    ctx.fillText(String(s.w), 635, midY);
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText(String(s.d), 700, midY);
    ctx.fillStyle = '#fb7185';
    ctx.fillText(String(s.l), 765, midY);
    ctx.fillStyle = '#d4d4d8';
    ctx.fillText(String(s.gf), 830, midY);
    ctx.fillText(String(s.ga), 895, midY);
    const sg = s.gf - s.ga;
    ctx.fillStyle = sg >= 0 ? '#34d399' : '#fb7185';
    ctx.fillText(`${sg >= 0 ? '+' : ''}${sg}`, 960, midY);
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 18px Inter, Arial, sans-serif';
    ctx.fillText(String(s.pts), 1028, midY);
  }

  y += standBoxH + 24;

  // Player Accumulation Table
  roundRect(pad, y, W - pad * 2, playersBoxH, 18);
  ctx.fillStyle = 'rgba(20,20,26,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '800 12px Inter, Arial, sans-serif';
  ctx.fillText('#  STATISTIK AKUMULASI PEMAIN', pad + 20, y + 34);
  ctx.textAlign = 'center';
  const pCols = [
    { label: 'MAIN', x: 465 },
    { label: 'M', x: 525, color: '#34d399' },
    { label: 'S', x: 575 },
    { label: 'K', x: 625, color: '#fb7185' },
    { label: 'GOAL', x: 685, color: '#6ee7b7' },
    { label: 'AST', x: 745, color: '#38bdf8' },
    { label: 'CS', x: 805 },
    { label: 'MOTM', x: 865, color: '#fbbf24' },
    { label: 'AVG', x: 940, color: '#7dd3fc' },
    { label: 'POIN', x: 1024, color: '#f472b6' }
  ];
  pCols.forEach((c) => {
    ctx.fillStyle = c.color || '#a1a1aa';
    ctx.fillText(c.label, c.x, y + 34);
  });

  for (let i = 0; i < visiblePlayers.length; i++) {
    const rec = visiblePlayers[i];
    const rowY = y + 56 + i * pRowH;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(pad + 16, rowY);
    ctx.lineTo(W - pad - 16, rowY);
    ctx.stroke();

    const midY = rowY + 31;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '900 14px Inter, Arial, sans-serif';
    ctx.fillText(`${i + 1}`, pad + 22, midY);

    const fb = buildAvatarDataUri(rec.player.name, '#ec4899');
    const pImg = await loadImgSafe(getPlayerPhotoForTeam(rec.player, null, photoWeek) || fb, fb);
    if (pImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pad + 64, rowY + 26, 15, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(pImg, pad + 49, rowY + 11, 30, 30);
      ctx.restore();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 15px Inter, Arial, sans-serif';
    ctx.fillText(rec.player.name.slice(0, 24), pad + 90, midY);

    ctx.textAlign = 'center';
    ctx.font = '700 13.5px Inter, Arial, sans-serif';
    ctx.fillStyle = '#e4e4e7';
    ctx.fillText(String(rec.matches), 465, midY);
    ctx.fillStyle = '#34d399';
    ctx.font = '800 14px Inter, Arial, sans-serif';
    ctx.fillText(String(rec.wins), 525, midY);
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText(String(rec.draws), 575, midY);
    ctx.fillStyle = '#fb7185';
    ctx.fillText(String(rec.losses), 625, midY);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText(String(rec.goals), 685, midY);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(String(rec.assists), 745, midY);
    ctx.fillStyle = '#d4d4d8';
    ctx.fillText(String(rec.cleanSheets), 805, midY);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(String(rec.motmCount), 865, midY);

    roundRect(915, rowY + 14, 50, 24, 12);
    ctx.fillStyle = getRatingBadgeHex(rec.avgRating);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px Inter, Arial, sans-serif';
    ctx.fillText(formatRatingComma(rec.avgRating), 940, rowY + 30.5);

    ctx.fillStyle = '#f472b6';
    ctx.font = '900 17px Inter, Arial, sans-serif';
    ctx.fillText(String(rec.points), 1024, midY);
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: y + playersBoxH + 22,
      width: W - pad * 2
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText(`KUIN PARK RANGERS FC • Official Rekap Akumulasi (${scopeTitle})`, W / 2, H - 24);

  return {
    canvas,
    filename: `KPR_Rekap_${scope === 'ALL' ? 'SemuaPekan' : scope}_${Date.now()}.png`,
    caption: buildRecapWhatsAppText(scope) || `🏆 *REKAP AKUMULASI & KLASEMEN — KUIN PARK RANGERS*\n📌 ${scopeTitle}`
  };
}

export async function downloadRecapPNG() {
  const btn = document.getElementById('btn-download-recap-png');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const res = await renderRecapPosterCanvas();
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar Rekap Akumulasi (PNG) berhasil diunduh!');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function shareRecapImageToWA() {
  const btn = document.getElementById('btn-share-recap-wa');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const res = await renderRecapPosterCanvas();
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

// =========================================================
// KAS & IURAN LAPANGAN PNG EXPORTER & WHATSAPP IMAGE SHARE
// =========================================================
async function renderFinancePosterCanvas({ onlyUnpaid = false } = {}) {
  const week = getActiveWeek();
  if (!week) return null;
  const summary = calcWeekFinanceSummary(week);
  const clubBalance = calcTotalClubBalance();
  const clubLogo = store.appState.clubLogo || '';
  const sponsors = getActiveSponsors();
  const preloaded = await preloadImagesForCanvas([clubLogo, ...getSponsorLogoUrls()].filter(Boolean));
  const displayRows = onlyUnpaid
    ? summary.rows.filter((r) => r.status !== 'LUNAS' && r.status !== 'GRATIS')
    : summary.rows;

  const incomeRows = [
    { label: `Iuran Pemain (${summary.paidCount} lunas/gratis)`, amount: summary.totalCollected },
    ...(summary.otherIncomes.length > 0
      ? summary.otherIncomes.map((x) => ({ label: x.label, amount: Number(x.amount) || 0 }))
      : summary.otherIncomeTotal > 0
      ? [{ label: 'Dana Masuk Lainnya', amount: summary.otherIncomeTotal }]
      : [])
  ];

  const expenseRows = [
    { label: 'Sewa Lapangan', amount: summary.fieldCost },
    ...(summary.otherExpenses.length > 0
      ? summary.otherExpenses.map((x) => ({ label: x.label, amount: Number(x.amount) || 0 }))
      : summary.otherTotal > 0
      ? [{ label: 'Biaya Lainnya', amount: summary.otherTotal }]
      : [])
  ];

  const W = 1080;
  const pad = 48;
  const headerH = 112;
  const kpiH = 112;
  const maxCashRows = Math.max(1, incomeRows.length, expenseRows.length);
  const cashFlowBoxH = 54 + maxCashRows * 38 + 16;
  const payCols = 2;
  const payRowH = 48;
  const payRowsCount = Math.max(1, Math.ceil(displayRows.length / payCols));
  const payBoxH = 54 + payRowsCount * payRowH + 16;
  const weeklyFinanceRows = getAllWeeklyFinanceRows(3);
  const clubTxs = store.appState.clubTransactions || [];
  const totalTxRows = weeklyFinanceRows.length + clubTxs.length;
  const txBoxH = totalTxRows > 0 ? 54 + totalTxRows * 38 + 18 : 0;
  const spMetrics = getSponsorBarMetrics(sponsors, W - pad * 2);
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 24 : 0;
  const footerH = 58;
  const H = pad + headerH + 20 + kpiH + 22 + cashFlowBoxH + 22 + payBoxH + (txBoxH > 0 ? 22 + txBoxH : 0) + spExtra + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0f1b18');
  grad.addColorStop(0.5, '#111116');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Header + Club Logo
  let y = pad;
  const clubImg = clubLogo ? await loadImgSafe(clubLogo, null) : null;
  if (clubImg) {
    ctx.save();
    roundRect(pad, y, 74, 74, 18);
    ctx.clip();
    ctx.drawImage(clubImg, pad, y, 74, 74);
    ctx.restore();
    roundRect(pad, y, 74, 74, 18);
    ctx.strokeStyle = 'rgba(16,185,129,0.6)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    roundRect(pad, y, 74, 74, 18);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16,185,129,0.6)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#34d399';
    ctx.font = '900 22px Inter, Arial, sans-serif';
    ctx.fillText('KPR', pad + 37, y + 45);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.font = '900 14px Inter, Arial, sans-serif';
  ctx.fillText('LAPORAN IURAN & KAS LAPANGAN', pad + 92, y + 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', pad + 92, y + 54);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 14px Inter, Arial, sans-serif';
  ctx.fillText(`${week.name}${week.date ? ` • ${week.date}` : ''} • Tarif ${formatRupiah(summary.fin.feePerPlayer)}/pemain`, pad + 92, y + 78);

  y += headerH;

  // 4 KPI Cards
  const kpis = [
    { label: 'TOTAL DANA MASUK', val: formatRupiah(summary.totalIncome), sub: summary.otherIncomeTotal > 0 ? `Iuran + ${formatRupiah(summary.otherIncomeTotal)} lain` : `${summary.paidCount} lunas/gratis`, color: '#34d399' },
    { label: 'BELUM BAYAR', val: formatRupiah(summary.totalUnpaid), sub: `${summary.unpaidCount} pemain`, color: '#fbbf24' },
    { label: 'TOTAL BIAYA PEKAN', val: formatRupiah(summary.totalExpense), sub: `Selisih ${summary.netBalance >= 0 ? '+' : ''}${formatRupiah(summary.netBalance)}`, color: '#fb7185' },
    { label: 'SALDO KAS KLUB', val: formatRupiah(clubBalance), sub: 'Akumulasi semua pekan', color: '#f472b6' }
  ];
  const kGap = 16;
  const kW = (W - pad * 2 - kGap * 3) / 4;

  kpis.forEach((k, i) => {
    const kx = pad + i * (kW + kGap);
    roundRect(kx, y, kW, kpiH, 16);
    ctx.fillStyle = i === 3 ? 'rgba(236,72,153,0.12)' : 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.strokeStyle = i === 3 ? 'rgba(236,72,153,0.4)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '800 10.5px Inter, Arial, sans-serif';
    ctx.fillText(k.label, kx + 16, y + 28);
    ctx.fillStyle = k.color;
    ctx.font = '900 22px Inter, Arial, sans-serif';
    ctx.fillText(k.val, kx + 16, y + 62);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 11.5px Inter, Arial, sans-serif';
    ctx.fillText(k.sub, kx + 16, y + 88);
  });

  y += kpiH + 22;

  // Side-by-Side: Rincian Dana Masuk (Kiri) & Rincian Pengeluaran (Kanan)
  const halfGap = 18;
  const halfW = (W - pad * 2 - halfGap) / 2;

  // Box Kiri: Dana Masuk
  roundRect(pad, y, halfW, cashFlowBoxH, 18);
  ctx.fillStyle = 'rgba(20,20,26,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,185,129,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.font = '900 12.5px Inter, Arial, sans-serif';
  ctx.fillText('RINCIAN DANA MASUK', pad + 18, y + 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 13px Inter, Arial, sans-serif';
  ctx.fillText(formatRupiah(summary.totalIncome), pad + halfW - 18, y + 32);

  incomeRows.forEach((ir, idx) => {
    const ry = y + 54 + idx * 38;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(pad + 16, ry);
    ctx.lineTo(pad + halfW - 16, ry);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '700 13px Inter, Arial, sans-serif';
    ctx.fillText(`• ${ir.label.slice(0, 28)}`, pad + 18, ry + 24);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '800 13px Inter, Arial, sans-serif';
    ctx.fillText(`+${formatRupiah(ir.amount)}`, pad + halfW - 18, ry + 24);
  });

  // Box Kanan: Pengeluaran
  const rightX = pad + halfW + halfGap;
  roundRect(rightX, y, halfW, cashFlowBoxH, 18);
  ctx.fillStyle = 'rgba(20,20,26,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,63,94,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fb7185';
  ctx.font = '900 12.5px Inter, Arial, sans-serif';
  ctx.fillText('RINCIAN PENGELUARAN', rightX + 18, y + 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 13px Inter, Arial, sans-serif';
  ctx.fillText(formatRupiah(summary.totalExpense), rightX + halfW - 18, y + 32);

  expenseRows.forEach((er, idx) => {
    const ry = y + 54 + idx * 38;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(rightX + 16, ry);
    ctx.lineTo(rightX + halfW - 16, ry);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '700 13px Inter, Arial, sans-serif';
    ctx.fillText(`• ${er.label.slice(0, 28)}`, rightX + 18, ry + 24);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fda4af';
    ctx.font = '800 13px Inter, Arial, sans-serif';
    ctx.fillText(`-${formatRupiah(er.amount)}`, rightX + halfW - 18, ry + 24);
  });

  y += cashFlowBoxH + 22;

  // Daftar Pembayaran Iuran Pemain (2-Column Grid)
  roundRect(pad, y, W - pad * 2, payBoxH, 18);
  ctx.fillStyle = 'rgba(20,20,26,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = onlyUnpaid ? '#fbbf24' : '#34d399';
  ctx.font = '900 13px Inter, Arial, sans-serif';
  ctx.fillText(
    onlyUnpaid
      ? `DAFTAR PEMAIN BELUM BAYAR (${displayRows.length} PEMAIN)`
      : `DAFTAR PEMBAYARAN IURAN PEMAIN (${displayRows.length} PEMAIN)`,
    pad + 20,
    y + 32
  );

  const cellGap = 14;
  const cellW = (W - pad * 2 - 40 - cellGap) / 2;
  if (displayRows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#34d399';
    ctx.font = '800 14px Inter, Arial, sans-serif';
    ctx.fillText('Semua pemain sudah lunas! 🎉', W / 2, y + 78);
  }
  displayRows.forEach((r, idx) => {
    const row = Math.floor(idx / 2);
    const col = idx % 2;
    const cx = pad + 20 + col * (cellW + cellGap);
    const cy = y + 52 + row * payRowH;

    roundRect(cx, cy, cellW, 40, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14px Inter, Arial, sans-serif';
    ctx.fillText(`${idx + 1}. ${r.player.name.slice(0, 22)}`, cx + 14, cy + 25);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 12.5px Inter, Arial, sans-serif';
    ctx.fillText(r.status === 'GRATIS' ? 'Rp 0' : formatRupiah(r.amount), cx + cellW - 88, cy + 25);

    const badgeColor = r.status === 'LUNAS' ? '#10b981' : r.status === 'GRATIS' ? '#38bdf8' : '#f59e0b';
    const badgeLabel = r.status === 'GRATIS' && r.isGK ? 'FREE GK' : r.status;
    roundRect(cx + cellW - 76, cy + 9, 64, 22, 11);
    ctx.fillStyle = badgeColor;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#09090b';
    ctx.font = '900 10px Inter, Arial, sans-serif';
    ctx.fillText(badgeLabel, cx + cellW - 44, cy + 23.5);
  });

  y += payBoxH + 22;

  if (txBoxH > 0) {
    roundRect(pad, y, W - pad * 2, txBoxH, 18);
    ctx.fillStyle = 'rgba(20,20,26,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,72,153,0.25)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 13px Inter, Arial, sans-serif';
    ctx.fillText(`REKAP TRANSAKSI KAS (${weeklyFinanceRows.length} PEKAN TERAKHIR${clubTxs.length > 0 ? ` + ${clubTxs.length} TRANSAKSI KLUB` : ''})`, pad + 20, y + 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = clubBalance >= 0 ? '#34d399' : '#fda4af';
    ctx.font = '900 13px Inter, Arial, sans-serif';
    ctx.fillText(`Total Saldo: ${formatRupiah(clubBalance)}`, W - pad - 20, y + 32);

    let txIdx = 0;
    weeklyFinanceRows.forEach((wr) => {
      const ry = y + 54 + txIdx * 38;
      txIdx += 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.moveTo(pad + 18, ry);
      ctx.lineTo(W - pad - 18, ry);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13px Inter, Arial, sans-serif';
      ctx.fillText(`• ${String(wr.weekName || '').slice(0, 34)}`, pad + 20, ry + 24);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '600 12px Inter, Arial, sans-serif';
      ctx.fillText(`Masuk ${formatRupiah(wr.totalIncome)}  •  Keluar ${formatRupiah(wr.totalExpense)}`, W - pad - 180, ry + 24);

      const sign = wr.netBalance >= 0 ? '+' : '';
      ctx.fillStyle = wr.netBalance >= 0 ? '#6ee7b7' : '#fda4af';
      ctx.font = '900 13px Inter, Arial, sans-serif';
      ctx.fillText(`${sign}${formatRupiah(wr.netBalance)}`, W - pad - 20, ry + 24);
    });

    clubTxs.forEach((tx) => {
      const ry = y + 54 + txIdx * 38;
      txIdx += 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.moveTo(pad + 18, ry);
      ctx.lineTo(W - pad - 18, ry);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#e4e4e7';
      ctx.font = '700 13px Inter, Arial, sans-serif';
      ctx.fillText(`• [Kas Klub] ${String(tx.title || '').slice(0, 36)}${tx.date ? ` (${tx.date})` : ''}`, pad + 20, ry + 24);

      ctx.textAlign = 'right';
      const isIn = tx.type === 'IN';
      ctx.fillStyle = isIn ? '#6ee7b7' : '#fda4af';
      ctx.font = '900 13px Inter, Arial, sans-serif';
      ctx.fillText(`${isIn ? '+' : '-'}${formatRupiah(tx.amount)}`, W - pad - 20, ry + 24);
    });

    y += txBoxH + 22;
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y,
      width: W - pad * 2
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText(`KUIN PARK RANGERS FC • Laporan Kas Transparan • ${week.note || week.venue || ''}`, W / 2, H - 22);

  return {
    canvas,
    filename: `KPR_Kas_${onlyUnpaid ? 'BelumBayar_' : ''}${week.id}_${Date.now()}.png`,
    caption: buildFinanceWhatsAppText(onlyUnpaid) || `💰 *LAPORAN IURAN & KAS — KUIN PARK RANGERS*\n📅 ${week.name}\n📥 Total Masuk: ${formatRupiah(summary.totalIncome)} • 📤 Biaya: ${formatRupiah(summary.totalExpense)} • Saldo Kas: ${formatRupiah(clubBalance)}`
  };
}

async function runFinanceButtonAction(btnId, task) {
  if (!canAccessFinance()) {
    showToast('Tab Kas hanya dapat diakses oleh Dr Doom & Avengers.', 'error');
    return;
  }
  const btn = document.getElementById(btnId);
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    await task();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function downloadFinancePNG() {
  return runFinanceButtonAction('btn-download-finance-png', async () => {
    const res = await renderFinancePosterCanvas();
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar Laporan Kas (PNG) berhasil diunduh!');
  });
}

export async function shareFinanceImageToWA() {
  return runFinanceButtonAction('btn-share-finance-wa', async () => {
    const res = await renderFinancePosterCanvas();
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  });
}

export async function downloadFinanceUnpaidPNG() {
  return runFinanceButtonAction('btn-download-finance-unpaid-png', async () => {
    const res = await renderFinancePosterCanvas({ onlyUnpaid: true });
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar Laporan Kas (Belum Bayar) berhasil diunduh!');
  });
}

export async function shareFinanceUnpaidImageToWA() {
  return runFinanceButtonAction('btn-share-finance-unpaid-wa', async () => {
    const res = await renderFinancePosterCanvas({ onlyUnpaid: true });
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  });
}

// =========================================================
// EXPORT PNG: FORMASI SKUAD TIM (GAYA WINNING ELEVEN / PES)
// Mendukung unduh Per Tim maupun Semua Tim (2 kolom per baris)
// =========================================================
const PES_POS_ORDER_CANVAS = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
const PES_COLORS_CANVAS = {
  GK: { bar: '#facc15', dot: '#facc15', rim: '#854d0e' },
  DEF: { bar: '#06b6d4', dot: '#38bdf8', rim: '#075985' },
  MID: { bar: '#22c55e', dot: '#22c55e', rim: '#14532d' },
  FWD: { bar: '#ef4444', dot: '#ef4444', rim: '#7f1d1d' }
};

function buildTeamPESRosterData(team, careerMap) {
  const posMap = team.playerPositions || {};
  const roster = (team.playerIds || []).map((pid, rawIdx) => {
    const p = getPlayerById(pid);
    const pos = posMap[pid] || p.preferredPos || 'MID';
    const cs = careerMap[String(pid)];
    const hasMatches = Boolean(cs && cs.matches > 0);
    const avgR = hasMatches ? cs.avgRating : 6.0;
    return {
      pid: String(pid),
      name: p.name || 'Pemain',
      pos: PES_POS_ORDER_CANVAS[pos] !== undefined ? pos : 'MID',
      number: p.number ? String(p.number) : String(rawIdx + 1),
      avgR,
      hasMatches
    };
  }).sort((a, b) =>
    (PES_POS_ORDER_CANVAS[a.pos] ?? 9) - (PES_POS_ORDER_CANVAS[b.pos] ?? 9) ||
    (parseInt(a.number, 10) || 99) - (parseInt(b.number, 10) || 99) ||
    a.name.localeCompare(b.name)
  );

  const def = roster.filter((r) => r.pos === 'DEF').length;
  const mid = roster.filter((r) => r.pos === 'MID').length;
  const fwd = roster.filter((r) => r.pos === 'FWD').length;
  const formation = (def + mid + fwd > 0) ? `${def}-${mid}-${fwd}` : '0-0-0';
  const avgRating = roster.length > 0
    ? Math.round((roster.reduce((sum, r) => sum + r.avgR, 0) / roster.length) * 10) / 10
    : 0;

  return { team, roster, formation, avgRating };
}

function getPESCardHeight(playerCount, rowH = 52) {
  const headerH = 66;
  const formBarH = 38;
  const pitchWrapH = 264;
  const statusBarH = 40;
  const subBarH = 34;
  const rows = Math.max(1, playerCount);
  return headerH + formBarH + pitchWrapH + statusBarH + subBarH + rows * rowH + 8;
}

async function drawSinglePESCardOnCanvas(ctx, roundRect, loadImgSafe, teamData, box) {
  const { x, y, w, h, rowH = 52 } = box;
  const { team, roster, formation, avgRating } = teamData;

  ctx.save();

  // Frame luar bevel klasik PES/WE
  roundRect(x, y, w, h, 14);
  ctx.fillStyle = '#14151a';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#6b4245';
  ctx.stroke();

  ctx.save();
  roundRect(x + 2, y + 2, w - 4, h - 4, 12);
  ctx.clip();

  let cy = y + 2;
  const ix = x + 2;
  const iw = w - 4;

  // 1. Header Tim (Dark Metallic + Crest + Nama Tim)
  const headerH = 66;
  const hGrad = ctx.createLinearGradient(0, cy, 0, cy + headerH);
  hGrad.addColorStop(0, '#2a2d36');
  hGrad.addColorStop(0.55, '#15171d');
  hGrad.addColorStop(1, '#0b0c10');
  ctx.fillStyle = hGrad;
  ctx.fillRect(ix, cy, iw, headerH);

  const logoSize = 44;
  const teamImg = team.logo ? await loadImgSafe(team.logo, null) : null;
  ctx.font = '900 29px Inter, Arial, sans-serif';
  const nameW = Math.min(iw - 96, ctx.measureText(team.name || 'TIM').width);
  const titleBlockW = logoSize + 14 + nameW;
  const titleStartX = ix + (iw - titleBlockW) / 2;
  const logoY = cy + (headerH - logoSize) / 2;

  if (teamImg && teamImg.width > 0) {
    ctx.save();
    roundRect(titleStartX, logoY, logoSize, logoSize, 9);
    ctx.clip();
    ctx.drawImage(teamImg, titleStartX, logoY, logoSize, logoSize);
    ctx.restore();
    roundRect(titleStartX, logoY, logoSize, logoSize, 9);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    roundRect(titleStartX, logoY, logoSize, logoSize, 9);
    ctx.fillStyle = team.color || '#ec4899';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px Inter, Arial, sans-serif';
    ctx.fillText(getTeamInitials(team.name || 'TM'), titleStartX + logoSize / 2, logoY + logoSize / 2 + 6);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 29px Inter, Arial, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillText(team.name || 'TIM', titleStartX + logoSize + 14, cy + headerH / 2 + 10, iw - 96);
  ctx.shadowColor = 'transparent';

  cy += headerH;

  // Helper bar maroon klasik PES
  const drawMaroonBar = (by, bh, leftTxt, centerTxt, rightTxt, centerFont) => {
    const mGrad = ctx.createLinearGradient(0, by, 0, by + bh);
    mGrad.addColorStop(0, '#6d2d32');
    mGrad.addColorStop(0.55, '#4b1d22');
    mGrad.addColorStop(1, '#341115');
    ctx.fillStyle = mGrad;
    ctx.fillRect(ix, by, iw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(ix, by, iw, 1.5);
    ctx.fillStyle = '#120708';
    ctx.fillRect(ix, by + bh - 2, iw, 2);

    const pillW = 68;
    const pillH = bh - 12;
    const py = by + 6;
    [
      { px: ix + 14, txt: leftTxt },
      { px: ix + iw - 14 - pillW, txt: rightTxt }
    ].forEach((p) => {
      roundRect(p.px, py, pillW, pillH, 5);
      const pGrad = ctx.createLinearGradient(0, py, 0, py + pillH);
      pGrad.addColorStop(0, '#363942');
      pGrad.addColorStop(1, '#14161b');
      ctx.fillStyle = pGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f4f4f5';
      ctx.font = '900 14px Inter, Arial, sans-serif';
      ctx.fillText(p.txt, p.px + pillW / 2, py + pillH / 2 + 5);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = centerFont;
    ctx.fillText(centerTxt, ix + iw / 2, by + bh / 2 + 7);
  };

  // 2. Bar Formasi (L2 | 2-2-2 | R2)
  const formBarH = 38;
  drawMaroonBar(cy, formBarH, '◄ L2', formation, 'R2 ►', '900 22px Inter, Arial, sans-serif');
  cy += formBarH;

  // 3. Lapangan Horizontal Klasik PES/WE
  const pitchWrapH = 264;
  ctx.fillStyle = '#193018';
  ctx.fillRect(ix, cy, iw, pitchWrapH);

  const pPad = 14;
  const px = ix + pPad;
  const py = cy + pPad;
  const pw = iw - pPad * 2;
  const ph = pitchWrapH - pPad * 2;

  const stripeCount = 10;
  const stripeW = pw / stripeCount;
  for (let s = 0; s < stripeCount; s++) {
    ctx.fillStyle = s % 2 === 0 ? '#325f2d' : '#2c5527';
    ctx.fillRect(px + s * stripeW, py, stripeW + 0.5, ph);
  }

  // Right-pointing attack direction arrow
  ctx.save();
  const arrGrad = ctx.createLinearGradient(px + pw * 0.24, 0, px + pw * 0.82, 0);
  arrGrad.addColorStop(0, 'rgba(163,230,53,0.04)');
  arrGrad.addColorStop(1, 'rgba(163,230,53,0.20)');
  ctx.fillStyle = arrGrad;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.24, py + ph * 0.30);
  ctx.lineTo(px + pw * 0.55, py + ph * 0.30);
  ctx.lineTo(px + pw * 0.55, py + ph * 0.12);
  ctx.lineTo(px + pw * 0.82, py + ph * 0.50);
  ctx.lineTo(px + pw * 0.55, py + ph * 0.88);
  ctx.lineTo(px + pw * 0.55, py + ph * 0.70);
  ctx.lineTo(px + pw * 0.24, py + ph * 0.70);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // White pitch markings
  ctx.save();
  ctx.strokeStyle = 'rgba(226,245,220,0.78)';
  ctx.lineWidth = 2.2;
  const mPadX = 14;
  const mPadY = 12;
  const fx = px + mPadX;
  const fy = py + mPadY;
  const fw = pw - mPadX * 2;
  const fh = ph - mPadY * 2;
  ctx.strokeRect(fx, fy, fw, fh);
  ctx.beginPath();
  ctx.moveTo(fx + fw / 2, fy);
  ctx.lineTo(fx + fw / 2, fy + fh);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(fx + fw / 2, fy + fh / 2, fh * 0.19, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(226,245,220,0.9)';
  ctx.beginPath();
  ctx.arc(fx + fw / 2, fy + fh / 2, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeRect(fx, fy + fh * 0.20, fw * 0.15, fh * 0.60);
  ctx.strokeRect(fx, fy + fh * 0.35, fw * 0.055, fh * 0.30);
  ctx.beginPath();
  ctx.arc(fx + fw * 0.115, fy + fh / 2, fh * 0.16, -0.68, 0.68);
  ctx.stroke();
  ctx.strokeRect(fx + fw - fw * 0.15, fy + fh * 0.20, fw * 0.15, fh * 0.60);
  ctx.strokeRect(fx + fw - fw * 0.055, fy + fh * 0.35, fw * 0.055, fh * 0.30);
  ctx.beginPath();
  ctx.arc(fx + fw - fw * 0.115, fy + fh / 2, fh * 0.16, Math.PI - 0.68, Math.PI + 0.68);
  ctx.stroke();
  ctx.restore();

  // Tactical Player Dots (Left -> Right)
  const groups = {
    GK: roster.filter((r) => r.pos === 'GK'),
    DEF: roster.filter((r) => r.pos === 'DEF'),
    MID: roster.filter((r) => r.pos === 'MID'),
    FWD: roster.filter((r) => r.pos === 'FWD')
  };
  const drawPitchLine = (list, baseRatioX, posKey) => {
    const n = list.length;
    if (n === 0) return;
    const col = PES_COLORS_CANVAS[posKey] || PES_COLORS_CANVAS.MID;
    list.forEach((item, idx) => {
      const yRatio = n === 1 ? 0.50 : 0.18 + (idx * 0.64) / (n - 1);
      let xRatio = baseRatioX;
      if (posKey === 'DEF' && n >= 4) xRatio = (idx === 0 || idx === n - 1) ? baseRatioX + 0.05 : baseRatioX - 0.02;
      else if (posKey === 'MID' && n === 3) xRatio = idx === 1 ? baseRatioX - 0.05 : baseRatioX + 0.05;
      else if (posKey === 'MID' && n >= 4) xRatio = (idx === 0 || idx === n - 1) ? baseRatioX + 0.05 : baseRatioX - 0.03;
      else if (posKey === 'FWD' && n === 3) xRatio = idx === 1 ? baseRatioX + 0.06 : baseRatioX - 0.04;

      const dx = fx + fw * xRatio;
      const dy = fy + fh * yRatio;
      const dr = 11.5;

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.arc(dx + 2, dy + 2.5, dr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = col.dot;
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = col.rim;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.arc(dx - 3.5, dy - 3.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  };
  drawPitchLine(groups.GK, 0.06, 'GK');
  drawPitchLine(groups.DEF, 0.27, 'DEF');
  drawPitchLine(groups.MID, 0.52, 'MID');
  drawPitchLine(groups.FWD, 0.77, 'FWD');

  ctx.strokeStyle = 'rgba(180,210,175,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);

  cy += pitchWrapH;

  // 4. Dark Status Strip (Mini dots + Skuad.N + Avg.X,X)
  const statusBarH = 40;
  ctx.fillStyle = '#111217';
  ctx.fillRect(ix, cy, iw, statusBarH);
  roster.slice(0, 12).forEach((r, idx) => {
    const col = PES_COLORS_CANVAS[r.pos] || PES_COLORS_CANVAS.MID;
    const colX = ix + 18 + (idx % 6) * 18;
    const rowY = cy + (idx < 6 ? 13 : 27);
    ctx.fillStyle = col.dot;
    ctx.beginPath();
    ctx.arc(colX, rowY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });

  ctx.textAlign = 'right';
  ctx.font = '900 17px Inter, Arial, sans-serif';
  ctx.fillStyle = '#e4e4e7';
  const avgLabel = avgRating > 0 ? formatRatingComma(avgRating) : '-';
  ctx.fillText(`Skuad. ${roster.length}   Avg. ${avgLabel}`, ix + iw - 16, cy + 26);

  cy += statusBarH;

  // 5. Bar L1 | POSISI / RATING | R1
  const badgeMode = (store.pesTeamBadgeModes && store.pesTeamBadgeModes[String(team.id)]) || 'pos';
  const isRatingMode = badgeMode === 'rating';
  const subBarH = 34;
  drawMaroonBar(
    cy,
    subBarH,
    '◄ L1',
    isRatingMode ? 'RATING AKUMULASI' : 'POSISI PEMAIN',
    'R1 ►',
    '900 15px Inter, Arial, sans-serif'
  );
  cy += subBarH;

  // 6. Silver-Grey Roster Table (Klasik Winning Eleven / PES)
  const tableH = Math.max(rowH, h - (cy - y) - 2);
  const tblGrad = ctx.createLinearGradient(0, cy, 0, cy + tableH);
  tblGrad.addColorStop(0, '#a8aeb5');
  tblGrad.addColorStop(1, '#969ca4');
  ctx.fillStyle = tblGrad;
  ctx.fillRect(ix, cy, iw, tableH);

  if (roster.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3f3f46';
    ctx.font = '700 17px Inter, Arial, sans-serif';
    ctx.fillText('Belum ada pemain di tim ini', ix + iw / 2, cy + rowH / 2 + 6);
  } else {
    roster.forEach((item, idx) => {
      const ry = cy + idx * rowH;
      const col = PES_COLORS_CANVAS[item.pos] || PES_COLORS_CANVAS.MID;

      if (idx % 2 === 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.035)';
        ctx.fillRect(ix, ry, iw, rowH);
      }

      if (idx > 0) {
        ctx.fillStyle = '#5e636b';
        ctx.fillRect(ix, ry, iw, 1.8);
      }

      // Column 1: Position Badge OR Accumulated Player Rating Badge (via L1/R1)
      const badgeW = 76;
      const badgeH = rowH - 12;
      const bx = ix + 14;
      const by = ry + 6;
      roundRect(bx, by, badgeW, badgeH, 5);
      if (isRatingMode) {
        ctx.fillStyle = item.hasMatches ? getRatingBadgeHex(item.avgR) : '#3f3f46';
      } else {
        const bGrad = ctx.createLinearGradient(0, by, 0, by + badgeH);
        bGrad.addColorStop(0, '#272a33');
        bGrad.addColorStop(1, '#0d0e12');
        ctx.fillStyle = bGrad;
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = col.bar;
      ctx.fillRect(bx + 2, by + badgeH - 6.5, badgeW - 4, 5.5);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 19px Inter, Arial, sans-serif';
      const badgeText = isRatingMode ? (item.hasMatches ? formatRatingComma(item.avgR) : '-') : item.pos;
      ctx.fillText(badgeText, bx + badgeW / 2, by + badgeH / 2 + 4);

      // Column 2: Shirt Number
      const numColRight = bx + badgeW + 56;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#111216';
      ctx.font = '900 22px Inter, Arial, sans-serif';
      ctx.fillText(item.number, numColRight - 10, ry + rowH / 2 + 8);

      // Vertical separator
      ctx.fillStyle = 'rgba(30,33,40,0.42)';
      ctx.fillRect(numColRight, ry + 3, 2, rowH - 6);

      // Column 3: Player Name
      ctx.textAlign = 'left';
      ctx.fillStyle = '#090a0d';
      ctx.font = '800 24px Inter, Arial, sans-serif';
      ctx.fillText(item.name, numColRight + 16, ry + rowH / 2 + 8, iw - (numColRight - ix) - 28);
    });
  }

  ctx.restore();
  ctx.restore();
}

async function renderTeamsSquadPESCanvas(targetTeamId = '') {
  const week = getActiveWeek();
  if (!week || !Array.isArray(week.teams) || week.teams.length === 0) {
    showToast('Belum ada tim di pekan ini untuk diunduh.', 'error');
    return null;
  }

  const targetTeams = targetTeamId
    ? week.teams.filter((t) => String(t.id) === String(targetTeamId))
    : week.teams;

  if (targetTeams.length === 0) {
    showToast('Tim tidak ditemukan.', 'error');
    return null;
  }

  const careerMap = {};
  computePlayersStats(store.appState.weeks || []).forEach((s) => {
    careerMap[String(s.player.id)] = s;
  });

  const prepared = targetTeams.map((t) => buildTeamPESRosterData(t, careerMap));
  const sponsors = getActiveSponsors();
  const clubLogo = (store.appState && store.appState.clubLogo) || './assets/kpr-logo.png?v=2.16';
  const urlsToPreload = [
    clubLogo,
    ...targetTeams.map((t) => t.logo).filter(Boolean),
    ...getSponsorLogoUrls()
  ];
  const preloaded = await preloadImagesForCanvas(urlsToPreload);

  const isSingle = prepared.length === 1;
  const cols = isSingle ? 1 : 2;
  const pad = isSingle ? 40 : 48;
  const gap = 36;
  const cardW = isSingle ? 680 : 660;
  const rowH = 52;
  const W = pad * 2 + cols * cardW + (cols - 1) * gap;
  const headerH = 128;

  const rowHeights = [];
  const totalGridRows = Math.ceil(prepared.length / cols);
  for (let r = 0; r < totalGridRows; r++) {
    const slice = prepared.slice(r * cols, (r + 1) * cols);
    const maxPlayers = Math.max(1, ...slice.map((item) => item.roster.length));
    rowHeights.push(getPESCardHeight(maxPlayers, rowH));
  }
  const cardsBlockH = rowHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, totalGridRows - 1) * gap;

  const spMetrics = getSponsorBarMetrics(sponsors, W - pad * 2);
  const spSpace = spMetrics.height > 0 ? spMetrics.height + 28 : 0;
  const footerNoteH = 44;
  const H = pad + headerH + cardsBlockH + spSpace + footerNoteH + pad;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#140c14');
  bgGrad.addColorStop(0.5, '#0b0b0f');
  bgGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Top Header with Official KPR Crest
  const crestImg = await loadImgSafe(clubLogo, null);
  const crestSize = 72;
  const crestX = pad;
  const crestY = pad + 12;
  if (crestImg && crestImg.width > 0) {
    ctx.save();
    roundRect(crestX, crestY, crestSize, crestSize, 16);
    ctx.clip();
    ctx.drawImage(crestImg, crestX, crestY, crestSize, crestSize);
    ctx.restore();
    roundRect(crestX, crestY, crestSize, crestSize, 16);
    ctx.strokeStyle = 'rgba(236,72,153,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const textStartX = crestX + crestSize + 20;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f472b6';
  ctx.font = '900 15px Inter, Arial, sans-serif';
  ctx.fillText(isSingle ? 'OFFICIAL TEAM LINEUP' : 'OFFICIAL SQUAD DIVISION — ALL TEAMS', textStartX, pad + 34);

  ctx.fillStyle = '#ffffff';
  ctx.font = isSingle ? '900 30px Inter, Arial, sans-serif' : '900 36px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', textStartX, pad + 72);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 16px Inter, Arial, sans-serif';
  ctx.fillText(`${week.name} • ${week.date || ''} • ${week.venue || 'Kuin Mini Soccer Arena'}`, textStartX, pad + 98);

  // Draw PES/WE Team Cards row-by-row
  let cursorY = pad + headerH;
  for (let r = 0; r < totalGridRows; r++) {
    const slice = prepared.slice(r * cols, (r + 1) * cols);
    const rh = rowHeights[r];
    const rowTotalW = slice.length * cardW + (slice.length - 1) * gap;
    const startX = (W - rowTotalW) / 2;

    for (let c = 0; c < slice.length; c++) {
      await drawSinglePESCardOnCanvas(ctx, roundRect, loadImgSafe, slice[c], {
        x: startX + c * (cardW + gap),
        y: cursorY,
        w: cardW,
        h: rh,
        rowH
      });
    }
    cursorY += rh + gap;
  }

  // Official Sponsors & Official Partners Bar
  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: pad + headerH + cardsBlockH + 28,
      width: W - pad * 2
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS FC • Tactical Squad Board • Match Center V2', W / 2, H - 22);

  const safeTeamSlug = isSingle
    ? prepared[0].team.name.replace(/[^a-zA-Z0-9]+/g, '_')
    : 'Semua_Tim';

  const ratioSel = document.getElementById('squad-png-ratio-select');
  const activeRatio = (ratioSel && ratioSel.value) || store.squadPngRatio || 'auto';
  const preset = INSTAGRAM_RATIO_PRESETS[activeRatio];
  const finalCanvas = preset ? fitCanvasToPresetRatio(canvas, activeRatio) : canvas;
  const ratioSuffix = preset ? `_${preset.slug}` : '';

  let squadCaption = '';
  if (isSingle && prepared[0]) {
    const item = prepared[0];
    const lines = [
      `👕 *SKUAD ${item.team.name.toUpperCase()} — KUIN PARK RANGERS*`,
      `📅 ${week.name}${week.date ? ` (${week.date})` : ''} • Formasi ${item.formationStr}`,
      ``,
      ...item.roster.map((r, i) => `${i + 1}. ${r.name} [${r.pos}]`)
    ];
    squadCaption = lines.join('\n');
  } else {
    squadCaption = buildRsvpLineupWhatsAppText() || `👕 *PEMBAGIAN TIM — KUIN PARK RANGERS*\n📅 ${week.name}`;
  }

  return {
    canvas: finalCanvas,
    filename: `KPR_Skuad_${safeTeamSlug}${ratioSuffix}_${week.id}_${Date.now()}.png`,
    caption: squadCaption
  };
}

export async function downloadSingleTeamSquadPNG(teamId) {
  try {
    showToast('Menyiapkan gambar formasi tim (PNG)...', 'info');
    const res = await renderTeamsSquadPESCanvas(teamId);
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar formasi tim (PNG) berhasil diunduh!');
  } catch (err) {
    showToast('Gagal membuat gambar PNG tim.', 'error');
  }
}

export async function shareSingleTeamSquadToWA(teamId) {
  try {
    showToast('Menyiapkan gambar & keterangan tim untuk WhatsApp...', 'info');
    const res = await renderTeamsSquadPESCanvas(teamId);
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  } catch (err) {
    showToast('Gagal menyiapkan gambar tim untuk WhatsApp.', 'error');
  }
}

export async function downloadAllTeamsSquadPNG() {
  const btn = document.getElementById('btn-download-all-teams-png');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const res = await renderTeamsSquadPESCanvas('');
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar semua tim (PNG) berhasil diunduh!');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function shareAllTeamsSquadToWA() {
  const btn = document.getElementById('btn-share-all-teams-wa');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const res = await renderTeamsSquadPESCanvas('');
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function previewTeamsSquadPNG(teamId = '') {
  const btn = document.getElementById('btn-preview-all-teams-png');
  const orig = btn ? btn.innerHTML : '';
  if (btn && !teamId) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    const res = await renderTeamsSquadPESCanvas(teamId);
    if (!res || !res.canvas) return;
    lastPreviewPoster = {
      canvas: res.canvas,
      filename: res.filename,
      caption: res.caption
    };
    const imgEl = document.getElementById('png-preview-modal-img');
    const metaEl = document.getElementById('png-preview-modal-meta');
    if (imgEl) imgEl.src = res.canvas.toDataURL('image/png', 1.0);
    if (metaEl) {
      const w = res.canvas.width;
      const h = res.canvas.height;
      const orient = h >= w ? 'POTRAIT' : 'LANDSCAPE';
      metaEl.textContent = `${orient} • ${w} × ${h} px`;
    }
    openModal('modal-png-preview');
  } finally {
    if (btn && !teamId) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

// =========================================================
// EXPORT PNG: JADWAL MATCH PADA NEWS (EXACT 1030 × 1350 PX)
// =========================================================
async function renderNewsSchedulePosterCanvas(weekId = '') {
  const weeks = (store.appState && store.appState.weeks) || [];
  const week = (weekId ? weeks.find((w) => String(w.id) === String(weekId)) : null) || getActiveWeek();
  if (!week) return null;

  const matches = Array.isArray(week.matches) ? week.matches : [];
  if (matches.length === 0) {
    showToast('Belum ada jadwal pertandingan di pekan ini.', 'error');
    return null;
  }

  const W = 1030;
  const H = 1350;
  const pad = 42;
  const innerW = W - pad * 2;

  const sponsors = getActiveSponsors();
  const clubLogo = (store.appState && store.appState.clubLogo) || './assets/kpr-logo.png?v=2.16';
  const usedTeamsMap = new Map();
  const scheduled = matches.map((m, idx) => {
    const home = getTeamById(week, m.homeTeamId);
    const away = getTeamById(week, m.awayTeamId);
    if (home && home.id) usedTeamsMap.set(String(home.id), home);
    if (away && away.id) usedTeamsMap.set(String(away.id), away);
    return { num: idx + 1, home, away };
  });
  const displayTeams = Array.from(usedTeamsMap.values());

  const urlsToPreload = [
    clubLogo,
    ...displayTeams.map((t) => t.logo).filter(Boolean),
    ...getSponsorLogoUrls()
  ];
  const preloaded = await preloadImagesForCanvas(urlsToPreload);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  // Background gradient + soft accents
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#141a26');
  bg.addColorStop(0.45, '#101016');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glowTR = ctx.createRadialGradient(W * 0.88, 90, 20, W * 0.88, 90, 420);
  glowTR.addColorStop(0, 'rgba(56,189,248,0.18)');
  glowTR.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = glowTR;
  ctx.fillRect(0, 0, W, H);

  const glowBL = ctx.createRadialGradient(W * 0.14, H - 180, 20, W * 0.14, H - 180, 420);
  glowBL.addColorStop(0, 'rgba(236,72,153,0.16)');
  glowBL.addColorStop(1, 'rgba(236,72,153,0)');
  ctx.fillStyle = glowBL;
  ctx.fillRect(0, 0, W, H);

  // Top Header Card
  const headerY = 36;
  const headerH = 128;
  roundRect(pad, headerY, innerW, headerH, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,189,248,0.32)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const crestSize = 84;
  const crestX = pad + 22;
  const crestY = headerY + (headerH - crestSize) / 2;
  const crestImg = await loadImgSafe(clubLogo, null);
  if (crestImg && crestImg.width > 0) {
    ctx.save();
    roundRect(crestX, crestY, crestSize, crestSize, 18);
    ctx.clip();
    ctx.drawImage(crestImg, crestX, crestY, crestSize, crestSize);
    ctx.restore();
    roundRect(crestX, crestY, crestSize, crestSize, 18);
    ctx.strokeStyle = 'rgba(236,72,153,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const tx = crestX + crestSize + 22;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 15px Inter, Arial, sans-serif';
  ctx.fillText('OFFICIAL MATCHDAY SCHEDULE', tx, headerY + 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', tx, headerY + 78);

  ctx.fillStyle = '#d4d4d8';
  ctx.font = '700 17px Inter, Arial, sans-serif';
  const metaLine = `${week.name}${week.date ? ` • ${week.date}` : ''}${week.venue ? ` • ${week.venue}` : ''}`;
  ctx.fillText(metaLine, tx, headerY + 106, innerW - (tx - pad) - 24);

  // Participating Teams Strip
  let curY = headerY + headerH + 18;
  if (displayTeams.length > 0) {
    const pillH = 44;
    const pillGap = 12;
    const maxPillW = Math.min(220, Math.floor((innerW - (displayTeams.length - 1) * pillGap) / displayTeams.length));
    const totalStripW = displayTeams.length * maxPillW + (displayTeams.length - 1) * pillGap;
    let px = (W - totalStripW) / 2;

    for (const t of displayTeams) {
      roundRect(px, curY, maxPillW, pillH, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fill();
      ctx.strokeStyle = t.color || 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cSize = 28;
      const cx = px + 10;
      const cy = curY + (pillH - cSize) / 2;
      const tImg = t.logo ? await loadImgSafe(t.logo, null) : null;
      if (tImg && tImg.width > 0) {
        ctx.save();
        roundRect(cx, cy, cSize, cSize, 7);
        ctx.clip();
        ctx.drawImage(tImg, cx, cy, cSize, cSize);
        ctx.restore();
      } else {
        roundRect(cx, cy, cSize, cSize, 7);
        ctx.fillStyle = t.color || '#ec4899';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 11px Inter, Arial, sans-serif';
        ctx.fillText(getTeamInitials(t.name), cx + cSize / 2, cy + 18);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#f4f4f5';
      ctx.font = '800 15px Inter, Arial, sans-serif';
      ctx.fillText(t.name, cx + cSize + 9, curY + 28, maxPillW - cSize - 24);
      px += maxPillW + pillGap;
    }
    curY += pillH + 18;
  }

  // Reserve space for Sponsors + Official Partners + Footer Note at bottom
  const hasSponsors = hasFooterBrandItems(sponsors);
  const spMetrics = hasSponsors ? getSponsorBarMetrics(sponsors, innerW) : { height: 0 };
  const footerNoteH = 38;
  const spBottomGap = hasSponsors ? spMetrics.height + 24 : 0;
  const scheduleBoxBottom = H - footerNoteH - spBottomGap - 18;
  const scheduleBoxY = curY;
  const scheduleBoxH = Math.max(360, scheduleBoxBottom - scheduleBoxY);

  // Schedule Container Card
  roundRect(pad, scheduleBoxY, innerW, scheduleBoxH, 24);
  ctx.fillStyle = 'rgba(18,18,24,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Schedule Card Header Strip
  const secBarH = 48;
  ctx.save();
  roundRect(pad, scheduleBoxY, innerW, secBarH, 24);
  ctx.clip();
  ctx.fillStyle = 'rgba(56,189,248,0.13)';
  ctx.fillRect(pad, scheduleBoxY, innerW, secBarH);
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(pad, scheduleBoxY + secBarH, innerW, 1.5);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 18px Inter, Arial, sans-serif';
  ctx.fillText(`JADWAL PERTANDINGAN — ${week.name.toUpperCase()}`, pad + 22, scheduleBoxY + 31, innerW - 180);

  roundRect(pad + innerW - 134, scheduleBoxY + 10, 114, 28, 14);
  ctx.fillStyle = 'rgba(56,189,248,0.22)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,189,248,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#bae6fd';
  ctx.font = '900 13px Inter, Arial, sans-serif';
  ctx.fillText(`${scheduled.length} MATCH`, pad + innerW - 77, scheduleBoxY + 29);

  // Match Rows (1 column for <= 12 matches, 2 columns for > 12 matches)
  const listPadX = 20;
  const listPadY = 16;
  const listX = pad + listPadX;
  const listY = scheduleBoxY + secBarH + listPadY;
  const listW = innerW - listPadX * 2;
  const listH = scheduleBoxH - secBarH - listPadY * 2;

  const useTwoCols = scheduled.length > 12;
  const cols = useTwoCols ? 2 : 1;
  const rowsCount = Math.ceil(scheduled.length / cols);
  const gapX = 14;
  const gapY = rowsCount <= 10 ? 10 : 8;
  const colW = Math.floor((listW - (cols - 1) * gapX) / cols);
  const maxRowH = useTwoCols ? 54 : 64;
  const rowH = Math.max(36, Math.min(maxRowH, Math.floor((listH - (rowsCount - 1) * gapY) / rowsCount)));
  const totalContentH = rowsCount * rowH + (rowsCount - 1) * gapY;
  const startListY = listY + Math.max(0, Math.floor((listH - totalContentH) / 2));

  const drawTeamMiniCrest = async (team, x, y, size) => {
    const img = team && team.logo ? await loadImgSafe(team.logo, null) : null;
    if (img && img.width > 0) {
      ctx.save();
      roundRect(x, y, size, size, Math.round(size * 0.25));
      ctx.clip();
      ctx.drawImage(img, x, y, size, size);
      ctx.restore();
      roundRect(x, y, size, size, Math.round(size * 0.25));
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      roundRect(x, y, size, size, Math.round(size * 0.25));
      ctx.fillStyle = (team && team.color) || '#ec4899';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(10, Math.round(size * 0.36))}px Inter, Arial, sans-serif`;
      ctx.fillText(getTeamInitials((team && team.name) || 'KPR'), x + size / 2, y + size * 0.64);
    }
  };

  for (let i = 0; i < scheduled.length; i++) {
    const m = scheduled[i];
    const colIdx = useTwoCols ? i % 2 : 0;
    const rowIdx = useTwoCols ? Math.floor(i / 2) : i;
    const rx = listX + colIdx * (colW + gapX);
    const ry = startListY + rowIdx * (rowH + gapY);

    roundRect(rx, ry, colW, rowH, 14);
    ctx.fillStyle = rowIdx % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.025)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Match Number Badge
    const numW = useTwoCols ? 54 : 76;
    const numH = Math.min(32, rowH - 12);
    const numX = rx + 12;
    const numY = ry + (rowH - numH) / 2;
    roundRect(numX, numY, numW, numH, 9);
    ctx.fillStyle = 'rgba(14,165,233,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56,189,248,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = useTwoCols ? '900 12px Inter, Arial, sans-serif' : '900 15px Inter, Arial, sans-serif';
    ctx.fillText(`M#${m.num}`, numX + numW / 2, numY + numH / 2 + (useTwoCols ? 4 : 5));

    // Center VS Pill
    const areaLeft = numX + numW + 14;
    const areaRight = rx + colW - 16;
    const centerX = (areaLeft + areaRight) / 2;
    const vsW = useTwoCols ? 40 : 54;
    const vsH = Math.min(30, rowH - 14);
    roundRect(centerX - vsW / 2, ry + (rowH - vsH) / 2, vsW, vsH, 9);
    ctx.fillStyle = 'rgba(236,72,153,0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,72,153,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f9a8d4';
    ctx.font = useTwoCols ? '900 11px Inter, Arial, sans-serif' : '900 14px Inter, Arial, sans-serif';
    ctx.fillText('VS', centerX, ry + rowH / 2 + (useTwoCols ? 4 : 5));

    const crestSz = Math.min(useTwoCols ? 26 : 36, rowH - 12);
    const crestGap = useTwoCols ? 8 : 12;
    const homeCrestX = centerX - vsW / 2 - crestGap - crestSz;
    const awayCrestX = centerX + vsW / 2 + crestGap;
    const crestRowY = ry + (rowH - crestSz) / 2;

    await drawTeamMiniCrest(m.home, homeCrestX, crestRowY, crestSz);
    await drawTeamMiniCrest(m.away, awayCrestX, crestRowY, crestSz);

    const nameFont = useTwoCols ? '800 14px Inter, Arial, sans-serif' : '800 20px Inter, Arial, sans-serif';
    const nameOffsetY = useTwoCols ? 5 : 7;
    const homeMaxW = Math.max(40, homeCrestX - areaLeft - 10);
    const awayMaxW = Math.max(40, areaRight - (awayCrestX + crestSz + 10));

    ctx.fillStyle = '#ffffff';
    ctx.font = nameFont;
    ctx.textAlign = 'right';
    ctx.fillText(m.home.name, homeCrestX - 10, ry + rowH / 2 + nameOffsetY, homeMaxW);

    ctx.textAlign = 'left';
    ctx.fillText(m.away.name, awayCrestX + crestSz + 10, ry + rowH / 2 + nameOffsetY, awayMaxW);
  }

  // Official Sponsors & Official Partners Bar
  if (hasSponsors) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: scheduleBoxY + scheduleBoxH + 16,
      width: innerW
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS FC • Official Matchday Schedule • Match Center V2', W / 2, H - 18);

  const captionLines = [
    `📅 *JADWAL MATCH — KUIN PARK RANGERS*`,
    `🏆 ${week.name}${week.date ? ` (${week.date})` : ''}`,
    week.venue ? `📍 ${week.venue}` : '',
    ``,
    ...scheduled.map((m) => `${m.num}. ${m.home.name} vs ${m.away.name}`)
  ].filter((l) => l !== '');

  return {
    canvas,
    filename: `KPR_Jadwal_Match_${week.id}_1030x1350_${Date.now()}.png`,
    caption: captionLines.join('\n')
  };
}

export async function downloadNewsSchedulePNG(weekId = '') {
  const btn = document.getElementById('btn-download-news-schedule-png');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-xs"></i>`;
  }
  try {
    const res = await renderNewsSchedulePosterCanvas(weekId);
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar Jadwal Match (1030×1350 px) berhasil diunduh!');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function previewNewsSchedulePNG(weekId = '') {
  const btn = document.getElementById('btn-preview-news-schedule-png');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-xs"></i>`;
  }
  try {
    const res = await renderNewsSchedulePosterCanvas(weekId);
    if (!res || !res.canvas) return;
    lastPreviewPoster = {
      canvas: res.canvas,
      filename: res.filename,
      caption: res.caption
    };
    const imgEl = document.getElementById('png-preview-modal-img');
    const metaEl = document.getElementById('png-preview-modal-meta');
    if (imgEl) imgEl.src = res.canvas.toDataURL('image/png', 1.0);
    if (metaEl) {
      const w = res.canvas.width;
      const h = res.canvas.height;
      metaEl.textContent = `POTRAIT • ${w} × ${h} px`;
    }
    openModal('modal-png-preview');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export async function shareNewsScheduleToWA(weekId = '') {
  const btn = document.getElementById('btn-share-news-schedule-wa');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-xs"></i>`;
  }
  try {
    const res = await renderNewsSchedulePosterCanvas(weekId);
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

// =========================================================
// EXPORT PNG PER BAGIAN (TAB MATCH & TAB REKAP)
// Klasemen Tim, Statistik Pemain, & Tabel Kebobolan Kiper
// =========================================================
async function renderStandingsTablePosterCanvas(standings, title, subtitle, filenameSlug) {
  const sponsors = getActiveSponsors();
  const clubLogo = (store.appState && store.appState.clubLogo) || './assets/kpr-logo.png?v=2.16';
  const preloaded = await preloadImagesForCanvas([
    clubLogo,
    ...standings.map((s) => s.logo).filter(Boolean),
    ...getSponsorLogoUrls()
  ]);

  const W = 1080;
  const pad = 44;
  const innerW = W - pad * 2;
  const headerH = 124;
  const rowH = 56;
  const tableH = 52 + Math.max(1, standings.length) * rowH + 14;
  const spMetrics = hasFooterBrandItems(sponsors) ? getSponsorBarMetrics(sponsors, innerW) : { height: 0 };
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 28 : 0;
  const H = pad + headerH + 20 + tableH + spExtra + 52 + pad;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#19101d');
  bg.addColorStop(0.5, '#101016');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const crestImg = await loadImgSafe(clubLogo, null);
  if (crestImg && crestImg.width > 0) {
    ctx.save();
    roundRect(pad, pad + 16, 76, 76, 18);
    ctx.clip();
    ctx.drawImage(crestImg, pad, pad + 16, 76, 76);
    ctx.restore();
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f472b6';
  ctx.font = '900 14px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS • KLASEMEN TIM', pad + 94, pad + 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.fillText(title, pad + 94, pad + 76, innerW - 110);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 16px Inter, Arial, sans-serif';
  ctx.fillText(subtitle, pad + 94, pad + 102, innerW - 110);

  const boxY = pad + headerH + 20;
  roundRect(pad, boxY, innerW, tableH, 20);
  ctx.fillStyle = 'rgba(20,20,26,0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cols = [
    { label: '#', x: pad + 30, align: 'center' },
    { label: 'NAMA TIM', x: pad + 72, align: 'left' },
    { label: 'MAIN', x: pad + 510, align: 'center' },
    { label: 'M', x: pad + 580, align: 'center' },
    { label: 'S', x: pad + 640, align: 'center' },
    { label: 'K', x: pad + 700, align: 'center' },
    { label: 'GM', x: pad + 765, align: 'center' },
    { label: 'GK', x: pad + 825, align: 'center' },
    { label: 'SG', x: pad + 885, align: 'center' },
    { label: 'POIN', x: pad + 950, align: 'center' }
  ];

  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fillRect(pad + 1, boxY + 1, innerW - 2, 46);
  ctx.font = '900 13px Inter, Arial, sans-serif';
  cols.forEach((c) => {
    ctx.textAlign = c.align;
    ctx.fillStyle = c.label === 'POIN' ? '#f472b6' : '#a1a1aa';
    ctx.fillText(c.label, c.x, boxY + 30);
  });

  if (standings.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#71717a';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText('Belum ada data klasemen.', W / 2, boxY + 86);
  } else {
    for (let i = 0; i < standings.length; i++) {
      const s = standings[i];
      const ry = boxY + 52 + i * rowH;
      if (i % 2 === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect(pad + 2, ry, innerW - 4, rowH);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = i === 0 ? '#fbbf24' : '#a1a1aa';
      ctx.font = '900 17px Inter, Arial, sans-serif';
      ctx.fillText(String(i + 1), cols[0].x, ry + 34);

      const tImg = s.logo ? await loadImgSafe(s.logo, null) : null;
      const cx = pad + 68;
      const cy = ry + 12;
      if (tImg && tImg.width > 0) {
        ctx.save();
        roundRect(cx, cy, 32, 32, 8);
        ctx.clip();
        ctx.drawImage(tImg, cx, cy, 32, 32);
        ctx.restore();
      } else {
        roundRect(cx, cy, 32, 32, 8);
        ctx.fillStyle = s.color || '#ec4899';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 12px Inter, Arial, sans-serif';
        ctx.fillText(getTeamInitials(s.name), cx + 16, cy + 21);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px Inter, Arial, sans-serif';
      ctx.fillText(s.name, cx + 44, ry + 34, 360);

      const sg = s.gf - s.ga;
      const vals = [
        [String(s.p), '#d4d4d8'],
        [String(s.w), '#34d399'],
        [String(s.d), '#a1a1aa'],
        [String(s.l), '#fb7185'],
        [String(s.gf), '#d4d4d8'],
        [String(s.ga), '#d4d4d8'],
        [`${sg > 0 ? '+' : ''}${sg}`, sg >= 0 ? '#34d399' : '#fb7185'],
        [String(s.pts), '#f472b6']
      ];
      vals.forEach(([txt, color], vi) => {
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.font = vi === 7 ? '900 20px Inter, Arial, sans-serif' : '700 16px Inter, Arial, sans-serif';
        ctx.fillText(txt, cols[vi + 2].x, ry + 34);
      });
    }
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: boxY + tableH + 18,
      width: innerW
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS FC • Klasemen Resmi • Match Center V2', W / 2, H - 22);

  const captionLines = [
    `🏆 *KLASEMEN TIM — KUIN PARK RANGERS*`,
    `📌 ${subtitle}`,
    ``,
    ...standings.map((s, idx) => {
      const sg = s.gf - s.ga;
      return `${idx + 1}. *${s.name}* — *${s.pts} pts* (${s.w}M/${s.d}S/${s.l}K • SG ${sg >= 0 ? '+' : ''}${sg})`;
    })
  ];

  return {
    canvas,
    filename: `KPR_Klasemen_${filenameSlug}_${Date.now()}.png`,
    caption: captionLines.join('\n')
  };
}

async function renderPlayersTablePosterCanvas(players, title, subtitle, filenameSlug, photoWeek = null) {
  const sponsors = getActiveSponsors();
  const clubLogo = (store.appState && store.appState.clubLogo) || './assets/kpr-logo.png?v=2.16';
  const list = (players || []).slice(0, 32);
  const resolvedWeek = photoWeek || getActiveWeek();
  const resolveRowPhoto = (r) =>
    r && r.player
      ? getPlayerPhotoForTeam(
          r.player,
          r.weekTeamName || r.weekTeamColor ? { name: r.weekTeamName, color: r.weekTeamColor } : null,
          resolvedWeek,
          r.primaryPos
        )
      : '';
  const preloaded = await preloadImagesForCanvas([
    clubLogo,
    ...list.map(resolveRowPhoto).filter(Boolean),
    ...getSponsorLogoUrls()
  ]);

  const W = 1220;
  const pad = 40;
  const innerW = W - pad * 2;
  const headerH = 118;
  const rowH = 50;
  const tableH = 48 + Math.max(1, list.length) * rowH + 12;
  const spMetrics = hasFooterBrandItems(sponsors) ? getSponsorBarMetrics(sponsors, innerW) : { height: 0 };
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 28 : 0;
  const H = pad + headerH + 18 + tableH + spExtra + 46 + pad;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#18101c');
  bg.addColorStop(0.5, '#101016');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const crestImg = await loadImgSafe(clubLogo, null);
  if (crestImg && crestImg.width > 0) {
    ctx.save();
    roundRect(pad, pad + 14, 74, 74, 18);
    ctx.clip();
    ctx.drawImage(crestImg, pad, pad + 14, 74, 74);
    ctx.restore();
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f472b6';
  ctx.font = '900 14px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS • STATISTIK PEMAIN', pad + 92, pad + 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Inter, Arial, sans-serif';
  ctx.fillText(title, pad + 92, pad + 72, innerW - 110);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 15px Inter, Arial, sans-serif';
  ctx.fillText(subtitle, pad + 92, pad + 98, innerW - 110);

  const boxY = pad + headerH + 18;
  roundRect(pad, boxY, innerW, tableH, 20);
  ctx.fillStyle = 'rgba(20,20,26,0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cols = [
    { label: '#', x: pad + 26, align: 'center' },
    { label: 'PEMAIN', x: pad + 62, align: 'left' },
    { label: 'MAIN', x: pad + 445, align: 'center' },
    { label: 'M', x: pad + 505, align: 'center' },
    { label: 'S', x: pad + 555, align: 'center' },
    { label: 'K', x: pad + 605, align: 'center' },
    { label: 'GOAL', x: pad + 665, align: 'center' },
    { label: 'AST', x: pad + 725, align: 'center' },
    { label: 'CS', x: pad + 785, align: 'center' },
    { label: 'KK/KM', x: pad + 855, align: 'center' },
    { label: 'MOTM', x: pad + 930, align: 'center' },
    { label: 'AVG', x: pad + 1015, align: 'center' },
    { label: 'POIN', x: pad + 1100, align: 'center' }
  ];

  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fillRect(pad + 1, boxY + 1, innerW - 2, 44);
  ctx.font = '900 12px Inter, Arial, sans-serif';
  cols.forEach((c) => {
    ctx.textAlign = c.align;
    ctx.fillStyle = c.label === 'POIN' ? '#f472b6' : c.label === 'AVG' ? '#38bdf8' : c.label === 'MOTM' ? '#fbbf24' : '#a1a1aa';
    ctx.fillText(c.label, c.x, boxY + 28);
  });

  if (list.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#71717a';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText('Belum ada data statistik pemain.', W / 2, boxY + 84);
  } else {
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const ry = boxY + 48 + i * rowH;
      if (i % 2 === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect(pad + 2, ry, innerW - 4, rowH);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = i < 3 ? '#fbbf24' : '#a1a1aa';
      ctx.font = '900 15px Inter, Arial, sans-serif';
      ctx.fillText(String(i + 1), cols[0].x, ry + 31);

      const fb = buildAvatarDataUri(r.player.name, r.weekTeamColor || '#ec4899');
      const av = await loadImgSafe(resolveRowPhoto(r) || fb, fb);
      if (av) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pad + 76, ry + rowH / 2, 16, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(av, pad + 60, ry + rowH / 2 - 16, 32, 32);
        ctx.restore();
      }

      const roles = ['GK', 'DEF', 'MID', 'FWD'].filter((pos) => r.posCounts && r.posCounts[pos] > 0);
      const subTag = `${roles.length > 1 ? roles.join('/') : r.primaryPos}${r.weekTeamName ? ` • ${r.weekTeamName}` : ''}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 15px Inter, Arial, sans-serif';
      ctx.fillText(r.player.name, pad + 102, ry + 23, 310);
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '600 11px Inter, Arial, sans-serif';
      ctx.fillText(subTag, pad + 102, ry + 39, 310);

      const numCols = [
        [String(r.matches), '#d4d4d8'],
        [String(r.wins), '#34d399'],
        [String(r.draws), '#a1a1aa'],
        [String(r.losses), '#fb7185'],
        [String(r.goals), '#6ee7b7'],
        [String(r.assists), '#38bdf8'],
        [String(r.cleanSheets), '#2dd4bf'],
        [`${r.yellowCards}/${r.redCards}`, '#facc15'],
        [String(r.motmCount), '#fbbf24']
      ];
      numCols.forEach(([txt, color], ni) => {
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.font = '700 15px Inter, Arial, sans-serif';
        ctx.fillText(txt, cols[ni + 2].x, ry + 31);
      });

      roundRect(cols[11].x - 26, ry + 12, 52, 26, 13);
      ctx.fillStyle = getRatingBadgeHex(r.avgRating);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px Inter, Arial, sans-serif';
      ctx.fillText(formatRatingComma(r.avgRating), cols[11].x, ry + 30);

      ctx.fillStyle = '#f472b6';
      ctx.font = '900 18px Inter, Arial, sans-serif';
      ctx.fillText(String(r.points), cols[12].x, ry + 31);
    }
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: boxY + tableH + 18,
      width: innerW
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS FC • Statistik Pemain • Match Center V2', W / 2, H - 20);

  const captionLines = [
    `📊 *${title.toUpperCase()} — KUIN PARK RANGERS*`,
    `📌 ${subtitle}`,
    ``,
    ...list.slice(0, 10).map(
      (r, i) => `${i + 1}. *${r.player.name}* — ${r.points} pts (${r.goals}G/${r.assists}A/${r.cleanSheets}CS • Avg ${formatRatingComma(r.avgRating)})`
    )
  ];

  return {
    canvas,
    filename: `KPR_Statistik_Pemain_${filenameSlug}_${Date.now()}.png`,
    caption: captionLines.join('\n')
  };
}

async function renderGoalkeepersTablePosterCanvas(goalkeepers, title, subtitle, filenameSlug, showWeeksMeta = false, photoWeek = null) {
  const sponsors = getActiveSponsors();
  const clubLogo = (store.appState && store.appState.clubLogo) || './assets/kpr-logo.png?v=2.16';
  const list = (goalkeepers || []).slice(0, 24);
  const resolvedWeek = photoWeek || getActiveWeek();
  const resolveGkPhoto = (r) =>
    r && r.player
      ? getPlayerPhotoForTeam(
          r.player,
          r.weekTeamName || r.weekTeamColor ? { name: r.weekTeamName, color: r.weekTeamColor } : null,
          resolvedWeek,
          'GK'
        )
      : '';
  const preloaded = await preloadImagesForCanvas([
    clubLogo,
    ...list.map(resolveGkPhoto).filter(Boolean),
    ...getSponsorLogoUrls()
  ]);

  const W = 1080;
  const pad = 42;
  const innerW = W - pad * 2;
  const headerH = 120;
  const rowH = 56;
  const tableH = 48 + Math.max(1, list.length) * rowH + 14;
  const spMetrics = hasFooterBrandItems(sponsors) ? getSponsorBarMetrics(sponsors, innerW) : { height: 0 };
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 28 : 0;
  const H = pad + headerH + 18 + tableH + spExtra + 48 + pad;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f1b24');
  bg.addColorStop(0.5, '#101016');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const crestImg = await loadImgSafe(clubLogo, null);
  if (crestImg && crestImg.width > 0) {
    ctx.save();
    roundRect(pad, pad + 14, 74, 74, 18);
    ctx.clip();
    ctx.drawImage(crestImg, pad, pad + 14, 74, 74);
    ctx.restore();
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#22d3ee';
  ctx.font = '900 14px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS • STATISTIK KIPER (GK)', pad + 92, pad + 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Inter, Arial, sans-serif';
  ctx.fillText(title, pad + 92, pad + 72, innerW - 110);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 15px Inter, Arial, sans-serif';
  ctx.fillText(subtitle, pad + 92, pad + 98, innerW - 110);

  const boxY = pad + headerH + 18;
  roundRect(pad, boxY, innerW, tableH, 20);
  ctx.fillStyle = 'rgba(20,20,26,0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34,211,238,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cols = [
    { label: '#', x: pad + 28, align: 'center' },
    { label: 'KIPER (GK)', x: pad + 66, align: 'left' },
    { label: 'MAIN GK', x: pad + 475, align: 'center' },
    { label: 'M-S-K', x: pad + 565, align: 'center' },
    { label: 'KEBOBOLAN', x: pad + 670, align: 'center' },
    { label: 'KEB/MATCH', x: pad + 775, align: 'center' },
    { label: 'CLEAN SHEET', x: pad + 875, align: 'center' },
    { label: 'AVG GK', x: pad + 960, align: 'center' }
  ];

  ctx.fillStyle = 'rgba(34,211,238,0.08)';
  ctx.fillRect(pad + 1, boxY + 1, innerW - 2, 44);
  ctx.font = '900 12px Inter, Arial, sans-serif';
  cols.forEach((c) => {
    ctx.textAlign = c.align;
    ctx.fillStyle = c.label === 'KEBOBOLAN' ? '#fb7185' : c.label === 'CLEAN SHEET' ? '#34d399' : c.label === 'AVG GK' ? '#22d3ee' : '#a1a1aa';
    ctx.fillText(c.label, c.x, boxY + 28);
  });

  if (list.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#71717a';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText('Belum ada data kiper (GK) untuk ditampilkan.', W / 2, boxY + 86);
  } else {
    for (let i = 0; i < list.length; i++) {
      const gk = list[i];
      const ry = boxY + 48 + i * rowH;
      if (i % 2 === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect(pad + 2, ry, innerW - 4, rowH);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = i === 0 ? '#22d3ee' : '#a1a1aa';
      ctx.font = '900 16px Inter, Arial, sans-serif';
      ctx.fillText(String(i + 1), cols[0].x, ry + 34);

      const fb = buildAvatarDataUri(gk.player.name, gk.weekTeamColor || '#06b6d4');
      const av = await loadImgSafe(resolveGkPhoto(gk) || fb, fb);
      if (av) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pad + 80, ry + rowH / 2, 18, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(av, pad + 62, ry + rowH / 2 - 18, 36, 36);
        ctx.restore();
      }

      const subMeta = showWeeksMeta && gk.gkWeeks && gk.gkWeeks.length > 0
        ? `GK: ${gk.gkWeeks.join(', ')}`
        : (gk.weekTeamName ? `GK • ${gk.weekTeamName}` : 'Posisi GK');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 16px Inter, Arial, sans-serif';
      ctx.fillText(gk.player.name, pad + 110, ry + 25, 315);
      ctx.fillStyle = '#67e8f9';
      ctx.font = '600 11.5px Inter, Arial, sans-serif';
      ctx.fillText(subMeta, pad + 110, ry + 42, 315);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#e4e4e7';
      ctx.font = '700 16px Inter, Arial, sans-serif';
      ctx.fillText(String(gk.gkMatches), cols[2].x, ry + 34);
      ctx.fillStyle = '#a1a1aa';
      ctx.fillText(`${gk.gkWins}-${gk.gkDraws}-${gk.gkLosses}`, cols[3].x, ry + 34);
      ctx.fillStyle = '#fb7185';
      ctx.font = '900 19px Inter, Arial, sans-serif';
      ctx.fillText(String(gk.gkConceded), cols[4].x, ry + 34);
      ctx.fillStyle = '#fcd34d';
      ctx.font = '800 15px Inter, Arial, sans-serif';
      ctx.fillText(gk.gkAvgConceded.toFixed(2).replace('.', ','), cols[5].x, ry + 34);
      ctx.fillStyle = '#34d399';
      ctx.font = '900 19px Inter, Arial, sans-serif';
      ctx.fillText(String(gk.gkCleanSheets), cols[6].x, ry + 34);

      roundRect(cols[7].x - 26, ry + 15, 52, 26, 13);
      ctx.fillStyle = getRatingBadgeHex(gk.gkAvgRating);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px Inter, Arial, sans-serif';
      ctx.fillText(formatRatingComma(gk.gkAvgRating), cols[7].x, ry + 33);
    }
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: boxY + tableH + 18,
      width: innerW
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 13px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS FC • Rekap Kebobolan & Clean Sheet Kiper • Match Center V2', W / 2, H - 20);

  const captionLines = [
    `🧤 *${title.toUpperCase()} — KUIN PARK RANGERS*`,
    `📌 ${subtitle}`,
    ``,
    ...list.map(
      (gk, i) => `${i + 1}. *${gk.player.name}* — Kebobolan *${gk.gkConceded}* (${gk.gkMatches}L, ${gk.gkAvgConceded.toFixed(2).replace('.', ',')}/L) • *${gk.gkCleanSheets} CS* • Avg ${formatRatingComma(gk.gkAvgRating)}`
    )
  ];

  return {
    canvas,
    filename: `KPR_Kiper_Kebobolan_${filenameSlug}_${Date.now()}.png`,
    caption: captionLines.join('\n')
  };
}

function showCanvasInPreviewModal(res) {
  if (!res || !res.canvas) return;
  lastPreviewPoster = {
    canvas: res.canvas,
    filename: res.filename,
    caption: res.caption
  };
  const imgEl = document.getElementById('png-preview-modal-img');
  const metaEl = document.getElementById('png-preview-modal-meta');
  if (imgEl) imgEl.src = res.canvas.toDataURL('image/png', 1.0);
  if (metaEl) {
    const w = res.canvas.width;
    const h = res.canvas.height;
    const orient = h >= w ? 'POTRAIT' : 'LANDSCAPE';
    metaEl.textContent = `${orient} • ${w} × ${h} px`;
  }
  openModal('modal-png-preview');
}

async function runIconButtonExport(btnId, fn) {
  const btn = btnId ? document.getElementById(btnId) : null;
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-xs"></i>`;
  }
  try {
    await fn();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

async function buildMatchSectionCanvas(kind) {
  const week = getActiveWeek();
  if (!week) return null;
  const activeMatch = (week.matches || []).find((m) => m.id === store.appState.activeMatchId) || (week.matches || [])[0] || null;
  const bundle = getMatchWeekFilteredStats(week, activeMatch);
  const slug = `${week.id}_${bundle.filterValue}`;
  if (kind === 'goalkeepers') {
    return renderGoalkeepersTablePosterCanvas(
      bundle.goalkeepers,
      `Tabel Kebobolan Kiper`,
      `${week.name} • Filter: ${bundle.filterLabel}`,
      slug,
      false
    );
  }
  return renderPlayersTablePosterCanvas(
    bundle.players,
    `Statistik Pemain — ${week.name}`,
    `Filter: ${bundle.filterLabel} • Menang = 3 Poin, Imbang = 1 Poin`,
    slug
  );
}

export async function previewMatchPlayersTablePNG() {
  await runIconButtonExport('btn-preview-match-players-png', async () => {
    const res = await buildMatchSectionCanvas('players');
    showCanvasInPreviewModal(res);
  });
}

export async function downloadMatchPlayersTablePNG() {
  await runIconButtonExport('btn-download-match-players-png', async () => {
    const res = await buildMatchSectionCanvas('players');
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar Statistik Pemain (PNG) berhasil diunduh!');
  });
}

export async function shareMatchPlayersTableToWA() {
  await runIconButtonExport('btn-share-match-players-wa', async () => {
    const res = await buildMatchSectionCanvas('players');
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  });
}

export async function previewMatchGoalkeepersTablePNG() {
  await runIconButtonExport('btn-preview-match-gk-png', async () => {
    const res = await buildMatchSectionCanvas('goalkeepers');
    showCanvasInPreviewModal(res);
  });
}

export async function downloadMatchGoalkeepersTablePNG() {
  await runIconButtonExport('btn-download-match-gk-png', async () => {
    const res = await buildMatchSectionCanvas('goalkeepers');
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar Tabel Kebobolan Kiper (PNG) berhasil diunduh!');
  });
}

export async function shareMatchGoalkeepersTableToWA() {
  await runIconButtonExport('btn-share-match-gk-wa', async () => {
    const res = await buildMatchSectionCanvas('goalkeepers');
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  });
}

async function buildRecapSectionCanvas(section) {
  if (section === 'full') return renderRecapPosterCanvas();
  const sel = document.getElementById('recap-week-filter');
  const sortSel = document.getElementById('recap-sort-by');
  const scope = sel ? sel.value : 'ALL';
  const sortBy = sortSel ? sortSel.value : 'points';
  const { targetWeeks, scopeLabel, isMultiWeek } = resolveRecapScopeWeeks(store.appState.weeks || [], scope);
  const scopeTitle = scope === 'ALL' ? 'Akumulasi Semua Pekan' : scopeLabel;
  const slug = scope === 'ALL' ? 'SemuaPekan' : scope.replace(/[^a-zA-Z0-9_-]/g, '_');
  const photoWeek = !isMultiWeek && targetWeeks[0] ? targetWeeks[0] : getActiveWeek();

  if (section === 'standings') {
    let standings = computeStandings(targetWeeks);
    if (isMultiWeek) standings = standings.filter((s) => s.p > 0);
    return renderStandingsTablePosterCanvas(standings, `Klasemen Tim`, scopeTitle, slug);
  }
  if (section === 'goalkeepers') {
    const goalkeepers = computeGoalkeeperStats(targetWeeks);
    return renderGoalkeepersTablePosterCanvas(
      goalkeepers,
      `Tabel Kebobolan & Clean Sheet Kiper`,
      `${scopeTitle} • Khusus posisi GK sesuai formasi tiap pekan`,
      slug,
      isMultiWeek,
      photoWeek
    );
  }
  let players = computePlayersStats(targetWeeks);
  if (isMultiWeek) players = players.filter((p) => p.matches > 0);
  players.sort((a, b) => {
    if (sortBy === 'avgRating') return b.avgRating - a.avgRating || b.points - a.points;
    if (sortBy === 'goals') return b.goals - a.goals || b.assists - a.assists;
    if (sortBy === 'assists') return b.assists - a.assists || b.goals - a.goals;
    if (sortBy === 'cleanSheets') return b.cleanSheets - a.cleanSheets || b.avgRating - a.avgRating;
    if (sortBy === 'motm') return b.motmCount - a.motmCount || b.points - a.points;
    return b.points - a.points || b.avgRating - a.avgRating || b.goals - a.goals;
  });
  return renderPlayersTablePosterCanvas(
    players,
    `Statistik Akumulasi Pemain`,
    `${scopeTitle} • Menang = 3 Poin, Imbang = 1 Poin`,
    slug,
    photoWeek
  );
}

const RECAP_SECTION_BTN_MAP = {
  full: { preview: 'btn-preview-recap-png', download: 'btn-download-recap-png', wa: 'btn-share-recap-wa' },
  standings: { preview: 'btn-preview-recap-standings-png', download: 'btn-download-recap-standings-png', wa: 'btn-share-recap-standings-wa' },
  players: { preview: 'btn-preview-recap-players-png', download: 'btn-download-recap-players-png', wa: 'btn-share-recap-players-wa' },
  goalkeepers: { preview: 'btn-preview-recap-gk-png', download: 'btn-download-recap-gk-png', wa: 'btn-share-recap-gk-wa' }
};

export async function previewRecapSectionPNG(section = 'full') {
  const ids = RECAP_SECTION_BTN_MAP[section] || RECAP_SECTION_BTN_MAP.full;
  await runIconButtonExport(ids.preview, async () => {
    const res = await buildRecapSectionCanvas(section);
    showCanvasInPreviewModal(res);
  });
}

export async function downloadRecapSectionPNG(section = 'players') {
  const ids = RECAP_SECTION_BTN_MAP[section] || RECAP_SECTION_BTN_MAP.players;
  await runIconButtonExport(ids.download, async () => {
    const res = await buildRecapSectionCanvas(section);
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar PNG berhasil diunduh!');
  });
}

export async function shareRecapSectionToWA(section = 'players') {
  const ids = RECAP_SECTION_BTN_MAP[section] || RECAP_SECTION_BTN_MAP.players;
  await runIconButtonExport(ids.wa, async () => {
    const res = await buildRecapSectionCanvas(section);
    if (!res || !res.canvas) return;
    await shareCanvasPosterToWhatsApp(res.canvas, res.filename, res.caption);
  });
}

// =========================================================
// EXPORT PNG & SHARE TO SOSMED PER TABEL / KARTU (TAB STATISTIC)
// =========================================================
async function renderLeadersOnlyPosterCanvas(week) {
  if (!week) return null;
  const { topScorer, topAssist, bestDefender, bestGoalkeeper, mvp } = computeWeekLeaders([week]);
  const clubLogo = (store.appState && store.appState.clubLogo) || '';

  const leaderDefs = [
    { title: 'TOP SCORER', color: '#34d399', rec: topScorer, val: topScorer ? `${topScorer.goals} Goal` : '-' },
    { title: 'TOP ASSIST', color: '#38bdf8', rec: topAssist, val: topAssist ? `${topAssist.assists} Assist` : '-' },
    { title: 'BEST DEFENDER', color: '#818cf8', rec: bestDefender, val: bestDefender ? `${formatRatingComma(bestDefender.avgRating)} • ${bestDefender.cleanSheets} CS` : '-' },
    { title: 'BEST GK', color: '#2dd4bf', rec: bestGoalkeeper, val: bestGoalkeeper ? `${formatRatingComma(bestGoalkeeper.avgRating)} • ${bestGoalkeeper.cleanSheets} CS` : '-' },
    { title: 'MVP PEKAN', color: '#fbbf24', rec: mvp, val: mvp ? `${mvp.points} Poin` : '-' }
  ];

  const sponsors = getActiveSponsors();
  const urls = [...getSponsorLogoUrls()];
  if (clubLogo) urls.push(clubLogo);
  leaderDefs.forEach((l) => {
    const lPos = l.title === 'BEST GK' ? 'GK' : (l.rec ? l.rec.primaryPos : null);
    const lp = l.rec && l.rec.player ? getPlayerPhotoForTeam(l.rec.player, null, week, lPos) : '';
    if (lp) urls.push(lp);
  });
  const preloaded = await preloadImagesForCanvas(urls);

  const W = 1080;
  const pad = 72;
  const headY = 64;
  const row1Y = headY + 150;
  const cardW = 294;
  const cardH = 264;
  const gapX = 27;
  const gapY = 26;
  const contentBottomY = row1Y + cardH * 2 + gapY;
  const spMetrics = hasFooterBrandItems(sponsors) ? getSponsorBarMetrics(sponsors, W - pad * 2) : { height: 0 };
  const spExtra = spMetrics.height > 0 ? spMetrics.height + 32 : 0;
  const H = contentBottomY + 34 + spExtra + 58;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloaded);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#131d19');
  grad.addColorStop(0.5, '#121218');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const logoR = 46;
  const logoCx = pad + logoR;
  const logoCy = headY + 46;
  const clubImg = clubLogo ? await loadImgSafe(clubLogo, null) : null;
  if (clubImg) {
    ctx.save();
    roundRect(pad, headY, logoR * 2, logoR * 2, 22);
    ctx.clip();
    ctx.drawImage(clubImg, pad, headY, logoR * 2, logoR * 2);
    ctx.restore();
    roundRect(pad, headY, logoR * 2, logoR * 2, 22);
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else {
    roundRect(pad, headY, logoR * 2, logoR * 2, 22);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 28px Inter, Arial, sans-serif';
    ctx.fillText('KPR', logoCx, logoCy + 10);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 20px Inter, Arial, sans-serif';
  ctx.fillText('AWARDS & LEADERS PEKAN INI', pad + 114, headY + 26);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', pad + 114, headY + 72);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 19px Inter, Arial, sans-serif';
  ctx.fillText(`${week.name}${week.venue ? ` • ${week.venue}` : ''}`, pad + 114, headY + 104);

  const drawLeaderCard = async (l, bx, by) => {
    roundRect(bx, by, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = l.color;
    ctx.font = '900 16px Inter, Arial, sans-serif';
    ctx.fillText(l.title, bx + cardW / 2, by + 36);

    const p = l.rec ? l.rec.player : null;
    const acx = bx + cardW / 2;
    const acy = by + 112;
    const ar = 52;

    ctx.beginPath();
    ctx.arc(acx, acy, ar + 3.5, 0, Math.PI * 2);
    ctx.fillStyle = l.color;
    ctx.fill();

    if (p) {
      const fb = buildAvatarDataUri(p.name, l.color);
      const lPos = l.title === 'BEST GK' ? 'GK' : (l.rec ? l.rec.primaryPos : null);
      const im = await loadImgSafe(getPlayerPhotoForTeam(p, null, week, lPos) || fb, fb);
      if (im) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(acx, acy, ar, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(im, acx - ar, acy - ar, ar * 2, ar * 2);
        ctx.restore();
      }
    } else {
      ctx.beginPath();
      ctx.arc(acx, acy, ar, 0, Math.PI * 2);
      ctx.fillStyle = '#18181b';
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.fillText(p ? p.name.slice(0, 18) : '-', bx + cardW / 2, by + 200);

    ctx.fillStyle = l.color;
    ctx.font = '900 20px Inter, Arial, sans-serif';
    ctx.fillText(l.val, bx + cardW / 2, by + 234);
  };

  const row1StartX = (W - (cardW * 3 + gapX * 2)) / 2;
  for (let i = 0; i < 3; i++) {
    await drawLeaderCard(leaderDefs[i], row1StartX + i * (cardW + gapX), row1Y);
  }

  const row2StartX = (W - (cardW * 2 + gapX)) / 2;
  const row2Y = row1Y + cardH + gapY;
  for (let i = 3; i < 5; i++) {
    await drawLeaderCard(leaderDefs[i], row2StartX + (i - 3) * (cardW + gapX), row2Y);
  }

  if (hasFooterBrandItems(sponsors)) {
    await drawSponsorsFooterBar(ctx, roundRect, loadImgSafe, sponsors, {
      x: pad,
      y: contentBottomY + 28,
      width: W - pad * 2
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#71717a';
  ctx.font = '700 17px Inter, Arial, sans-serif';
  ctx.fillText(`KUIN PARK RANGERS FC • ${week.venue || 'Kuin Mini Soccer Arena'}${week.date ? ` • ${week.date}` : ''}`, W / 2, H - 26);

  const captionLines = [
    `⭐ *AWARDS & LEADERS — KUIN PARK RANGERS*`,
    `📅 ${week.name}`,
    ``,
    ...leaderDefs.map((l) => `• ${l.title}: *${l.rec && l.rec.player ? l.rec.player.name : '-'}* (${l.val})`)
  ];

  return {
    canvas,
    filename: `KPR_Awards_Leaders_${week.id}_${Date.now()}.png`,
    caption: captionLines.join('\n')
  };
}

async function buildStatPartPoster(part, targetId = '') {
  const week = getActiveWeek();
  let result = null;

  if (part === 'score_banner') {
    result = await renderPitchOrTotwCanvas({ bannerOnly: true });
  } else if (part === 'team') {
    result = await renderPitchOrTotwCanvas({ onlyTeamId: targetId, hideScoreBanner: true });
  } else if (part === 'motm') {
    result = await renderMotmPosterCanvas();
  } else if (part === 'matchday') {
    result = await renderMatchdayPosterCanvas();
  } else if (part === 'standings_table') {
    if (!week) return null;
    const standings = computeStandings([week]);
    result = await renderStandingsTablePosterCanvas(
      standings,
      `Klasemen Tim — ${week.name}`,
      `${week.venue || 'Kuin Mini Soccer Arena'}${week.date ? ` • ${week.date}` : ''}`,
      week.id
    );
  } else if (part === 'leaders_only') {
    result = await renderLeadersOnlyPosterCanvas(week);
  } else {
    result = await renderCurrentStatisticPoster();
  }

  if (result && result.canvas) {
    const preset = INSTAGRAM_RATIO_PRESETS[store.infografisRatio];
    if (preset) {
      result.canvas = fitCanvasToPresetRatio(result.canvas, store.infografisRatio);
      if (result.filename && !result.filename.includes(`_${preset.slug}.png`)) {
        result.filename = result.filename.replace(/\.png$/i, `_${preset.slug}.png`);
      }
    }
  }
  return result;
}

async function runElementExportButton(btnEl, fn) {
  const orig = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  }
  try {
    await fn();
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = orig;
    }
  }
}

export async function previewStatPartPNG(part, targetId = '', btnEl = null) {
  await runElementExportButton(btnEl, async () => {
    const res = await buildStatPartPoster(part, targetId);
    showCanvasInPreviewModal(res);
  });
}

export async function downloadStatPartPNG(part, targetId = '', btnEl = null) {
  await runElementExportButton(btnEl, async () => {
    const res = await buildStatPartPoster(part, targetId);
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Gambar PNG berhasil diunduh!');
  });
}

export async function shareStatPartToSocial(part, targetId = '', btnEl = null) {
  await runElementExportButton(btnEl, async () => {
    const res = await buildStatPartPoster(part, targetId);
    if (!res || !res.canvas) return;
    await shareCanvasToSocialMedia(res.canvas, res.filename, res.caption);
  });
}

async function renderSponsorsPosterCanvas() {
  const sponsors = getActiveSponsors();
  const partners = getActivePartners();
  if (sponsors.length === 0 && partners.length === 0) {
    showToast('Belum ada data Sponsor atau Partner untuk diunduh.', 'error');
    return null;
  }

  const urlsToPreload = [...getSponsorLogoUrls()];
  if (store.appState.clubLogo) urlsToPreload.push(store.appState.clubLogo);
  const [preloadedMap, vectorIcons] = await Promise.all([
    preloadImagesForCanvas(urlsToPreload),
    getVectorIconImages()
  ]);

  const W = 1080;
  const pad = 44;
  const headerH = 128;
  const metrics = computeSponsorBarMetrics(sponsors, W - pad * 2);
  const H = Math.max(760, pad * 2 + headerH + metrics.height + 20);

  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloadedMap, vectorIcons);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#160d18');
  bg.addColorStop(0.45, '#0b0b0f');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const clubLogo = store.appState.clubLogo ? await loadImgSafe(store.appState.clubLogo, null) : null;
  const logoSz = 78;
  const logoY = pad + 4;
  if (clubLogo) {
    ctx.save();
    roundRect(pad, logoY, logoSz, logoSz, 18);
    ctx.clip();
    ctx.drawImage(clubLogo, pad, logoY, logoSz, logoSz);
    ctx.restore();
    roundRect(pad, logoY, logoSz, logoSz, 18);
    ctx.strokeStyle = 'rgba(236,72,153,0.75)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const tx = clubLogo ? pad + logoSz + 20 : pad;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f472b6';
  ctx.font = '900 14px Inter, Arial, sans-serif';
  ctx.fillText('OFFICIAL CLUB PARTNERS & SPONSORS', tx, logoY + 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px Inter, Arial, sans-serif';
  ctx.fillText('KUIN PARK RANGERS', tx, logoY + 58);
  const week = getActiveWeek();
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 15px Inter, Arial, sans-serif';
  ctx.fillText(week ? `Terima kasih atas dukungannya • ${week.name}` : 'Terima kasih atas dukungannya untuk KPR', tx, logoY + 82);

  await renderSponsorsFooterBlock(ctx, roundRect, loadImgSafe, sponsors, {
    x: pad,
    y: pad + headerH,
    width: W - pad * 2
  });

  let finalCanvas = canvas;
  let filename = 'KPR_Official_Sponsors_Partners.png';
  const preset = INSTAGRAM_RATIO_PRESETS[store.infografisRatio];
  if (preset) {
    finalCanvas = fitCanvasToPresetRatio(canvas, store.infografisRatio);
    filename = filename.replace(/\.png$/i, `_${preset.slug}.png`);
  }

  return {
    canvas: finalCanvas,
    filename,
    title: 'Sponsor & Partner Resmi KPR',
    caption: '🤝 Official Sponsors & Partners KUIN PARK RANGERS #KuinParkRangers #KPR'
  };
}

export async function previewSponsorsPNG(btnEl = null) {
  await runElementExportButton(btnEl, async () => {
    const res = await renderSponsorsPosterCanvas();
    showCanvasInPreviewModal(res);
  });
}

export async function downloadSponsorsPNG(btnEl = null) {
  await runElementExportButton(btnEl, async () => {
    const res = await renderSponsorsPosterCanvas();
    if (!res || !res.canvas) return;
    triggerDownloadCanvas(res.canvas, res.filename);
    showToast('Poster Sponsor & Partner berhasil diunduh!');
  });
}

// =========================================================
// AUTO POST INSTAGRAM CAROUSEL VIA MAKE.COM WEBHOOK
// =========================================================
let igSelectedSlideOrder = [];

function syncIgSlideOrderBadges() {
  const listEl = document.getElementById('ig-autopost-slides-list');
  if (!listEl) return;
  listEl.querySelectorAll('input[name="ig-slide-opt"]').forEach((cb) => {
    const labelEl = cb.closest('label');
    const badge = labelEl ? labelEl.querySelector('.ig-slide-order-badge') : null;
    if (!badge) return;
    const idx = igSelectedSlideOrder.indexOf(cb.value);
    if (cb.checked && idx !== -1) {
      badge.textContent = String(idx + 1);
      badge.classList.remove('hidden');
    } else {
      badge.textContent = '';
      badge.classList.add('hidden');
    }
  });
}

export function openInstagramAutoPostModal() {
  if (!canAccessFinance()) {
    showToast('Fitur Auto Post IG hanya untuk Dr Doom & Avengers.', 'error');
    return;
  }
  const week = getActiveWeek();
  if (!week) {
    showToast('Pilih pekan terlebih dahulu.', 'error');
    return;
  }

  const webhookInput = document.getElementById('ig-make-webhook-url');
  if (webhookInput) webhookInput.value = store.appState.makeWebhookUrl || '';

  const canShowChampions = Boolean(week.championsPoster) || isWeekAllMatchesFinished(week);
  const slideOptions = [
    ...(canShowChampions ? [{ key: 'champions', label: '🏆 Poster Champions', checked: true }] : []),
    ...(week.schedulePoster ? [{ key: 'schedule_poster', label: '📅 Poster Matchday', checked: false }] : []),
    { key: 'schedule_match', label: '🗓️ Schedule Match (Jadwal Pertandingan)', checked: false },
    { key: 'squad_teams', label: '📋 Pembagian Tim / Skuad (1 Foto/Tim)', checked: false },
    { key: 'score_banner', label: '⚽ Skor Akhir Semua Pertandingan', checked: true },
    { key: 'pitch', label: '👕 Rating Setiap Tim (1 Foto/Tim)', checked: true },
    { key: 'totw', label: '🔥 Team Of The Week', checked: true },
    { key: 'standings', label: '📊 Klasemen & Leader', checked: true },
    { key: 'match_top7_goals', label: '🥇 Top 7 Pemain (Top Skor)', checked: true },
    { key: 'match_gk', label: '🧤 Tabel Kebobolan Kiper', checked: true },
    { key: 'motm', label: '👑 MOTM Spotlight', checked: false },
    { key: 'sponsors', label: '🤝 Sponsor & Partner Resmi', checked: false }
  ];

  igSelectedSlideOrder = slideOptions.filter((o) => o.checked).map((o) => o.key);

  const listEl = document.getElementById('ig-autopost-slides-list');
  if (listEl) {
    listEl.innerHTML = slideOptions.map((opt) => `
      <label class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-kpr-elevated/80 border border-kpr-border hover:border-fuchsia-400/40 cursor-pointer select-none">
        <span class="flex items-center gap-2 min-w-0">
          <input type="checkbox" name="ig-slide-opt" value="${opt.key}" ${opt.checked ? 'checked' : ''} class="accent-fuchsia-500 w-3.5 h-3.5 shrink-0" />
          <span class="text-[11px] font-bold text-zinc-200 truncate">${opt.label}</span>
        </span>
        <span class="ig-slide-order-badge hidden shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-fuchsia-600 text-white text-[10px] font-black flex items-center justify-center"></span>
      </label>
    `).join('');

    listEl.querySelectorAll('input[name="ig-slide-opt"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (!igSelectedSlideOrder.includes(cb.value)) {
            igSelectedSlideOrder.push(cb.value);
          }
        } else {
          igSelectedSlideOrder = igSelectedSlideOrder.filter((k) => k !== cb.value);
        }
        syncIgSlideOrderBadges();
      });
    });
    syncIgSlideOrderBadges();
  }

  const capEl = document.getElementById('ig-autopost-caption');
  if (capEl) {
    const baseText = buildRecapWhatsAppText(week.id) || `🏆 ${week.name}`;
    capEl.value = `${baseText}\n\n#KuinParkRangers #KPR #Wasaka #MiniSoccer`;
  }

  const statusBox = document.getElementById('ig-autopost-status-box');
  if (statusBox) {
    statusBox.className = 'hidden p-3 rounded-xl border text-[11px] leading-relaxed';
    statusBox.innerHTML = '';
  }

  openModal('modal-ig-autopost');
}

async function renderUrlImageToRatioDataUrl(imgUrl, ratioKey) {
  if (!imgUrl || typeof imgUrl !== 'string') return null;
  const preset = INSTAGRAM_RATIO_PRESETS[ratioKey] || INSTAGRAM_RATIO_PRESETS.ig_post;
  const targetW = (preset && (preset.w || preset.width)) || 1080;
  const targetH = (preset && (preset.h || preset.height)) || 1350;
  const c = document.createElement('canvas');
  c.width = targetW;
  c.height = targetH;
  const ctx = c.getContext('2d');

  let srcToLoad = imgUrl.startsWith('data:image/') ? imgUrl : null;
  if (!srcToLoad) {
    const preloaded = await preloadImagesForCanvas([imgUrl]);
    srcToLoad = (preloaded && preloaded[imgUrl]) || null;
  }

  const loadViaImage = (src, useCors = false) =>
    new Promise((resolve) => {
      const im = new Image();
      if (useCors) im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });

  let img = srcToLoad ? await loadViaImage(srcToLoad, false) : null;
  if (!img && !imgUrl.startsWith('data:image/')) {
    img = await loadViaImage(imgUrl, true);
  }
  if (!img) return null;

  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, c.width, c.height);
  const scale = Math.min(c.width / img.width, c.height / img.height);
  const dw = Math.round(img.width * scale);
  const dh = Math.round(img.height * scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, Math.round((c.width - dw) / 2), Math.round((c.height - dh) / 2), dw, dh);
  try {
    const out = c.toDataURL('image/jpeg', 0.9);
    return out && out.startsWith('data:image/') ? out : null;
  } catch (e) {
    return null;
  }
}

export async function submitInstagramAutoPost(event) {
  event.preventDefault();
  if (!canAccessFinance()) return;
  const week = getActiveWeek();
  if (!week) return;

  const webhookUrl = (document.getElementById('ig-make-webhook-url')?.value || '').trim();
  const ratioKey = document.getElementById('ig-autopost-ratio')?.value || 'ig_post';
  const caption = document.getElementById('ig-autopost-caption')?.value || '';
  const checkedDom = Array.from(document.querySelectorAll('input[name="ig-slide-opt"]:checked')).map((el) => el.value);
  const checkedSet = new Set(checkedDom);
  const checkedKeys = [
    ...igSelectedSlideOrder.filter((k) => checkedSet.has(k)),
    ...checkedDom.filter((k) => !igSelectedSlideOrder.includes(k))
  ];

  if (checkedKeys.length === 0) {
    showToast('Pilih minimal 1 slide untuk di-upload ke Instagram.', 'error');
    return;
  }

  if (store.appState.makeWebhookUrl !== webhookUrl) {
    store.appState.makeWebhookUrl = webhookUrl;
    saveState();
  }

  const btn = document.getElementById('btn-submit-ig-autopost');
  const orig = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Menyiapkan ${checkedKeys.length} Slide...</span>`;
  }

  const prevRatio = store.infografisRatio;
  const prevTemplate = store.infografisTemplate;
  const prevMode = store.infografisMode;

  try {
    store.infografisRatio = ratioKey;
    const slides = [];
    const skippedSlides = [];

    for (const key of checkedKeys) {
      if (slides.length >= 10) break;
      if (key === 'champions' || key === 'schedule_poster') {
        const isChamp = key === 'champions';
        const posterUrl = isChamp ? week.championsPoster : week.schedulePoster;
        const posterLabel = isChamp ? 'Champions' : 'Poster Matchday';
        if (!posterUrl) {
          if (isChamp && isWeekAllMatchesFinished(week)) {
            const autoRes = await renderAutoChampionsPosterCanvas(week);
            if (autoRes && autoRes.canvas) {
              const fitted = fitCanvasToPresetRatio(autoRes.canvas, ratioKey);
              slides.push({ label: 'Champions', dataUrl: fitted.toDataURL('image/jpeg', 0.9) });
              continue;
            }
          }
          skippedSlides.push(`${posterLabel} (poster kosong)`);
          continue;
        }
        let dataUrl = await renderUrlImageToRatioDataUrl(posterUrl, ratioKey);
        if (!dataUrl && String(posterUrl).startsWith('data:image/')) {
          dataUrl = posterUrl;
        }
        if (dataUrl) {
          slides.push({ label: posterLabel, dataUrl });
        } else {
          skippedSlides.push(posterLabel);
          showToast(`${posterLabel} gagal dimuat, slide dilewati.`, 'error');
        }
        continue;
      }

      if (key === 'squad_teams') {
        const weekTeams = week.teams || [];
        if (weekTeams.length === 0) {
          skippedSlides.push('Skuad Tim (kosong)');
        } else {
          for (const t of weekTeams) {
            if (slides.length >= 10) break;
            const sRes = await renderTeamsSquadPESCanvas(t.id);
            if (sRes && sRes.canvas) {
              const fitted = fitCanvasToPresetRatio(sRes.canvas, ratioKey);
              slides.push({
                label: `Skuad ${t.name || t.id}`,
                dataUrl: fitted.toDataURL('image/jpeg', 0.9)
              });
            } else {
              skippedSlides.push(`Skuad ${t.name || t.id}`);
            }
          }
        }
        continue;
      }

      let res = null;
      if (key === 'score_banner') {
        store.infografisTemplate = 'pitch';
        store.infografisMode = 'week';
        renderInfografisTab();
        res = await renderPitchOrTotwCanvas({ bannerOnly: true });
      } else if (key === 'totw') {
        store.infografisTemplate = 'totw';
        store.infografisMode = 'week';
        renderInfografisTab();
        res = await renderPitchOrTotwCanvas();
      } else if (key === 'pitch') {
        store.infografisTemplate = 'pitch';
        store.infografisMode = 'week';
        renderInfografisTab();
        const teamCards = store.currentRenderedTeamCards || [];
        if (teamCards.length === 0) {
          skippedSlides.push('Rating Setiap Tim (kosong)');
        } else {
          for (const card of teamCards) {
            if (slides.length >= 10) break;
            const tRes = await renderPitchOrTotwCanvas({ onlyTeamId: card.teamId, hideScoreBanner: true });
            if (tRes && tRes.canvas) {
              const fitted = fitCanvasToPresetRatio(tRes.canvas, ratioKey);
              slides.push({
                label: card.teamName || `Tim_${card.teamId}`,
                dataUrl: fitted.toDataURL('image/jpeg', 0.9)
              });
            } else {
              skippedSlides.push(card.teamName || `Tim_${card.teamId}`);
            }
          }
        }
        continue;
      } else if (key === 'standings') {
        res = await renderStandingsPosterCanvas();
      } else if (key === 'match_top7_goals') {
        const weekPlayers = computePlayersStats([week])
          .filter((p) => p.matches > 0)
          .sort((a, b) => b.goals - a.goals || b.assists - a.assists || b.avgRating - a.avgRating || b.points - a.points)
          .slice(0, 7);
        res = await renderPlayersTablePosterCanvas(
          weekPlayers,
          `Top 7 Pemain (Top Skor) — ${week.name}`,
          `Filter: Top Skor (Goal) • ${week.name}`,
          `${week.id}_top7_goals`
        );
      } else if (key === 'match_gk') {
        const weekGks = computeGoalkeeperStats([week]);
        res = await renderGoalkeepersTablePosterCanvas(
          weekGks,
          `Tabel Kebobolan Kiper`,
          `${week.name} • Khusus posisi GK sesuai formasi pekan ini`,
          `${week.id}_gk`,
          false
        );
      } else if (key === 'schedule_match') {
        res = await renderNewsSchedulePosterCanvas(week.id);
      } else if (key === 'sponsors') {
        res = await renderSponsorsPosterCanvas();
      } else {
        res = await buildStatPartPoster(key);
      }

      if (res && res.canvas) {
        const fitted = fitCanvasToPresetRatio(res.canvas, ratioKey);
        slides.push({ label: key, dataUrl: fitted.toDataURL('image/jpeg', 0.9) });
      } else {
        skippedSlides.push(key);
      }
    }

    if (slides.length === 0) {
      throw new Error('Tidak ada slide yang berhasil dibuat.');
    }

    if (btn) {
      btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Mengirim ${slides.length} Slide ke Make.com...</span>`;
    }

    const resp = await publishSlidesToMakeWebhook({
      webhookUrl,
      caption,
      weekName: week.name,
      slides
    });

    if (resp && resp.ok) {
      const sentCount = Number(resp.count || slides.length);
      const sentLabels = Array.isArray(resp.images) && resp.images.length
        ? resp.images.map((im) => im.label).join(', ')
        : slides.map((s) => s.label).join(', ');
      const statusBox = document.getElementById('ig-autopost-status-box');
      if (skippedSlides.length > 0 || sentCount < slides.length) {
        const clientLabels = slides.map((s) => s.label).join(', ');
        const msg = `Terkirim ${sentCount} dari ${slides.length} slide ke Make.com.<br>• <b>Siap di browser (${slides.length}):</b> ${escapeHtml(clientLabels)}<br>• <b>Terkirim dari server (${sentCount}):</b> ${escapeHtml(sentLabels)}<br>• <b>Dilewati/Gagal:</b> ${escapeHtml(skippedSlides.join(', ') || 'upload Google Drive di Kode.gs gagal untuk 1 slide')}`;
        if (statusBox) {
          statusBox.className = 'p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-[11px] leading-relaxed';
          statusBox.innerHTML = msg;
        }
        showToast(`Terkirim ${sentCount} dari ${slides.length} slide. Cek detail di kotak status.`, 'error');
      } else {
        closeModal('modal-ig-autopost');
        showToast(`Berhasil mengirim ${sentCount} slide (${sentLabels}) ke Make.com!`);
      }
    } else {
      throw new Error((resp && resp.error) || 'Gagal mengirim ke Make.com');
    }
  } catch (err) {
    showToast('Gagal Auto Post IG: ' + (err.message || err), 'error');
  } finally {
    store.infografisRatio = prevRatio;
    store.infografisTemplate = prevTemplate;
    store.infografisMode = prevMode;
    renderInfografisTab();
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }
}

export function isWeekAllMatchesFinished(week) {
  return Boolean(week && Array.isArray(week.matches) && week.matches.length > 0 && week.matches.every((m) => Boolean(m && (m.played || m.isFinished))));
}

function getChampionSplashPalette(team) {
  const name = String((team && team.name) || '').toUpperCase();
  if (name.includes('HIJAU')) return { primary: '#15803d', secondary: '#22c55e', accent: '#facc15', dark: '#052e16' };
  if (name.includes('BIRU')) return { primary: '#1d4ed8', secondary: '#38bdf8', accent: '#facc15', dark: '#0f172a' };
  if (name.includes('KUNING')) return { primary: '#eab308', secondary: '#facc15', accent: '#18181b', dark: '#272006' };
  if (name.includes('PUTIH')) return { primary: '#ec4899', secondary: '#94a3b8', accent: '#facc15', dark: '#18181b' };
  return { primary: (team && team.color) || '#ec4899', secondary: '#f472b6', accent: '#facc15', dark: '#18181b' };
}

export async function renderAutoChampionsPosterCanvas(week) {
  if (!isWeekAllMatchesFinished(week)) return null;
  const standings = computeStandings([week]);
  const top = standings && standings[0];
  if (!top) return null;

  const champTeam = (week.teams || []).find(
    (t) =>
      (top.teamId && String(t.id) === String(top.teamId)) ||
      String(t.name || '').trim().toLowerCase() === String(top.name || '').trim().toLowerCase()
  ) || top;
  const roster = Array.isArray(champTeam.roster) && champTeam.roster.length > 0
    ? champTeam.roster
    : (Array.isArray(champTeam.playerIds)
        ? champTeam.playerIds.map((pid) => {
            const pl = getPlayerById(pid);
            return {
              playerId: pid,
              pos: (champTeam.positions && champTeam.positions[pid]) || (pl && pl.preferredPos) || 'MID'
            };
          })
        : []);
  if (roster.length === 0) return null;

  const weekPlayers = computePlayersStats([week]);
  const statMap = new Map(weekPlayers.map((p) => [String(p.id), p]));

  const gkEntries = roster.filter((r) => String(r.pos || '').toUpperCase() === 'GK');
  const outfieldEntries = roster.filter((r) => String(r.pos || '').toUpperCase() !== 'GK');
  outfieldEntries.sort((a, b) => {
    const sa = statMap.get(String(a.playerId)) || {};
    const sb = statMap.get(String(b.playerId)) || {};
    return (sb.avgRating || 0) - (sa.avgRating || 0) || (sb.goals || 0) - (sa.goals || 0);
  });

  const frontPlayer = gkEntries[0] || outfieldEntries.pop();
  const sixPlayers = [...outfieldEntries, ...gkEntries.slice(1)].slice(0, 6);
  const arranged = [];
  if (sixPlayers[0]) arranged.push({ entry: sixPlayers[0], x: 540, y: 235, r: 168 }); // Atas tengah
  if (sixPlayers[1]) arranged.push({ entry: sixPlayers[1], x: 265, y: 420, r: 156 }); // Baris 2 kiri
  if (sixPlayers[2]) arranged.push({ entry: sixPlayers[2], x: 815, y: 420, r: 156 }); // Baris 2 kanan
  if (sixPlayers[3]) arranged.push({ entry: sixPlayers[3], x: 540, y: 495, r: 162 }); // Tengah
  if (sixPlayers[4]) arranged.push({ entry: sixPlayers[4], x: 295, y: 725, r: 162 }); // Baris 3 kiri
  if (sixPlayers[5]) arranged.push({ entry: sixPlayers[5], x: 785, y: 725, r: 162 }); // Baris 3 kanan
  if (frontPlayer) arranged.push({ entry: frontPlayer, x: 540, y: 840, r: 184 });   // Depan tengah (GK)

  const champColorKey = detectJerseyColorKey(champTeam);
  const resolvedSlots = arranged.map((slot) => {
    const p = getPlayerById(slot.entry.playerId);
    const pos = String(slot.entry.pos || '').toUpperCase();
    let photo = '';
    let masterJerseyUrl = '';
    if (p) {
      const jp = p.jerseyPhotos && typeof p.jerseyPhotos === 'object' ? p.jerseyPhotos : {};
      if (pos === 'GK') {
        photo = jp.kiper || p.photo || getPlayerPhotoForTeam(p, champTeam, week, 'GK');
        if (!jp.kiper) masterJerseyUrl = getMasterJerseyForTeam(champTeam, 'GK');
      } else {
        photo = getPlayerPhotoForTeam(p, champTeam, week, pos);
        const hasSpecificTeamJersey = Boolean(champColorKey && jp[champColorKey]);
        if (!hasSpecificTeamJersey) {
          masterJerseyUrl = getMasterJerseyForTeam(champTeam, pos);
        }
      }
    }
    return {
      ...slot,
      name: (p && p.name) || 'Pemain',
      photo,
      masterJerseyUrl
    };
  });

  const urlsToPreload = [
    ...resolvedSlots.map((s) => s.photo),
    ...resolvedSlots.map((s) => s.masterJerseyUrl)
  ].filter(Boolean);
  if (champTeam.logo) urlsToPreload.push(champTeam.logo);
  const [preloadedMap, vectorIcons] = await Promise.all([
    preloadImagesForCanvas(urlsToPreload),
    getVectorIconImages()
  ]);

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { roundRect, loadImgSafe } = makeCanvasHelpers(ctx, preloadedMap, vectorIcons);
  const pal = getChampionSplashPalette(champTeam);

  // 1. Latar putih bersih seperti poster Champions
  const bg = ctx.createRadialGradient(540, 560, 80, 540, 620, 820);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.75, '#fafafa');
  bg.addColorStop(1, '#e4e4e7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 2. Efek percikan cat (paint splash) warna tim & emas
  const drawSplashBurst = (cx, cy, color, count, maxDist, maxR, seedOffset) => {
    ctx.save();
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const a = ((i * 137.5 + seedOffset) % 360) * (Math.PI / 180);
      const dist = 120 + ((i * 73 + seedOffset * 11) % maxDist);
      const px = cx + Math.cos(a) * dist;
      const py = cy + Math.sin(a) * dist * 1.18;
      const rad = 6 + ((i * 29) % maxR);
      ctx.globalAlpha = 0.25 + ((i % 5) * 0.14);
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 90, cy + Math.sin(a) * 90);
        ctx.lineTo(px + Math.cos(a + 0.12) * rad * 1.4, py + Math.sin(a + 0.12) * rad * 1.4);
        ctx.lineTo(px - Math.cos(a - 0.12) * rad * 1.4, py - Math.sin(a - 0.12) * rad * 1.4);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  };

  drawSplashBurst(520, 560, pal.primary, 48, 390, 34, 17);
  drawSplashBurst(560, 520, pal.accent, 42, 370, 28, 83);
  drawSplashBurst(540, 590, pal.secondary, 32, 350, 24, 149);

  // 3. Confetti emas berterbangan di sekeliling
  ctx.save();
  for (let i = 0; i < 36; i++) {
    const cx = 45 + ((i * 197) % (W - 90));
    const cy = 40 + ((i * 163) % (H - 220));
    if (cx > 230 && cx < 850 && cy > 180 && cy < 920 && i % 4 !== 0) continue;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(((i * 47) % 180) * (Math.PI / 180));
    const cg = ctx.createLinearGradient(-12, -5, 12, 5);
    cg.addColorStop(0, '#fef08a');
    cg.addColorStop(0.5, '#f59e0b');
    cg.addColorStop(1, '#b45309');
    ctx.fillStyle = cg;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-11, -5, 22, 10);
    ctx.restore();
  }
  ctx.restore();

  // Helper hapus background putih otomatis dari tepi luar (flood-fill agar jersey putih di tengah tetap aman!)
  const makeWhiteBgCutout = (img) => {
    try {
      const maxDim = 680;
      const sc = Math.min(1, maxDim / Math.max(img.width, img.height));
      const cw = Math.max(1, Math.round(img.width * sc));
      const ch = Math.max(1, Math.round(img.height * sc));
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const cctx = c.getContext('2d');
      cctx.drawImage(img, 0, 0, cw, ch);
      const imgData = cctx.getImageData(0, 0, cw, ch);
      const d = imgData.data;

      const isNearWhite = (idx) => {
        const r = d[idx], g = d[idx + 1], b = d[idx + 2], a = d[idx + 3];
        if (a < 20) return true;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        // Putih/abu-abu sangat terang & rendah saturasi (background studio putih)
        return minC >= 205 && (maxC - minC) <= 32;
      };

      // Cek apakah tepi atas/samping memang background putih
      let whiteCornerHits = 0;
      const corners = [0, (cw - 1) * 4, (ch - 1) * cw * 4, ((ch - 1) * cw + (cw - 1)) * 4];
      corners.forEach((ci) => { if (isNearWhite(ci)) whiteCornerHits++; });
      if (whiteCornerHits < 2) {
        return { canvas: c, hasCutout: false };
      }

      const visited = new Uint8Array(cw * ch);
      const queue = new Int32Array(cw * ch);
      let head = 0, tail = 0;

      const trySeed = (px, py) => {
        const pIdx = py * cw + px;
        if (visited[pIdx]) return;
        const dIdx = pIdx * 4;
        if (isNearWhite(dIdx)) {
          visited[pIdx] = 1;
          queue[tail++] = pIdx;
        }
      };

      for (let x = 0; x < cw; x++) {
        trySeed(x, 0);
        trySeed(x, ch - 1);
      }
      for (let y = 0; y < ch; y++) {
        trySeed(0, y);
        trySeed(cw - 1, y);
      }

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % cw;
        const cy = (cur - cx) / cw;
        d[cur * 4 + 3] = 0; // Hapus background putih menjadi transparan

        if (cx > 0) trySeed(cx - 1, cy);
        if (cx < cw - 1) trySeed(cx + 1, cy);
        if (cy > 0) trySeed(cx, cy - 1);
        if (cy < ch - 1) trySeed(cx, cy + 1);
      }

      // Soft edge 1px agar tepi potongan badan & rambut halus
      for (let y = 1; y < ch - 1; y++) {
        for (let x = 1; x < cw - 1; x++) {
          const p = y * cw + x;
          if (visited[p]) continue;
          const idx = p * 4;
          const hasTransparentNeighbor =
            visited[p - 1] || visited[p + 1] || visited[p - cw] || visited[p + cw];
          if (hasTransparentNeighbor) {
            const minC = Math.min(d[idx], d[idx + 1], d[idx + 2]);
            if (minC > 180) {
              d[idx + 3] = Math.round(d[idx + 3] * 0.45);
            }
          }
        }
      }

      cctx.putImageData(imgData, 0, 0);
      return { canvas: c, hasCutout: true };
    } catch (e) {
      return null;
    }
  };

  // Helper cari bounding box area non-transparan setelah cutout
  const getOpaqueBounds = (canvasEl) => {
    const cw = canvasEl.width, ch = canvasEl.height;
    const d = canvasEl.getContext('2d').getImageData(0, 0, cw, ch).data;
    let minX = cw, minY = ch, maxX = -1, maxY = -1;
    for (let y = 0; y < ch; y += 2) {
      for (let x = 0; x < cw; x += 2) {
        if (d[(y * cw + x) * 4 + 3] > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return { x: 0, y: 0, w: cw, h: ch };
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  // Gabungkan kepala pemain + Master Jersey warna tim
  const composePlayerWithMasterJersey = (playerCutoutCanvas, jerseyCutoutCanvas) => {
    const pb = getOpaqueBounds(playerCutoutCanvas);
    const jb = getOpaqueBounds(jerseyCutoutCanvas);
    const outW = 460;
    const outH = 560;
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const octx = out.getContext('2d');

    // 1. Gambar Master Jersey di bagian bawah-tengah
    const jTargetW = outW * 0.88;
    const jTargetH = outH * 0.72;
    const jScale = Math.min(jTargetW / jb.w, jTargetH / jb.h);
    const jW = Math.round(jb.w * jScale);
    const jH = Math.round(jb.h * jScale);
    const jX = Math.round((outW - jW) / 2);
    const jY = Math.round(outH - jH);
    octx.drawImage(jerseyCutoutCanvas, jb.x, jb.y, jb.w, jb.h, jX, jY, jW, jH);

    // 2. Ambil bagian kepala + leher atas pemain (35% atas dari bounding box pemain)
    const headSrcH = Math.max(40, Math.round(pb.h * 0.35));
    const headCanvas = document.createElement('canvas');
    headCanvas.width = pb.w;
    headCanvas.height = headSrcH;
    const hctx = headCanvas.getContext('2d');
    hctx.drawImage(playerCutoutCanvas, pb.x, pb.y, pb.w, headSrcH, 0, 0, pb.w, headSrcH);

    // Fade halus di ujung bawah leher agar menyatu ke kerah Master Jersey
    hctx.globalCompositeOperation = 'destination-in';
    const fadeG = hctx.createLinearGradient(0, headSrcH * 0.78, 0, headSrcH);
    fadeG.addColorStop(0, 'rgba(0,0,0,1)');
    fadeG.addColorStop(1, 'rgba(0,0,0,0)');
    hctx.fillStyle = fadeG;
    hctx.fillRect(0, headSrcH * 0.78, pb.w, headSrcH * 0.22);
    hctx.globalCompositeOperation = 'source-over';

    const headTargetH = Math.round(jH * 0.44);
    const headScale = headTargetH / headSrcH;
    const headW = Math.round(pb.w * headScale);
    const headX = Math.round((outW - headW) / 2);
    const headY = Math.max(4, Math.round(jY - headTargetH * 0.72));
    octx.drawImage(headCanvas, headX, headY, headW, headTargetH);

    return out;
  };

  // 4. Kolase 7 pemain tim juara dalam formasi piramida berlapis (full-body cutout / Master Jersey)
  for (let sIdx = 0; sIdx < resolvedSlots.length; sIdx++) {
    const slot = resolvedSlots[sIdx];
    const img = slot.photo ? await loadImgSafe(slot.photo, null) : null;
    const jerseyImg = slot.masterJerseyUrl ? await loadImgSafe(slot.masterJerseyUrl, null) : null;
    const isFrontGK = sIdx === resolvedSlots.length - 1;
    const boxH = isFrontGK ? 450 : 410;
    const drawY = slot.y - boxH * 0.48;

    if (img) {
      const cutout = makeWhiteBgCutout(img);
      if (cutout && cutout.hasCutout) {
        let finalPlayerCanvas = cutout.canvas;
        if (jerseyImg) {
          const jCutout = makeWhiteBgCutout(jerseyImg);
          if (jCutout) {
            finalPlayerCanvas = composePlayerWithMasterJersey(cutout.canvas, jCutout.canvas);
          }
        }
        const sc = boxH / finalPlayerCanvas.height;
        const dw = Math.round(finalPlayerCanvas.width * sc);
        const dh = Math.round(finalPlayerCanvas.height * sc);
        const dx = Math.round(slot.x - dw / 2);
        const dy = Math.round(drawY);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.32)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        ctx.drawImage(finalPlayerCanvas, dx, dy, dw, dh);
        ctx.restore();
        continue;
      }
    }

    // Fallback jika foto bukan background putih (atau belum ada foto): potret lingkaran rapi
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, slot.r, 0, Math.PI * 2);
    ctx.fillStyle = pal.dark;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, slot.r - 5, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      const sc = Math.max((slot.r * 2) / img.width, (slot.r * 2) / img.height);
      const dw = img.width * sc;
      const dh = img.height * sc;
      ctx.drawImage(img, slot.x - dw / 2, slot.y - dh * 0.42, dw, dh);
    } else {
      ctx.fillStyle = '#27272a';
      ctx.fillRect(slot.x - slot.r, slot.y - slot.r, slot.r * 2, slot.r * 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 44px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(getTeamInitials(slot.name), slot.x, slot.y + 15);
    }
    ctx.restore();

    ctx.save();
    const ringGrad = ctx.createLinearGradient(slot.x - slot.r, slot.y - slot.r, slot.x + slot.r, slot.y + slot.r);
    ringGrad.addColorStop(0, '#fef08a');
    ringGrad.addColorStop(0.5, pal.primary);
    ringGrad.addColorStop(1, '#f59e0b');
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, slot.r - 2, 0, Math.PI * 2);
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Sapuan kuas gelap & emas di bagian bawah untuk teks CHAMPIONS
  ctx.save();
  ctx.translate(W / 2, 1145);
  ctx.rotate(-0.025);
  const brushGrad = ctx.createLinearGradient(-480, 0, 480, 0);
  brushGrad.addColorStop(0, 'rgba(24,24,27,0)');
  brushGrad.addColorStop(0.12, 'rgba(9,9,11,0.92)');
  brushGrad.addColorStop(0.88, 'rgba(9,9,11,0.92)');
  brushGrad.addColorStop(1, 'rgba(24,24,27,0)');
  ctx.fillStyle = brushGrad;
  ctx.fillRect(-500, -72, 1000, 170);
  ctx.fillStyle = pal.accent;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(-460, 72, 920, 16);
  ctx.restore();

  // 6. Mahkota Emas di atas teks CHAMPIONS
  ctx.save();
  ctx.translate(540, 1002);
  const crownGrad = ctx.createLinearGradient(0, -34, 0, 26);
  crownGrad.addColorStop(0, '#fef08a');
  crownGrad.addColorStop(0.5, '#f59e0b');
  crownGrad.addColorStop(1, '#92400e');
  ctx.fillStyle = crownGrad;
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-58, 22);
  ctx.lineTo(-68, -22);
  ctx.lineTo(-28, 2);
  ctx.lineTo(0, -34);
  ctx.lineTo(28, 2);
  ctx.lineTo(68, -22);
  ctx.lineTo(58, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 7. Teks 3D Emas CHAMPIONS + skrip "of the week"
  ctx.save();
  ctx.translate(540, 1142);
  ctx.rotate(-0.02);
  ctx.textAlign = 'center';
  ctx.font = '900 132px Impact, Arial Black, sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 18;
  ctx.strokeText('CHAMPIONS', 0, 0);
  const goldTxt = ctx.createLinearGradient(0, -96, 0, 12);
  goldTxt.addColorStop(0, '#fef9c3');
  goldTxt.addColorStop(0.45, '#facc15');
  goldTxt.addColorStop(0.75, '#d97706');
  goldTxt.addColorStop(1, '#78350f');
  ctx.fillStyle = goldTxt;
  ctx.fillText('CHAMPIONS', 0, 0);

  ctx.font = 'italic 800 64px Georgia, "Times New Roman", serif';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 12;
  ctx.strokeText('of the week', 0, 68);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('of the week', 0, 68);
  ctx.restore();

  // 8. Badge Tim Juara & Pekan di bagian paling bawah
  const footerTxt = `🏆 ${String(champTeam.name || 'CHAMPIONS').toUpperCase()}  •  ${String(week.name || '').toUpperCase()}`;
  ctx.font = '900 22px Inter, Arial, sans-serif';
  const fw = Math.min(920, ctx.measureText(footerTxt).width + 64);
  roundRect(W / 2 - fw / 2, 1272, fw, 46, 23);
  ctx.fillStyle = '#09090b';
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(footerTxt, W / 2, 1303);

  return {
    canvas,
    filename: `KPR_Champions_${String(champTeam.name || 'Team').replace(/[^a-zA-Z0-9]+/g, '_')}_${week.id}.png`,
    caption: `🏆 *CHAMPIONS OF THE WEEK — ${champTeam.name}* (${week.name}) #KuinParkRangers #KPR`
  };
}

export async function renderAutoChampionsPosterDataUrl(week) {
  const res = await renderAutoChampionsPosterCanvas(week);
  if (!res || !res.canvas) return '';
  return res.canvas.toDataURL('image/jpeg', 0.92);
}

export async function previewAutoChampionsPosterPNG(weekId = '') {
  const weeks = (store.appState && store.appState.weeks) || [];
  const week = (weekId ? weeks.find((w) => String(w.id) === String(weekId)) : null) || getActiveWeek();
  if (!week) return;
  showToast('Merender preview Poster Champions otomatis...', 'info');
  const res = await renderAutoChampionsPosterCanvas(week);
  if (!res || !res.canvas) {
    showToast('Semua match pada pekan ini harus berstatus Selesai (FT) untuk membuat Poster Champions otomatis.', 'error');
    return;
  }
  showCanvasInPreviewModal({
    ...res,
    title: `Review Poster Champions Otomatis — ${week.name}`
  });
}
