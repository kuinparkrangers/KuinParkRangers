// =========================================================
// BACKEND SYNC, MODE STAGING (AMAN LOKAL) & SERVER AUTH API
// =========================================================

import {
  DEFAULT_GAS_WEBAPP_URL,
  STAGING_STORAGE_KEY,
  PROD_CACHE_STORAGE_KEY,
  ENV_SESSION_KEY,
  isLocalhostEnv
} from './config.js';
import {
  store,
  createSeedData,
  normalizeState,
  applyDefaultLandingWeek,
  triggerRenderAll
} from './state.js';
import {
  escapeHtml,
  openModal,
  closeModal,
  showToast,
  copyTextToClipboard
} from './utils.js';

let backendSyncTimer = null;

export function isGoogleAppsScriptEnv() {
  return (
    typeof window !== 'undefined' &&
    window.google &&
    window.google.script &&
    window.google.script.run
  );
}

export function runGasMethod(methodName, ...args) {
  return new Promise((resolve, reject) => {
    if (!isGoogleAppsScriptEnv()) {
      reject(new Error('Bukan di dalam iframe Google Apps Script'));
      return;
    }
    window.google.script.run
      .withSuccessHandler((res) => resolve(res))
      .withFailureHandler((err) => reject(err))[methodName](...args);
  });
}

export function initEnvironmentAndBackendUrl() {
  // 1. Tentukan mode Staging vs Production
  let forcedEnv = null;
  try {
    const params = new URLSearchParams(window.location.search);
    const envParam = params.get('env');
    if (envParam === 'staging' || envParam === 'production') {
      forcedEnv = envParam;
    }
    const savedSessionEnv = sessionStorage.getItem(ENV_SESSION_KEY);
    if (!forcedEnv && (savedSessionEnv === 'staging' || savedSessionEnv === 'production')) {
      forcedEnv = savedSessionEnv;
    }
  } catch (e) {}

  if (forcedEnv) {
    store.envMode = forcedEnv;
  } else if (isLocalhostEnv()) {
    store.envMode = 'staging';
  } else {
    store.envMode = 'production';
  }

  // 2. Tentukan URL API Google Apps Script
  try {
    const params = new URLSearchParams(window.location.search);
    const urlApi = params.get('api');
    if (urlApi && urlApi.trim()) {
      store.runtimeBackendUrl = urlApi.trim();
      return;
    }
  } catch (e) {}

  if (DEFAULT_GAS_WEBAPP_URL && DEFAULT_GAS_WEBAPP_URL.trim()) {
    store.runtimeBackendUrl = DEFAULT_GAS_WEBAPP_URL.trim();
    return;
  }

  try {
    if (window.location && window.location.href && window.location.href.indexOf('script.google.com') !== -1) {
      store.runtimeBackendUrl = window.location.href.split('?')[0];
    }
  } catch (e) {}
}

export function getBackendApiUrl() {
  return (store.runtimeBackendUrl || '').trim();
}

export function isGasExecUrl(url) {
  return Boolean(
    url &&
      (url.indexOf('script.google.com') !== -1 ||
        url.indexOf('script.googleusercontent.com') !== -1)
  );
}

export function isStagingMode() {
  return store.envMode === 'staging';
}

export function hasProductionCache() {
  try {
    const saved = localStorage.getItem(PROD_CACHE_STORAGE_KEY);
    if (!saved) return false;
    const parsed = JSON.parse(saved);
    return Boolean(parsed && Array.isArray(parsed.players) && Array.isArray(parsed.weeks));
  } catch (e) {
    return false;
  }
}

function saveProductionCache() {
  if (isStagingMode() || !store.appState) return;
  try {
    localStorage.setItem(PROD_CACHE_STORAGE_KEY, JSON.stringify(store.appState));
  } catch (e) {
    // Abaikan jika quota localStorage terbatas
  }
}

export function loadInitialState() {
  const key = isStagingMode() ? STAGING_STORAGE_KEY : PROD_CACHE_STORAGE_KEY;
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.players) && Array.isArray(parsed.weeks)) {
        return normalizeState(parsed);
      }
    }
  } catch (e) {}
  return createSeedData();
}

function saveToStagingStorage() {
  try {
    localStorage.setItem(STAGING_STORAGE_KEY, JSON.stringify(store.appState));
    updateBackendIndicator('staging', 'Staging Lokal');
  } catch (e) {
    // Jika quota localStorage penuh karena gambar besar, tetap simpan di memori
    updateBackendIndicator('staging', 'Staging (Memori)');
  }
}

export function updateEnvBannerUI() {
  const banner = document.getElementById('staging-env-banner');
  if (!banner) return;
  if (isStagingMode()) {
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

export function updateBackendIndicator(status, labelText) {
  store.isBackendConnected = status === 'connected';
  const dot = document.getElementById('backend-status-dot');
  const label = document.getElementById('backend-status-label');
  if (dot) {
    if (status === 'connected') {
      dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
    } else if (status === 'syncing') {
      dot.className = 'w-2 h-2 rounded-full bg-sky-400 animate-ping';
    } else if (status === 'staging') {
      dot.className = 'w-2 h-2 rounded-full bg-violet-400';
    } else {
      dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    }
  }
  if (label) {
    label.textContent =
      labelText ||
      (status === 'connected'
        ? 'Cloud Sheets'
        : status === 'staging'
        ? 'Staging Lokal'
        : 'Memori');
  }
  updateEnvBannerUI();
}

export function saveState() {
  if (store.currentRole === 'viewer') return;

  if (isStagingMode()) {
    saveToStagingStorage();
    return;
  }

  clearTimeout(backendSyncTimer);
  if (isGoogleAppsScriptEnv() || getBackendApiUrl()) {
    updateBackendIndicator('syncing', 'Menyimpan...');
  }
  backendSyncTimer = setTimeout(() => {
    pushToBackendServer(false);
  }, 650);
}

export async function pushToBackendServer(notifyUser = false) {
  if (store.currentRole === 'viewer') {
    if (notifyUser) showToast('Mode Rangers hanya dapat membaca data.', 'error');
    return false;
  }

  if (isStagingMode()) {
    saveToStagingStorage();
    if (notifyUser) {
      showToast('Tersimpan aman di Mode Staging Lokal (tidak menyentuh Google Sheets Production).', 'info');
    }
    return true;
  }

  try {
    if (isGoogleAppsScriptEnv()) {
      updateBackendIndicator('syncing', 'Menyimpan...');
      const res = await runGasMethod('apiSaveState', store.appState, store.authToken || '');
      if (res && res.ok) {
        if (res.state) {
          const preservedPins = !store.serverAuthSupported && store.appState && store.appState.rolePins && !res.state.rolePins
            ? { ...store.appState.rolePins }
            : null;
          store.appState = normalizeState(res.state);
          if (preservedPins) store.appState.rolePins = preservedPins;
        }
        saveProductionCache();
        updateBackendIndicator('connected', 'Cloud Sheets');
        if (notifyUser) {
          triggerRenderAll();
          showToast('Data & foto berhasil disimpan ke Google Sheets & Drive!');
        }
        return true;
      } else if (res && res.error) {
        throw new Error(res.error);
      }
    }

    const apiUrl = getBackendApiUrl();
    if (!apiUrl) {
      updateBackendIndicator('offline', 'Memori');
      if (notifyUser) showToast('Masukkan URL Web App Google Apps Script terlebih dahulu.', 'error');
      return false;
    }

    updateBackendIndicator('syncing', 'Menyimpan...');
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveState',
        authToken: store.authToken || '',
        role: store.currentRole,
        state: store.appState
      })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data && data.ok) {
      if (data.state) {
        const preservedPins = !store.serverAuthSupported && store.appState && store.appState.rolePins && !data.state.rolePins
          ? { ...store.appState.rolePins }
          : null;
        store.appState = normalizeState(data.state);
        if (preservedPins) store.appState.rolePins = preservedPins;
      }
      saveProductionCache();
      updateBackendIndicator('connected', 'Cloud Sheets');
      if (notifyUser) {
        triggerRenderAll();
        showToast('Sinkronisasi ke Google Sheets berhasil!');
      }
      return true;
    } else if (data && data.error) {
      throw new Error(data.error);
    }
  } catch (err) {
    updateBackendIndicator('offline', 'Gagal Sync');
    if (notifyUser) {
      showToast('Gagal menyimpan ke Google Apps Script: ' + (err.message || err), 'error');
    }
  }
  return false;
}

function applyLatestWeekOnLanding(stateObj) {
  applyDefaultLandingWeek(stateObj);
  if (!store.userSelectedWeekId && !store.newsWeekId && stateObj && Array.isArray(stateObj.weeks) && stateObj.weeks.length > 0) {
    const latest = stateObj.weeks[stateObj.weeks.length - 1];
    if (latest) {
      stateObj.activeWeekId = latest.id;
      const ms = Array.isArray(latest.matches) ? latest.matches : [];
      const firstUnplayed = ms.find((m) => m && !m.played);
      stateObj.activeMatchId = ms.length > 0 ? (firstUnplayed || ms[0]).id : '';
    }
  }
}

export async function pullFromBackendServer(notifyUser = true, allowFromStaging = false) {
  if (isStagingMode() && !allowFromStaging) {
    store.appState = loadInitialState();
    applyLatestWeekOnLanding(store.appState);
    updateBackendIndicator('staging', 'Staging Lokal');
    triggerRenderAll();
    if (notifyUser) showToast('Data Staging Lokal dimuat ulang.', 'info');
    return;
  }

  try {
    if (isGoogleAppsScriptEnv()) {
      updateBackendIndicator('syncing', 'Memuat...');
      const data = await runGasMethod('apiGetState');
      if (data && data.ok && data.state) {
        store.appState = normalizeState(data.state);
        applyLatestWeekOnLanding(store.appState);
        if (isStagingMode()) {
          saveToStagingStorage();
        } else {
          saveProductionCache();
          updateBackendIndicator('connected', 'Cloud Sheets');
        }
        triggerRenderAll();
        if (notifyUser) showToast('Data terbaru berhasil dimuat dari Google Sheets!');
        return;
      }
    }

    const apiUrl = getBackendApiUrl();
    if (!apiUrl) {
      updateBackendIndicator(isStagingMode() ? 'staging' : 'offline', isStagingMode() ? 'Staging Lokal' : 'Memori');
      if (notifyUser) showToast('URL Web App Google Apps Script belum diatur.', 'error');
      return;
    }

    updateBackendIndicator('syncing', 'Memuat...');
    const sep = apiUrl.indexOf('?') === -1 ? '?' : '&';
    const res = await fetch(`${apiUrl}${sep}action=state`);
    if (!res.ok) throw new Error('Server offline');
    const data = await res.json();
    if (data && data.ok && data.state) {
      store.appState = normalizeState(data.state);
      applyLatestWeekOnLanding(store.appState);
      if (isStagingMode()) {
        saveToStagingStorage();
        if (notifyUser) {
          showToast('Salinan data Production berhasil ditarik ke Staging Lokal (perubahan lokal tetap aman!).');
        }
      } else {
        saveProductionCache();
        updateBackendIndicator('connected', 'Cloud Sheets');
        if (notifyUser) showToast('Data terbaru berhasil dimuat dari Google Sheets!');
      }
      triggerRenderAll();
    }
  } catch (err) {
    updateBackendIndicator(isStagingMode() ? 'staging' : 'offline', isStagingMode() ? 'Staging Lokal' : 'Memori');
    if (notifyUser) showToast('Tidak dapat menarik data dari Google Sheets.', 'error');
  }
}

export async function initBackendSync() {
  if (isStagingMode()) {
    updateBackendIndicator('staging', 'Staging Lokal');
    return false;
  }

  try {
    if (isGoogleAppsScriptEnv()) {
      updateBackendIndicator('syncing', 'Memuat...');
      const [healthRes, stateRes] = await Promise.allSettled([
        runGasMethod('apiHealthCheck'),
        runGasMethod('apiGetState')
      ]);
      const health = healthRes.status === 'fulfilled' ? healthRes.value : null;
      const payload = stateRes.status === 'fulfilled' ? stateRes.value : null;
      if (health && health.ok) {
        store.serverAuthSupported = Boolean(health.authV2);
      }
      if (payload && payload.ok && payload.state && Array.isArray(payload.state.players)) {
        store.appState = normalizeState(payload.state);
        applyLatestWeekOnLanding(store.appState);
        saveProductionCache();
        updateBackendIndicator('connected', 'Cloud Sheets');
        triggerRenderAll();
        return true;
      }
      if (health && health.ok) {
        updateBackendIndicator('connected', 'Cloud Sheets');
        return true;
      }
      return false;
    }

    const apiUrl = getBackendApiUrl();
    if (!apiUrl) {
      updateBackendIndicator('offline', 'Memori');
      return false;
    }

    updateBackendIndicator('syncing', 'Memuat...');
    const sep = apiUrl.indexOf('?') === -1 ? '?' : '&';

    // Jalankan action=state dan action=health SECARA PARALEL agar waktu muat 2x lebih cepat
    const [stateSettled, healthSettled] = await Promise.allSettled([
      fetch(`${apiUrl}${sep}action=state`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${apiUrl}${sep}action=health`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
    ]);

    const payload = stateSettled.status === 'fulfilled' ? stateSettled.value : null;
    const health = healthSettled.status === 'fulfilled' ? healthSettled.value : null;

    if (health && health.ok) {
      store.serverAuthSupported = Boolean(health.authV2);
    }

    if (payload && payload.ok && payload.state && Array.isArray(payload.state.players)) {
      store.appState = normalizeState(payload.state);
      applyLatestWeekOnLanding(store.appState);
      saveProductionCache();
      updateBackendIndicator('connected', 'Cloud Sheets');
      triggerRenderAll();
      return true;
    }

    if (health && health.ok) {
      updateBackendIndicator('connected', 'Cloud Sheets');
      return true;
    }

    throw new Error('Offline');
  } catch (err) {
    updateBackendIndicator('offline', hasProductionCache() ? 'Cache Lokal' : 'Memori');
    return false;
  }
}

export async function verifyPinWithBackend(role, pin) {
  // Di mode staging, verifikasi dilakukan secara lokal
  if (isStagingMode()) {
    return { mode: 'local_fallback' };
  }

  try {
    if (isGoogleAppsScriptEnv()) {
      const res = await runGasMethod('apiVerifyPin', role, pin);
      if (res && typeof res.ok === 'boolean') {
        if (res.unsupported) return { mode: 'local_fallback' };
        store.serverAuthSupported = true;
        return { mode: 'server', ...res };
      }
    }

    const apiUrl = getBackendApiUrl();
    if (!apiUrl) return { mode: 'local_fallback' };

    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'verifyPin', role, pin })
    });
    if (!res.ok) return { mode: 'local_fallback' };
    const data = await res.json();

    // Backend versi lama (v1) tidak mengenal action 'verifyPin'
    if (data && (data.unsupported || (data.error && /unknown action|tidak dikenal/i.test(data.error)))) {
      store.serverAuthSupported = false;
      return { mode: 'local_fallback' };
    }
    if (data && typeof data.ok === 'boolean') {
      store.serverAuthSupported = true;
      return { mode: 'server', ...data };
    }
  } catch (e) {
    // Jika offline atau jaringan error, izinkan fallback hanya jika server belum v2
    if (store.serverAuthSupported) {
      return { mode: 'server', ok: false, error: 'Gagal menghubungi server autentikasi.' };
    }
  }

  return { mode: 'local_fallback' };
}

export async function updatePinsOnBackend(superAdminPin, adminPin) {
  if (isStagingMode() || !store.serverAuthSupported) {
    return { mode: 'local_fallback', ok: true };
  }

  try {
    if (isGoogleAppsScriptEnv()) {
      const res = await runGasMethod('apiUpdatePins', store.authToken, superAdminPin, adminPin);
      if (res && res.unsupported) {
        store.serverAuthSupported = false;
        return { mode: 'local_fallback', ok: true };
      }
      return { mode: 'server', ...res };
    }

    const apiUrl = getBackendApiUrl();
    if (!apiUrl) return { mode: 'local_fallback', ok: true };

    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'updatePins',
        authToken: store.authToken,
        superAdminPin,
        adminPin
      })
    });
    const data = await res.json();
    if (data && (data.unsupported || (data.error && /unknown action|tidak dikenal/i.test(data.error)))) {
      store.serverAuthSupported = false;
      return { mode: 'local_fallback', ok: true };
    }
    return { mode: 'server', ...data };
  } catch (err) {
    return { mode: 'server', ok: false, error: err.message || 'Gagal memperbarui sandi di server.' };
  }
}

export function switchEnvironmentMode(targetMode) {
  if (targetMode !== 'staging' && targetMode !== 'production') return;
  store.envMode = targetMode;
  try {
    sessionStorage.setItem(ENV_SESSION_KEY, targetMode);
  } catch (e) {}

  // Reset token saat berpindah environment
  store.authToken = '';

  if (targetMode === 'staging') {
    store.appState = loadInitialState();
    updateBackendIndicator('staging', 'Staging Lokal');
    triggerRenderAll();
    showToast('Beralih ke Mode Staging Lokal — perubahan tidak menyentuh Google Sheets Production.', 'info');
  } else {
    showToast('Beralih ke Mode Production — menyambungkan ke Google Sheets Live...', 'info');
    initBackendSync();
  }
  openBackendConfigModal();
}

export function pullProductionSnapshotToStaging() {
  if (!isStagingMode()) {
    pullFromBackendServer(true, false);
    return;
  }
  pullFromBackendServer(true, true);
}

export function clearStagingLocalCache() {
  try {
    localStorage.removeItem(STAGING_STORAGE_KEY);
  } catch (e) {}
  store.appState = createSeedData();
  saveToStagingStorage();
  triggerRenderAll();
  showToast('Cache Staging Lokal di-reset ke data simulasi awal.');
}

export function openBackendConfigModal() {
  const apiUrl = getBackendApiUrl();
  const urlInput = document.getElementById('backend-api-url-input');
  if (urlInput) urlInput.value = apiUrl;

  const box = document.getElementById('backend-modal-status-box');
  const stagingBtn = document.getElementById('env-btn-staging');
  const prodBtn = document.getElementById('env-btn-production');
  const stagingTools = document.getElementById('staging-snapshot-tools');

  if (stagingBtn && prodBtn) {
    if (isStagingMode()) {
      stagingBtn.className = 'py-2 px-3 rounded-xl text-xs font-extrabold border bg-violet-600 text-white border-violet-400';
      prodBtn.className = 'py-2 px-3 rounded-xl text-xs font-bold border bg-kpr-elevated text-zinc-400 border-kpr-border hover:text-white';
    } else {
      prodBtn.className = 'py-2 px-3 rounded-xl text-xs font-extrabold border bg-emerald-600 text-white border-emerald-400';
      stagingBtn.className = 'py-2 px-3 rounded-xl text-xs font-bold border bg-kpr-elevated text-zinc-400 border-kpr-border hover:text-white';
    }
  }

  if (stagingTools) {
    if (isStagingMode()) stagingTools.classList.remove('hidden');
    else stagingTools.classList.add('hidden');
  }

  if (box) {
    if (isStagingMode()) {
      box.innerHTML = `<span class="text-violet-400 font-extrabold">Mode STAGING (Lokal Aman)</span> — Semua perubahan hanya disimpan di browser lokal Anda dan <strong>tidak</strong> mengubah Google Sheets Production.`;
    } else if (isGoogleAppsScriptEnv()) {
      box.innerHTML = `<span class="text-emerald-400 font-extrabold">Production (Google Apps Script)</span> — Auth Server V2: <strong>${store.serverAuthSupported ? 'Aktif' : 'Legacy'}</strong>.`;
    } else if (store.isBackendConnected) {
      box.innerHTML = `<span class="text-emerald-400 font-extrabold">Production (Cloud Google Sheets)</span> — Auth Server V2: <strong class="${store.serverAuthSupported ? 'text-emerald-300' : 'text-amber-300'}">${store.serverAuthSupported ? 'Aktif (Aman)' : 'Belum Upgrade Kode.gs'}</strong><div class="text-[10px] text-zinc-400 mt-1 break-all">${escapeHtml(apiUrl)}</div>`;
    } else {
      box.innerHTML = `<span class="text-amber-400 font-extrabold">Production (Belum Terhubung)</span> — Tempel URL Web App Google Apps Script (<code class="text-zinc-200">.../exec</code>) di bawah.`;
    }
  }
  openModal('modal-backend-config');
}

export function handleSaveBackendUrl(e) {
  e.preventDefault();
  const val = document.getElementById('backend-api-url-input').value.trim();
  store.runtimeBackendUrl = val;
  closeModal('modal-backend-config');
  if (!isStagingMode()) {
    initBackendSync();
  }
  showToast('URL Google Apps Script diperbarui untuk sesi ini!');
}

export async function copyShareableCloudUrl(roleTarget) {
  const apiUrl = getBackendApiUrl();
  if (!apiUrl) {
    showToast('Isi terlebih dahulu URL Web App Google Apps Script (.../exec) di atas.', 'error');
    return;
  }
  const baseUrl = window.location.href.split('?')[0];
  const shareUrl = `${baseUrl}?api=${encodeURIComponent(apiUrl)}`;
  const ok = await copyTextToClipboard(shareUrl);
  if (ok) {
    showToast(`Link ${roleTarget === 'viewer' ? 'Viewer' : 'Admin'} yang terhubung ke Sheets berhasil disalin!`);
  } else {
    showToast('Gagal menyalin tautan.', 'error');
  }
}

// =========================================================
// KOMENTAR PUBLIK ARTIKEL NEWS (TERBUKA UNTUK SEMUA PENGUNJUNG)
// =========================================================
export async function submitArticleCommentToBackend(weekId, articleKey, author, text) {
  const commentKey = `${String(weekId)}__${String(articleKey)}`;
  const cleanAuthor = String(author || 'Pengunjung KPR').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Pengunjung KPR';
  const cleanText = String(text || '').trim().slice(0, 500);
  if (!cleanText) return { ok: false, error: 'Komentar tidak boleh kosong.' };

  if (!store.appState.articleComments || typeof store.appState.articleComments !== 'object') {
    store.appState.articleComments = {};
  }
  if (!Array.isArray(store.appState.articleComments[commentKey])) {
    store.appState.articleComments[commentKey] = [];
  }

  const localComment = {
    id: `cmt_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    author: cleanAuthor,
    text: cleanText,
    role: store.currentRole || 'viewer',
    createdAt: new Date().toISOString()
  };

  store.appState.articleComments[commentKey].push(localComment);

  // Mode Staging Lokal: simpan langsung ke localStorage Staging tanpa menyentuh Production
  if (isStagingMode()) {
    saveToStagingStorage();
    return { ok: true, comment: localComment, syncedCloud: false };
  }

  // Mode Production: kirim ke endpoint publik addArticleComment (bisa dipakai Viewer tanpa PIN!)
  saveProductionCache();
  try {
    let data = null;
    if (isGoogleAppsScriptEnv()) {
      data = await runGasMethod('apiAddArticleComment', String(weekId), String(articleKey), cleanAuthor, cleanText, store.authToken || '');
    } else {
      const apiUrl = getBackendApiUrl();
      if (apiUrl) {
        const res = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'addArticleComment',
            weekId: String(weekId),
            articleKey: String(articleKey),
            author: cleanAuthor,
            text: cleanText,
            authToken: store.authToken || ''
          })
        });
        if (res.ok) data = await res.json();
      }
    }

    if (data && data.ok) {
      if (Array.isArray(data.comments)) {
        store.appState.articleComments[commentKey] = data.comments;
        saveProductionCache();
      }
      return { ok: true, comment: data.comment || localComment, syncedCloud: true };
    }

    // Fallback bila server Google Apps Script masih versi lama (belum di-redeploy Kode.gs terbaru)
    if (store.currentRole !== 'viewer') {
      const pushed = await pushToBackendServer(false);
      return { ok: true, comment: localComment, syncedCloud: Boolean(pushed) };
    }
    return { ok: true, comment: localComment, syncedCloud: false, needsBackendUpgrade: true };
  } catch (err) {
    if (store.currentRole !== 'viewer') {
      const pushed = await pushToBackendServer(false);
      return { ok: true, comment: localComment, syncedCloud: Boolean(pushed) };
    }
    return { ok: true, comment: localComment, syncedCloud: false };
  }
}

export async function deleteArticleCommentFromBackend(weekId, articleKey, commentId) {
  if (store.currentRole === 'viewer') return { ok: false, error: 'Hanya Admin yang dapat menghapus komentar.' };
  const commentKey = `${String(weekId)}__${String(articleKey)}`;
  if (store.appState.articleComments && Array.isArray(store.appState.articleComments[commentKey])) {
    store.appState.articleComments[commentKey] = store.appState.articleComments[commentKey].filter(
      (c) => String(c.id) !== String(commentId)
    );
  }

  if (isStagingMode()) {
    saveToStagingStorage();
    return { ok: true };
  }

  saveProductionCache();
  try {
    let data = null;
    if (isGoogleAppsScriptEnv()) {
      data = await runGasMethod('apiDeleteArticleComment', String(weekId), String(articleKey), String(commentId), store.authToken || '');
    } else {
      const apiUrl = getBackendApiUrl();
      if (apiUrl) {
        const res = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'deleteArticleComment',
            weekId: String(weekId),
            articleKey: String(articleKey),
            commentId: String(commentId),
            authToken: store.authToken || ''
          })
        });
        if (res.ok) data = await res.json();
      }
    }
    if (data && data.ok) {
      if (Array.isArray(data.comments)) {
        store.appState.articleComments[commentKey] = data.comments;
        saveProductionCache();
      }
      return { ok: true };
    }
    await pushToBackendServer(false);
    return { ok: true };
  } catch (err) {
    await pushToBackendServer(false);
    return { ok: true };
  }
}

export async function publishSlidesToMakeWebhook({ webhookUrl, caption, weekName, slides }) {
  if (isGoogleAppsScriptEnv()) {
    return runGasMethod('apiPublishToMakeWebhook', webhookUrl, caption, weekName, slides, store.authToken || '');
  }
  const apiUrl = getBackendApiUrl();
  if (!apiUrl) {
    throw new Error('URL Google Apps Script belum terhubung.');
  }
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'publishToMakeWebhook',
      authToken: store.authToken || '',
      webhookUrl,
      caption,
      weekName,
      slides
    })
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
