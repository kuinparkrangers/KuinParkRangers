// =========================================================
// TAB 4: MASTER PEMAIN (+ KLIK BUKA KARTU PROFIL)
// =========================================================

import {
  store,
  getActiveWeek,
  getPlayerById,
  getPlayerPhotoForTeam,
  getLeagueJerseySlots,
  JERSEY_COLOR_PRESETS,
  triggerRenderAll
} from '../state.js';
import { isSuperAdmin } from '../auth.js';
import { saveState } from '../backend.js';
import { computePlayersStats } from '../rating.js';
import {
  buildAvatarDataUri,
  compressImageToDataURL,
  getPlayerInitials,
  formatRatingComma,
  getRatingBadgeHex,
  escapeHtml,
  openConfirmModal,
  showToast
} from '../utils.js';

export async function handlePlayerPhotoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    store.tempPlayerPhoto = await compressImageToDataURL(file, 160, 0.8);
    const img = document.getElementById('player-photo-preview-img');
    img.src = store.tempPlayerPhoto;
    img.classList.remove('hidden');
    document.getElementById('player-photo-preview-initials').classList.add('hidden');
    document.getElementById('remove-player-photo-btn').classList.remove('hidden');
  } catch (err) {
    showToast('Gagal mengompresi foto pemain.', 'error');
  }
  event.target.value = '';
}

export function clearPlayerPhotoPreview() {
  store.tempPlayerPhoto = '';
  document.getElementById('player-photo-preview-img').classList.add('hidden');
  document.getElementById('player-photo-preview-initials').classList.remove('hidden');
  document.getElementById('remove-player-photo-btn').classList.add('hidden');
}

export function updateInitialPreview() {
  const name = document.getElementById('player-name-input').value;
  document.getElementById('player-photo-preview-initials').textContent = getPlayerInitials(name);
}

let activeJerseyUploadKey = '';
let extraJerseySlotKeys = [];

export function renderPlayerJerseyUploadGrid() {
  const grid = document.getElementById('player-jersey-photos-grid');
  if (!grid) return;

  const tempMap = store.tempPlayerJerseyPhotos && typeof store.tempPlayerJerseyPhotos === 'object'
    ? store.tempPlayerJerseyPhotos
    : {};
  const mergedExtra = [...new Set([...extraJerseySlotKeys, ...Object.keys(tempMap)])];
  const slots = getLeagueJerseySlots(mergedExtra);

  const uploadedCount = Object.values(tempMap).filter((v) => typeof v === 'string' && v.trim()).length;
  const badgeEl = document.getElementById('player-jersey-count-badge');
  if (badgeEl) badgeEl.textContent = `${uploadedCount} Warna`;

  if (slots.length === 0) {
    grid.innerHTML = `<div class="col-span-2 text-[11px] text-zinc-500 text-center py-2">Pilih warna jersey di bawah untuk mulai mengunggah.</div>`;
  } else {
    grid.innerHTML = slots.map((slot) => {
      const photoUrl = tempMap[slot.key] || '';
      const isGkSlot = Boolean(slot.isGoalkeeper || slot.key === 'kiper');
      const teamHint = slot.teamNames && slot.teamNames.length > 0 ? slot.teamNames[0] : `Jersey ${slot.label}`;
      const isLightHex = slot.key === 'putih' || slot.key === 'kuning';
      const cardBorder = photoUrl
        ? (isGkSlot ? 'border-cyan-400/50' : 'border-pink-500/40')
        : (isGkSlot ? 'border-cyan-500/25' : 'border-white/10');
      return `
        <div class="rounded-xl bg-zinc-950/80 border ${cardBorder} p-2 flex flex-col gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            ${isGkSlot
              ? `<span class="w-4 h-4 rounded-full shrink-0 bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 flex items-center justify-center text-[8px]"><i class="fa-solid fa-hand"></i></span>`
              : `<span class="w-3 h-3 rounded-full shrink-0 border ${isLightHex ? 'border-zinc-500' : 'border-white/30'}" style="background-color:${slot.hex};"></span>`}
            <div class="min-w-0 flex-1">
              <div class="text-[11px] font-extrabold ${isGkSlot ? 'text-cyan-300' : 'text-white'} leading-tight truncate">${escapeHtml(slot.label)}</div>
              <div class="text-[9.5px] text-zinc-400 leading-tight truncate">${escapeHtml(teamHint)}</div>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div onclick="triggerPlayerJerseyUpload('${escapeHtml(slot.key)}')" class="w-11 h-11 rounded-full overflow-hidden border-2 shrink-0 cursor-pointer flex items-center justify-center bg-zinc-900 hover:scale-105 transition" style="border-color:${slot.hex};" title="Upload Foto Jersey ${escapeHtml(slot.label)}">
              ${photoUrl
                ? `<img src="${photoUrl}" alt="Jersey ${escapeHtml(slot.label)}" class="w-full h-full object-cover" />`
                : `<i class="fa-solid ${isGkSlot ? 'fa-hand' : 'fa-shirt'} text-base opacity-75" style="color:${slot.key === 'hitam' ? '#a1a1aa' : slot.hex};"></i>`}
            </div>
            <div class="flex items-center gap-1">
              <button type="button" onclick="triggerPlayerJerseyUpload('${escapeHtml(slot.key)}')" class="w-7 h-7 rounded-lg ${isGkSlot ? 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/40 text-cyan-300' : 'bg-pink-600/20 hover:bg-pink-600/35 border-pink-500/35 text-pink-300'} border text-[11px] flex items-center justify-center transition" title="Upload Foto Jersey ${escapeHtml(slot.label)}" aria-label="Upload Foto Jersey ${escapeHtml(slot.label)}">
                <i class="fa-solid fa-camera"></i>
              </button>
              ${photoUrl ? `
                <button type="button" onclick="removePlayerJerseyPhoto('${escapeHtml(slot.key)}')" class="w-7 h-7 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/30 text-rose-300 text-[11px] flex items-center justify-center transition" title="Hapus Foto Jersey ${escapeHtml(slot.label)}" aria-label="Hapus Foto Jersey ${escapeHtml(slot.label)}">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  const addSel = document.getElementById('add-jersey-color-select');
  const addRow = document.getElementById('add-jersey-slot-row');
  if (addSel && addRow) {
    const usedKeys = new Set(slots.map((s) => s.key));
    const available = JERSEY_COLOR_PRESETS.filter((p) => !usedKeys.has(p.key));
    if (available.length === 0) {
      addRow.classList.add('hidden');
    } else {
      addRow.classList.remove('hidden');
      addSel.innerHTML = available
        .map((p) => `<option value="${p.key}">+ Tambah Jersey ${escapeHtml(p.label)}</option>`)
        .join('');
    }
    document.dispatchEvent(new CustomEvent('kpr:sync-selects'));
  }
}

export function triggerPlayerJerseyUpload(colorKey) {
  if (!isSuperAdmin()) return;
  activeJerseyUploadKey = String(colorKey || '').trim().toLowerCase();
  const input = document.getElementById('player-jersey-photo-input');
  if (input) input.click();
}

export async function handlePlayerJerseyPhotoSelect(event) {
  const file = event.target.files && event.target.files[0];
  if (!file || !activeJerseyUploadKey) return;
  const targetKey = activeJerseyUploadKey;
  try {
    const compressed = await compressImageToDataURL(file, 160, 0.8);
    if (!store.tempPlayerJerseyPhotos || typeof store.tempPlayerJerseyPhotos !== 'object') {
      store.tempPlayerJerseyPhotos = {};
    }
    store.tempPlayerJerseyPhotos[targetKey] = compressed;
    if (!extraJerseySlotKeys.includes(targetKey)) extraJerseySlotKeys.push(targetKey);
    renderPlayerJerseyUploadGrid();
    const preset = JERSEY_COLOR_PRESETS.find((p) => p.key === targetKey);
    showToast(`Foto jersey ${preset ? preset.label : targetKey} siap disimpan!`);
  } catch (err) {
    showToast('Gagal mengompresi foto jersey pemain.', 'error');
  }
  event.target.value = '';
}

export function removePlayerJerseyPhoto(colorKey) {
  const key = String(colorKey || '').trim().toLowerCase();
  if (store.tempPlayerJerseyPhotos && key in store.tempPlayerJerseyPhotos) {
    delete store.tempPlayerJerseyPhotos[key];
  }
  renderPlayerJerseyUploadGrid();
}

export function addCustomJerseySlot() {
  const sel = document.getElementById('add-jersey-color-select');
  if (!sel || !sel.value) return;
  const key = String(sel.value).trim().toLowerCase();
  if (key && !extraJerseySlotKeys.includes(key)) {
    extraJerseySlotKeys.push(key);
  }
  renderPlayerJerseyUploadGrid();
}

export function handleSavePlayer(e) {
  e.preventDefault();
  if (!isSuperAdmin()) return;
  const editId = document.getElementById('edit-player-id').value;
  const name = document.getElementById('player-name-input').value.trim();
  const number = document.getElementById('player-number-input').value.trim();
  const preferredPos = (document.getElementById('player-pref-pos-input') && document.getElementById('player-pref-pos-input').value) || 'MID';
  if (!name) return;

  const cleanJerseyPhotos = {};
  Object.entries(store.tempPlayerJerseyPhotos || {}).forEach(([k, v]) => {
    const ck = String(k || '').trim().toLowerCase();
    if (ck && typeof v === 'string' && v.trim()) cleanJerseyPhotos[ck] = v.trim();
  });

  if (editId) {
    const p = store.appState.players.find((x) => x.id === editId);
    if (p) {
      p.name = name;
      p.number = number;
      p.preferredPos = preferredPos;
      p.photo = store.tempPlayerPhoto;
      p.jerseyPhotos = cleanJerseyPhotos;
    }
    showToast(`Profil & foto jersey ${name} berhasil diperbarui!`);
  } else {
    store.appState.players.push({
      id: 'p_' + Date.now(),
      name,
      number,
      preferredPos,
      photo: store.tempPlayerPhoto || buildAvatarDataUri(name, '#ec4899'),
      jerseyPhotos: cleanJerseyPhotos
    });
    showToast(`Pemain baru ${name} ditambahkan ke Master Pemain!`);
  }

  saveState();
  resetPlayerForm();
  triggerRenderAll();
}

export function editMasterPlayer(playerId) {
  if (!isSuperAdmin()) return;
  const p = store.appState.players.find((x) => x.id === playerId);
  if (!p) return;
  document.getElementById('edit-player-id').value = p.id;
  document.getElementById('player-name-input').value = p.name;
  document.getElementById('player-number-input').value = p.number || '';
  const posSel = document.getElementById('player-pref-pos-input');
  if (posSel) posSel.value = p.preferredPos || 'MID';
  document.getElementById('player-form-title').innerHTML = `<i class="fa-solid fa-user-pen text-amber-400"></i> <span>Edit Master Pemain</span>`;
  document.getElementById('player-form-submit-text').textContent = 'Update Pemain';
  document.getElementById('cancel-edit-player-btn').classList.remove('hidden');

  if (p.photo) {
    store.tempPlayerPhoto = p.photo;
    const img = document.getElementById('player-photo-preview-img');
    img.src = p.photo;
    img.classList.remove('hidden');
    document.getElementById('player-photo-preview-initials').classList.add('hidden');
    document.getElementById('remove-player-photo-btn').classList.remove('hidden');
  } else {
    clearPlayerPhotoPreview();
    updateInitialPreview();
  }

  store.tempPlayerJerseyPhotos = { ...(p.jerseyPhotos || {}) };
  extraJerseySlotKeys = Object.keys(store.tempPlayerJerseyPhotos);
  renderPlayerJerseyUploadGrid();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function resetPlayerForm() {
  document.getElementById('edit-player-id').value = '';
  document.getElementById('master-player-form').reset();
  document.getElementById('player-form-title').innerHTML = `<i class="fa-solid fa-user-plus text-pink-500"></i> <span>Tambah Master Pemain</span>`;
  document.getElementById('player-form-submit-text').textContent = 'Simpan Pemain';
  document.getElementById('cancel-edit-player-btn').classList.add('hidden');
  clearPlayerPhotoPreview();
  store.tempPlayerJerseyPhotos = {};
  extraJerseySlotKeys = [];
  renderPlayerJerseyUploadGrid();
  document.getElementById('player-photo-preview-initials').textContent = 'KPR';
}

export function deleteMasterPlayer(playerId) {
  if (!isSuperAdmin()) return;
  const p = getPlayerById(playerId);
  openConfirmModal(`Hapus ${p.name}?`, 'Pemain akan dihapus dari Master Pemain.', () => {
    store.appState.players = store.appState.players.filter((x) => x.id !== playerId);
    saveState();
    renderMasterPlayers();
    showToast(`${p.name} dihapus dari Master Pemain.`);
  });
}

let pendingMasterJerseyKey = '';

export function renderMasterJerseyGrid() {
  const grid = document.getElementById('master-jersey-grid');
  if (!grid) return;
  const mj = (store.appState && store.appState.masterJerseys) || {};
  const slots = getLeagueJerseySlots();
  grid.innerHTML = slots.map((slot) => {
    const imgUrl = mj[slot.key] || '';
    return `
      <div class="rounded-xl bg-kpr-elevated/90 border border-white/10 p-2.5 flex flex-col gap-2">
        <div class="flex items-center justify-between gap-1.5">
          <span class="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-white truncate">
            <span class="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0" style="background-color:${slot.hex};"></span>
            <span class="truncate">${escapeHtml(slot.label)}</span>
          </span>
          ${imgUrl ? `
            <button type="button" onclick="removeMasterJersey('${slot.key}')" class="text-[10px] text-rose-400 hover:text-rose-300" title="Hapus Master Jersey ${escapeHtml(slot.label)}">
              <i class="fa-solid fa-trash"></i>
            </button>
          ` : ''}
        </div>
        <div class="h-20 rounded-lg bg-white/95 border border-white/15 overflow-hidden flex items-center justify-center relative">
          ${imgUrl
            ? `<img src="${imgUrl}" alt="Master Jersey ${escapeHtml(slot.label)}" class="w-full h-full object-contain" />`
            : `<span class="text-[10px] font-bold text-zinc-400">Belum ada</span>`
          }
        </div>
        <button type="button" onclick="triggerMasterJerseyUpload('${slot.key}')" class="w-full py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-400/40 text-cyan-200 text-[10.5px] font-extrabold transition">
          ${imgUrl ? 'Ganti Jersey' : 'Upload Jersey'}
        </button>
      </div>
    `;
  }).join('');
}

export function triggerMasterJerseyUpload(colorKey) {
  if (!isSuperAdmin()) return;
  pendingMasterJerseyKey = String(colorKey || '').toLowerCase();
  const input = document.getElementById('master-jersey-file-input');
  if (input) input.click();
}

export async function handleMasterJerseyFileSelect(event) {
  const file = event.target && event.target.files && event.target.files[0];
  if (!file || !pendingMasterJerseyKey) return;
  try {
    const dataUrl = await compressImageToDataURL(file, 480, 0.85);
    if (!store.appState.masterJerseys || typeof store.appState.masterJerseys !== 'object') {
      store.appState.masterJerseys = {};
    }
    store.appState.masterJerseys[pendingMasterJerseyKey] = dataUrl;
    saveState();
    renderMasterJerseyGrid();
    showToast(`Master Jersey ${pendingMasterJerseyKey.toUpperCase()} berhasil disimpan!`);
  } catch (err) {
    showToast('Gagal memproses gambar Master Jersey.', 'error');
  } finally {
    pendingMasterJerseyKey = '';
    if (event.target) event.target.value = '';
  }
}

export function removeMasterJersey(colorKey) {
  if (!isSuperAdmin()) return;
  const key = String(colorKey || '').toLowerCase();
  if (store.appState.masterJerseys && store.appState.masterJerseys[key]) {
    delete store.appState.masterJerseys[key];
    saveState();
    renderMasterJerseyGrid();
    showToast(`Master Jersey ${key.toUpperCase()} dihapus.`);
  }
}

export function renderMasterPlayers() {
  renderMasterJerseyGrid();
  renderPlayerJerseyUploadGrid();

  const search = (document.getElementById('master-player-search').value || '').toLowerCase();
  const filtered = store.appState.players.filter((p) =>
    p.name.toLowerCase().includes(search) ||
    (p.number && String(p.number).includes(search)) ||
    (p.preferredPos && p.preferredPos.toLowerCase().includes(search))
  );

  document.getElementById('master-player-total').textContent = store.appState.players.length;
  const grid = document.getElementById('master-players-grid');

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-span-full bg-kpr-card rounded-2xl border border-kpr-border p-8 text-center text-xs text-zinc-400">Tidak ada pemain yang sesuai pencarian.</div>`;
    return;
  }

  const allowEdit = isSuperAdmin();
  const activeWeek = getActiveWeek();
  const presetByKey = new Map(JERSEY_COLOR_PRESETS.map((pr) => [pr.key, pr]));
  const careerMap = {};
  computePlayersStats(store.appState.weeks || []).forEach((s) => {
    careerMap[String(s.player.id)] = s;
  });

  grid.innerHTML = filtered.map((p) => {
    const cs = careerMap[String(p.id)];
    const avg = cs && cs.matches > 0 ? cs.avgRating : 0;
    const displayPhoto = getPlayerPhotoForTeam(p, null, activeWeek) || buildAvatarDataUri(p.name);
    const jerseyKeys = Object.keys(p.jerseyPhotos || {}).filter((k) => p.jerseyPhotos[k]);
    const jerseyDotsHtml = jerseyKeys.length > 0
      ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-900/90 border border-white/10" title="Foto Jersey: ${escapeHtml(jerseyKeys.map((k) => (presetByKey.get(k) ? presetByKey.get(k).label : k)).join(', '))}">
          <i class="fa-solid fa-shirt text-[8px] text-zinc-400 mr-0.5"></i>
          ${jerseyKeys.map((k) => {
            const pr = presetByKey.get(k);
            const hex = pr ? pr.hex : '#ec4899';
            return `<span class="w-2.5 h-2.5 rounded-full border border-white/40 inline-block" style="background-color:${hex};"></span>`;
          }).join('')}
        </span>`
      : '';
    return `
      <div class="bg-kpr-card rounded-2xl border border-kpr-border p-3.5 flex items-center justify-between gap-3 hover:border-pink-500/40 transition">
        <div class="flex items-center gap-3 min-w-0 cursor-pointer flex-1" onclick="openPlayerProfileModal('${p.id}')" title="Klik untuk melihat Kartu Profil & Statistik Karier">
          <img src="${displayPhoto}" alt="${escapeHtml(p.name)}" class="w-12 h-12 rounded-full object-cover border border-white/15 shrink-0" />
          <div class="min-w-0">
            <div class="text-sm font-extrabold text-white truncate hover:text-pink-400 transition">${escapeHtml(p.name)}</div>
            <div class="flex items-center gap-1.5 mt-1 flex-wrap">
              ${p.number ? `<span class="px-2 py-0.5 rounded bg-pink-500/15 border border-pink-500/30 text-[10px] font-black text-pink-300">#${escapeHtml(p.number)}</span>` : ''}
              <span class="px-2 py-0.5 rounded bg-zinc-900 border border-kpr-border text-[10px] font-bold text-emerald-300">${escapeHtml(p.preferredPos || 'MID')}</span>
              ${avg > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black text-white" style="background-color:${getRatingBadgeHex(avg)};">${formatRatingComma(avg)}</span>` : ''}
              ${jerseyDotsHtml}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <button onclick="openPlayerProfileModal('${p.id}')" class="p-2 rounded-xl bg-kpr-elevated hover:bg-pink-600/30 text-pink-300 text-xs" title="Lihat Kartu Profil">
            <i class="fa-solid fa-id-card"></i>
          </button>
          ${allowEdit ? `
          <button onclick="editMasterPlayer('${p.id}')" class="p-2 rounded-xl bg-kpr-elevated hover:bg-zinc-800 text-zinc-300 text-xs" title="Edit Pemain">
            <i class="fa-solid fa-pen"></i>
          </button>
          <button onclick="deleteMasterPlayer('${p.id}')" class="p-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 text-xs" title="Hapus Pemain">
            <i class="fa-solid fa-trash"></i>
          </button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}
