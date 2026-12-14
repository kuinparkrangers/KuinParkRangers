// =========================================================
// TAB 4: MASTER PEMAIN (+ KLIK BUKA KARTU PROFIL)
// =========================================================

import { store, getPlayerById } from '../state.js';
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

export function handleSavePlayer(e) {
  e.preventDefault();
  if (!isSuperAdmin()) return;
  const editId = document.getElementById('edit-player-id').value;
  const name = document.getElementById('player-name-input').value.trim();
  const number = document.getElementById('player-number-input').value.trim();
  const preferredPos = (document.getElementById('player-pref-pos-input') && document.getElementById('player-pref-pos-input').value) || 'MID';
  if (!name) return;

  if (editId) {
    const p = store.appState.players.find((x) => x.id === editId);
    if (p) {
      p.name = name;
      p.number = number;
      p.preferredPos = preferredPos;
      p.photo = store.tempPlayerPhoto;
    }
    showToast(`Profil ${name} berhasil diperbarui!`);
  } else {
    store.appState.players.push({
      id: 'p_' + Date.now(),
      name,
      number,
      preferredPos,
      photo: store.tempPlayerPhoto || buildAvatarDataUri(name, '#ec4899')
    });
    showToast(`Pemain baru ${name} ditambahkan ke Master Pemain!`);
  }

  saveState();
  resetPlayerForm();
  renderMasterPlayers();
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
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function resetPlayerForm() {
  document.getElementById('edit-player-id').value = '';
  document.getElementById('master-player-form').reset();
  document.getElementById('player-form-title').innerHTML = `<i class="fa-solid fa-user-plus text-pink-500"></i> <span>Tambah Master Pemain</span>`;
  document.getElementById('player-form-submit-text').textContent = 'Simpan Pemain';
  document.getElementById('cancel-edit-player-btn').classList.add('hidden');
  clearPlayerPhotoPreview();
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

export function renderMasterPlayers() {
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
  const careerMap = {};
  computePlayersStats(store.appState.weeks || []).forEach((s) => {
    careerMap[String(s.player.id)] = s;
  });

  grid.innerHTML = filtered.map((p) => {
    const cs = careerMap[String(p.id)];
    const avg = cs && cs.matches > 0 ? cs.avgRating : 0;
    return `
      <div class="bg-kpr-card rounded-2xl border border-kpr-border p-3.5 flex items-center justify-between gap-3 hover:border-pink-500/40 transition">
        <div class="flex items-center gap-3 min-w-0 cursor-pointer flex-1" onclick="openPlayerProfileModal('${p.id}')" title="Klik untuk melihat Kartu Profil & Statistik Karier">
          <img src="${p.photo || buildAvatarDataUri(p.name)}" alt="${escapeHtml(p.name)}" class="w-12 h-12 rounded-full object-cover border border-white/15 shrink-0" />
          <div class="min-w-0">
            <div class="text-sm font-extrabold text-white truncate hover:text-pink-400 transition">${escapeHtml(p.name)}</div>
            <div class="flex items-center gap-1.5 mt-1 flex-wrap">
              ${p.number ? `<span class="px-2 py-0.5 rounded bg-pink-500/15 border border-pink-500/30 text-[10px] font-black text-pink-300">#${escapeHtml(p.number)}</span>` : ''}
              <span class="px-2 py-0.5 rounded bg-zinc-900 border border-kpr-border text-[10px] font-bold text-emerald-300">${escapeHtml(p.preferredPos || 'MID')}</span>
              ${avg > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black text-white" style="background-color:${getRatingBadgeHex(avg)};">${formatRatingComma(avg)}</span>` : ''}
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
