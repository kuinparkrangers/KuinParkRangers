// =========================================================
// ROLE ACCESS CONTROL & AUTENTIKASI PIN (SERVER-FIRST)
// =========================================================

import { DEFAULT_ROLE_PINS } from './config.js';
import { store, triggerRenderAll } from './state.js';
import {
  pushToBackendServer,
  verifyPinWithBackend,
  updatePinsOnBackend,
  isStagingMode
} from './backend.js';
import { escapeHtml, openModal, closeModal, showToast } from './utils.js';

// Pure-JS SHA-256 (identik di semua browser/HTTP/HTTPS) untuk menyimpan hash sandi aman di Cloud Sheets V1
function sha256Hex(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const maxWord = Math.pow(2, 32);
  let result = '';
  const words = [];
  const bytes = unescape(encodeURIComponent(ascii));
  const bitLength = bytes.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  const padded = bytes + '\x80' + '\x00'.repeat((55 - (bytes.length % 64) + 64) % 64);
  for (let i = 0; i < padded.length; i++) {
    words[i >> 2] = (words[i >> 2] || 0) | (padded.charCodeAt(i) << (((3 - i) % 4) * 8));
  }
  words[words.length] = (bitLength / maxWord) | 0;
  words[words.length] = bitLength | 0;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0, 8);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.length = 8;
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export function hashRolePin(role, pin) {
  return 'sha256:' + sha256Hex(`kpr_pin_v2:${String(role)}:${String(pin || '').trim()}`);
}

function getActiveAccessHashes() {
  const h = (store.appState && store.appState.accessHashes) || {};
  return {
    super_admin: String(h.super_admin || ''),
    admin: String(h.admin || '')
  };
}

export function initCurrentRole() {
  store.currentRole = 'viewer';
  store.authToken = '';
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('role')) {
      url.searchParams.delete('role');
      window.history.replaceState({}, document.title, url.toString());
    }
  } catch (e) {}
}

export function isSuperAdmin() {
  return store.currentRole === 'super_admin';
}

export function canInputScore() {
  return store.currentRole === 'super_admin' || store.currentRole === 'admin';
}

export function canManageLeague() {
  return store.currentRole === 'super_admin' || store.currentRole === 'admin';
}

export function canAccessFinance() {
  return store.currentRole === 'super_admin' || store.currentRole === 'admin';
}

export function isViewer() {
  return store.currentRole === 'viewer';
}

export function togglePasswordVisibility(inputId, btnEl) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const isPwd = inp.type === 'password';
  inp.type = isPwd ? 'text' : 'password';
  if (btnEl) {
    const icon = btnEl.querySelector('i');
    if (icon) {
      icon.className = isPwd ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
    }
  }
}

export function applyRolePermissionsUI() {
  const btn = document.getElementById('role-switcher-btn');
  const icon = document.getElementById('role-badge-icon');
  const label = document.getElementById('role-badge-label');

  if (btn && icon && label) {
    if (store.currentRole === 'super_admin') {
      btn.className = 'px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-extrabold text-amber-300 flex items-center gap-1.5 transition';
      icon.className = 'fa-solid fa-crown';
      label.textContent = 'Dr Doom';
    } else if (store.currentRole === 'admin') {
      btn.className = 'px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-extrabold text-emerald-300 flex items-center gap-1.5 transition';
      icon.className = 'fa-solid fa-futbol';
      label.textContent = 'Avengers';
    } else {
      btn.className = 'px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-extrabold text-sky-300 flex items-center gap-1.5 transition';
      icon.className = 'fa-solid fa-eye';
      label.textContent = 'Rangers';
    }
  }

  document.querySelectorAll('.super-admin-only').forEach((el) => {
    if (isSuperAdmin()) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });

  document.querySelectorAll('.admin-or-super-only').forEach((el) => {
    if (canAccessFinance()) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });

  // Sesuaikan jumlah kolom navigasi bawah di layar mobile (5 untuk Rangers, 7 untuk Avengers/Dr Doom)
  const mobileNav = document.getElementById('mobile-bottom-nav');
  if (mobileNav) {
    mobileNav.classList.remove('grid-cols-5', 'grid-cols-6', 'grid-cols-7');
    if (canAccessFinance()) {
      mobileNav.classList.add('grid-cols-7');
    } else {
      mobileNav.classList.add('grid-cols-5');
    }
  }

  // Tombol status Cloud/Staging juga selalu tampil di mode Staging agar developer mudah switch
  const backendBtn = document.getElementById('backend-status-btn');
  if (backendBtn) {
    if (isSuperAdmin() || isStagingMode()) backendBtn.classList.remove('hidden');
    else backendBtn.classList.add('hidden');
  }

  document.querySelectorAll('.liga-meta-field').forEach((inp) => {
    inp.disabled = !canManageLeague();
  });

  const logoWrapper = document.getElementById('club-logo-wrapper');
  const logoOverlay = document.getElementById('club-logo-hover-overlay');
  if (logoWrapper && logoOverlay) {
    if (isSuperAdmin()) {
      logoWrapper.classList.add('cursor-pointer');
      logoOverlay.classList.remove('hidden');
    } else {
      logoWrapper.classList.remove('cursor-pointer');
      logoOverlay.classList.add('hidden');
    }
  }

  const playerListCol = document.getElementById('master-player-list-col');
  if (playerListCol) {
    if (isSuperAdmin()) {
      playerListCol.classList.remove('lg:col-span-3');
      playerListCol.classList.add('lg:col-span-2');
    } else {
      playerListCol.classList.remove('lg:col-span-2');
      playerListCol.classList.add('lg:col-span-3');
    }
  }

  const hint = document.getElementById('match-role-hint');
  if (hint) {
    if (isSuperAdmin()) {
      hint.innerHTML = 'Mode <strong class="text-amber-300">Dr Doom</strong>: Akses penuh mengatur liga, jadwal 12 match, susunan formasi, kas, sandi, kunci match &amp; skor.';
    } else if (store.currentRole === 'admin') {
      hint.innerHTML = 'Mode <strong class="text-emerald-300">Avengers</strong>: Dapat mengatur jadwal liga, bobot rating, tim &amp; pemain tim, kehadiran, kas serta update skor (selama match belum di-Lock Dr Doom).';
    } else {
      hint.innerHTML = 'Mode <strong class="text-sky-300">Rangers</strong>: Tampilan baca saja (Read-Only) untuk melihat formasi, skor, profil pemain &amp; statistik.';
    }
  }
}

function refreshSuperAdminPinSettingsUI() {
  const pins = (store.appState && store.appState.rolePins) || DEFAULT_ROLE_PINS;
  const hashes = getActiveAccessHashes();
  const saPin = String(pins.super_admin || DEFAULT_ROLE_PINS.super_admin);
  const adPin = String(pins.admin || DEFAULT_ROLE_PINS.admin);

  const pinSettingsBox = document.getElementById('super-admin-pin-settings');
  const pinDisplayEl = document.getElementById('super-admin-active-pin-display');
  const pinHintEl = document.getElementById('role-pin-hint');
  const authModeBadge = document.getElementById('role-auth-mode-badge');
  const saInput = document.getElementById('cfg-pin-super-admin');
  const adInput = document.getElementById('cfg-pin-admin');

  const isServerV2 = store.serverAuthSupported && !isStagingMode();
  const isCloudHashMode = !isStagingMode() && !isServerV2;
  const hasAnyCloudHash = Boolean(hashes.super_admin || hashes.admin);

  if (authModeBadge) {
    if (isStagingMode()) {
      authModeBadge.innerHTML = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300 border border-violet-500/30">Staging Lokal (Sandi Default: 9999 / 1234)</span>`;
    } else if (store.serverAuthSupported) {
      authModeBadge.innerHTML = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"><i class="fa-solid fa-lock mr-1"></i>Verifikasi Sandi Server V2 Aktif</span>`;
    } else {
      authModeBadge.innerHTML = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"><i class="fa-solid fa-shield-halved mr-1"></i>Cloud Sync Aktif (Sandi Terenkripsi SHA-256)</span>`;
    }
  }

  if (isSuperAdmin()) {
    if (pinSettingsBox) pinSettingsBox.classList.remove('hidden');
    const hidePlainInputs = isServerV2 || (isCloudHashMode && hasAnyCloudHash);
    if (saInput) {
      saInput.value = hidePlainInputs ? '' : saPin;
      saInput.placeholder = hidePlainInputs ? 'Sandi baru (kosongkan jika tetap)' : saPin;
    }
    if (adInput) {
      adInput.value = hidePlainInputs ? '' : adPin;
      adInput.placeholder = hidePlainInputs ? 'Sandi baru (kosongkan jika tetap)' : adPin;
    }

    if (pinDisplayEl) {
      if (isServerV2) {
        pinDisplayEl.innerHTML = `<span class="text-emerald-300 font-bold"><i class="fa-solid fa-shield-halved mr-1"></i>Sandi tersimpan aman di Script Properties server. Isi salah satu atau kedua kolom di bawah untuk mengganti sandi.</span>`;
      } else if (isCloudHashMode && hasAnyCloudHash) {
        const saLabel = hashes.super_admin ? '<strong class="text-amber-300 font-black">Kustom (Terenkripsi)</strong>' : `<strong class="text-zinc-300 font-black">Default (${escapeHtml(saPin)})</strong>`;
        const adLabel = hashes.admin ? '<strong class="text-emerald-300 font-black">Kustom (Terenkripsi)</strong>' : `<strong class="text-zinc-300 font-black">Default (${escapeHtml(adPin)})</strong>`;
        pinDisplayEl.innerHTML = `<span>Dr Doom: ${saLabel}</span><span>Avengers: ${adLabel}</span>`;
      } else {
        pinDisplayEl.innerHTML = `<span>Dr Doom: <strong class="text-amber-300 font-black">${escapeHtml(saPin)}</strong></span><span>Avengers: <strong class="text-emerald-300 font-black">${escapeHtml(adPin)}</strong></span>`;
      }
    }
    if (pinHintEl) {
      pinHintEl.textContent = hidePlainInputs
        ? 'Masukkan sandi baru pada kolom di bawah untuk mengganti sandi Dr Doom / Avengers.'
        : `Sandi Aktif — Dr Doom: ${saPin} • Avengers: ${adPin}`;
    }
  } else {
    if (pinSettingsBox) pinSettingsBox.classList.add('hidden');
    if (pinDisplayEl) pinDisplayEl.innerHTML = '';
    if (pinHintEl) {
      pinHintEl.textContent = isStagingMode()
        ? 'Mode Staging Lokal — Default Sandi Dr Doom: 9999, Avengers: 1234.'
        : 'Hubungi Dr Doom untuk mendapatkan sandi akses.';
    }
  }
}

export function openRoleModal() {
  selectRoleOption(store.currentRole);
  const pinInput = document.getElementById('role-pin-input');
  if (pinInput) {
    pinInput.value = '';
    pinInput.type = 'password';
  }
  const toggleBtn = document.getElementById('role-pin-toggle-btn');
  if (toggleBtn) {
    const ic = toggleBtn.querySelector('i');
    if (ic) ic.className = 'fa-solid fa-eye';
  }
  refreshSuperAdminPinSettingsUI();
  openModal('modal-role-access');
}

export function selectRoleOption(role) {
  document.getElementById('selected-target-role').value = role;
  ['super_admin', 'admin', 'viewer'].forEach((r) => {
    const el = document.getElementById(`role-opt-${r}`);
    if (!el) return;
    if (r === role) {
      el.className = 'w-full text-left p-3.5 rounded-xl border-2 border-pink-500 bg-pink-500/10 transition flex items-start gap-3';
    } else {
      el.className = 'w-full text-left p-3.5 rounded-xl border border-kpr-border bg-kpr-elevated/60 hover:bg-kpr-elevated transition flex items-start gap-3';
    }
  });

  const pinBox = document.getElementById('role-pin-input-box');
  if (role === 'viewer' || role === store.currentRole) {
    pinBox.classList.add('hidden');
  } else {
    pinBox.classList.remove('hidden');
    document.getElementById('role-pin-input').focus();
  }
}

export async function handleConfirmRoleSwitch(e) {
  e.preventDefault();
  const targetRole = document.getElementById('selected-target-role').value;
  const enteredPin = document.getElementById('role-pin-input').value.trim();
  const submitBtn = document.getElementById('role-switch-submit-btn');

  if (targetRole === 'viewer') {
    store.currentRole = 'viewer';
    store.authToken = '';
    closeModal('modal-role-access');
    triggerRenderAll();
    showToast('Beralih ke mode Viewer (Read-Only)');
    return;
  }

  if (targetRole !== store.currentRole) {
    if (!enteredPin) {
      showToast('Masukkan sandi / PIN akses terlebih dahulu.', 'error');
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Memverifikasi...';
    }

    try {
      const serverCheck = await verifyPinWithBackend(targetRole, enteredPin);
      if (serverCheck.mode === 'server') {
        if (!serverCheck.ok) {
          showToast(serverCheck.error || 'Sandi / PIN akses salah! (Ditolak oleh server)', 'error');
          return;
        }
        store.authToken = serverCheck.authToken || '';
      } else {
        const hashes = getActiveAccessHashes();
        const expectedHash = hashes[targetRole];
        if (expectedHash) {
          if (hashRolePin(targetRole, enteredPin) !== expectedHash) {
            showToast('Sandi / PIN akses salah! Silakan periksa kembali.', 'error');
            return;
          }
        } else {
          const pins = (store.appState && store.appState.rolePins) || DEFAULT_ROLE_PINS;
          const expectedPin = String(pins[targetRole] || DEFAULT_ROLE_PINS[targetRole]);
          if (enteredPin !== expectedPin) {
            showToast('Sandi / PIN akses salah! Silakan periksa kembali.', 'error');
            return;
          }
        }
        store.authToken = '';
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Aktifkan Mode';
      }
    }
  }

  store.currentRole = targetRole;
  closeModal('modal-role-access');
  triggerRenderAll();
  const labelMap = { super_admin: 'Dr Doom', admin: 'Avengers', viewer: 'Rangers (Read-Only)' };
  showToast(`Berhasil beralih ke mode ${labelMap[targetRole] || targetRole}`);
}

export async function saveCustomRolePins(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!isSuperAdmin()) {
    showToast('Hanya Dr Doom yang dapat mengubah sandi.', 'error');
    return;
  }

  const saInput = document.getElementById('cfg-pin-super-admin');
  const adInput = document.getElementById('cfg-pin-admin');
  const saveBtn = document.getElementById('btn-save-role-pins');

  const rawSaPin = saInput ? saInput.value.trim() : '';
  const rawAdPin = adInput ? adInput.value.trim() : '';

  if (!rawSaPin && !rawAdPin) {
    showToast('Isi sandi baru untuk Dr Doom atau Avengers terlebih dahulu.', 'error');
    return;
  }
  if ((rawSaPin && /\s/.test(rawSaPin)) || (rawAdPin && /\s/.test(rawAdPin))) {
    showToast('Sandi / PIN tidak boleh mengandung spasi.', 'error');
    return;
  }
  if ((rawSaPin && rawSaPin.length < 4) || (rawAdPin && rawAdPin.length < 4)) {
    showToast('Sandi / PIN minimal 4 karakter.', 'error');
    return;
  }

  const origBtnText = saveBtn ? saveBtn.innerHTML : '';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Menyimpan Sandi...`;
  }

  try {
    const res = await updatePinsOnBackend(rawSaPin, rawAdPin);
    if (res.mode === 'server') {
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui sandi di server.', 'error');
        return;
      }
      refreshSuperAdminPinSettingsUI();
      const changed = [];
      if (rawSaPin) changed.push('Dr Doom');
      if (rawAdPin) changed.push('Avengers');
      showToast(`Sandi ${changed.join(' & ')} berhasil diperbarui secara aman di server!`);
      return;
    }

    const currentPins = (store.appState && store.appState.rolePins) || DEFAULT_ROLE_PINS;
    const prevPins = {
      super_admin: String(currentPins.super_admin || DEFAULT_ROLE_PINS.super_admin),
      admin: String(currentPins.admin || DEFAULT_ROLE_PINS.admin)
    };
    const prevHashes = getActiveAccessHashes();

    const nextPins = {
      super_admin: rawSaPin || prevPins.super_admin,
      admin: rawAdPin || prevPins.admin
    };
    const nextHashes = {
      super_admin: rawSaPin ? hashRolePin('super_admin', rawSaPin) : prevHashes.super_admin,
      admin: rawAdPin ? hashRolePin('admin', rawAdPin) : prevHashes.admin
    };

    store.appState.rolePins = nextPins;
    store.appState.accessHashes = nextHashes;
    const savedOk = await pushToBackendServer(false);
    if (!savedOk) {
      store.appState.rolePins = prevPins;
      store.appState.accessHashes = prevHashes;
      showToast('Gagal menyimpan perubahan sandi ke backend. Periksa koneksi lalu coba lagi.', 'error');
      return;
    }

    refreshSuperAdminPinSettingsUI();
    const changed = [];
    if (rawSaPin) changed.push('Super Admin');
    if (rawAdPin) changed.push('Admin');
    showToast(`Sandi ${changed.join(' & ')} berhasil diperbarui dan tersimpan permanen!`);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = origBtnText;
    }
  }
}
