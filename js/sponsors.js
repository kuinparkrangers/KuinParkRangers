// =========================================================
// LOGO KLUB & SPONSOR RESMI FOOTER
// =========================================================

import { store } from './state.js';
import { isSuperAdmin } from './auth.js';
import { saveState } from './backend.js';
import {
  compressImageToDataURL,
  escapeHtml,
  openModal,
  closeModal,
  openConfirmModal,
  showToast
} from './utils.js';

export function triggerClubLogoUpload() {
  if (!isSuperAdmin()) return;
  document.getElementById('club-logo-input').click();
}

export async function handleClubLogoUpload(event) {
  if (!isSuperAdmin()) return;
  const file = event.target.files[0];
  if (!file) return;
  try {
    const dataUrl = await compressImageToDataURL(file, 200, 0.85, true);
    store.appState.clubLogo = dataUrl;
    saveState();
    renderClubLogo();
    showToast('Logo resmi KUIN PARK RANGERS diperbarui!');
  } catch (e) {
    showToast('Gagal memproses logo klub.', 'error');
  }
  event.target.value = '';
}

export function renderClubLogo() {
  const img = document.getElementById('club-logo-img');
  const fallback = document.getElementById('club-logo-fallback');
  if (!img || !fallback) return;
  if (store.appState && store.appState.clubLogo) {
    img.src = store.appState.clubLogo;
    img.classList.remove('hidden');
    fallback.classList.add('hidden');
  } else {
    img.classList.add('hidden');
    fallback.classList.remove('hidden');
  }
}

export function renderSponsors() {
  const grid = document.getElementById('footer-sponsors-grid');
  if (!grid) return;

  const allowEdit = isSuperAdmin();
  const sponsors = (store.appState && store.appState.sponsors) || [];

  if (sponsors.length === 0) {
    grid.innerHTML = `<div class="col-span-full text-xs text-zinc-500 py-3">Belum ada sponsor terdaftar.</div>`;
    return;
  }

  grid.innerHTML = sponsors.map((sp) => `
    <div class="group relative rounded-2xl bg-kpr-elevated/70 border border-kpr-border hover:border-pink-500/40 p-4 flex flex-col items-center text-center justify-between gap-3 transition">
      ${allowEdit ? `
      <div class="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition z-10">
        <button onclick="openSponsorModal('${sp.id}')" class="p-1.5 rounded-lg bg-zinc-900/90 hover:bg-pink-600 text-zinc-300 hover:text-white text-[10px]" title="Edit Sponsor">
          <i class="fa-solid fa-pen"></i>
        </button>
        <button onclick="deleteSponsor('${sp.id}')" class="p-1.5 rounded-lg bg-zinc-900/90 hover:bg-rose-600 text-zinc-300 hover:text-white text-[10px]" title="Hapus Sponsor">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>` : ''}

      <div ${allowEdit ? `onclick="triggerQuickSponsorLogo('${sp.id}')" title="Klik untuk unggah/ganti foto logo sponsor"` : ''} class="w-24 h-24 sm:w-28 sm:h-28 aspect-square rounded-xl bg-zinc-950/90 border border-white/10 flex items-center justify-center p-2 ${allowEdit ? 'cursor-pointer hover:border-pink-500/40' : ''} overflow-hidden relative shrink-0 transition">
        ${sp.logo
          ? `<img src="${sp.logo}" alt="${escapeHtml(sp.name)}" class="w-full h-full object-contain rounded-lg" />`
          : `<div class="text-center px-1">
              <i class="fa-solid fa-building text-zinc-600 text-xl"></i>
              ${allowEdit ? '<div class="text-[10px] text-zinc-500 mt-1.5 leading-tight">Klik Upload</div>' : ''}
            </div>`
        }
      </div>

      <div class="w-full">
        <div class="text-[10px] font-bold uppercase tracking-wider text-pink-400">${escapeHtml(sp.category || 'Official Partner')}</div>
        <div class="text-xs font-extrabold text-white mt-0.5 leading-snug">${escapeHtml(sp.name)}</div>
      </div>
    </div>
  `).join('');
}

export function openSponsorModal(sponsorId = '') {
  if (!isSuperAdmin()) return;
  document.getElementById('edit-sponsor-id').value = sponsorId;
  if (sponsorId) {
    const sp = store.appState.sponsors.find((x) => x.id === sponsorId);
    document.getElementById('modal-sponsor-title').textContent = 'Edit Sponsor Resmi';
    document.getElementById('sponsor-name-input').value = sp ? sp.name : '';
    document.getElementById('sponsor-category-input').value = sp ? (sp.category || '') : '';
    if (sp && sp.logo) {
      store.tempSponsorLogo = sp.logo;
      const img = document.getElementById('sponsor-logo-preview-img');
      img.src = sp.logo;
      img.classList.remove('hidden');
      document.getElementById('sponsor-logo-preview-placeholder').classList.add('hidden');
      document.getElementById('remove-sponsor-logo-btn').classList.remove('hidden');
    } else {
      clearSponsorLogoPreview();
    }
  } else {
    document.getElementById('modal-sponsor-title').textContent = 'Tambah Sponsor Resmi';
    document.getElementById('sponsor-name-input').value = '';
    document.getElementById('sponsor-category-input').value = 'Official Partner';
    clearSponsorLogoPreview();
  }
  openModal('modal-sponsor');
}

export async function handleSponsorLogoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    store.tempSponsorLogo = await compressImageToDataURL(file, 320, 0.85, true);
    const img = document.getElementById('sponsor-logo-preview-img');
    img.src = store.tempSponsorLogo;
    img.classList.remove('hidden');
    document.getElementById('sponsor-logo-preview-placeholder').classList.add('hidden');
    document.getElementById('remove-sponsor-logo-btn').classList.remove('hidden');
  } catch (err) {
    showToast('Gagal memproses logo sponsor.', 'error');
  }
  event.target.value = '';
}

export function clearSponsorLogoPreview() {
  store.tempSponsorLogo = '';
  document.getElementById('sponsor-logo-preview-img').classList.add('hidden');
  document.getElementById('sponsor-logo-preview-placeholder').classList.remove('hidden');
  document.getElementById('remove-sponsor-logo-btn').classList.add('hidden');
}

export function handleSaveSponsor(e) {
  e.preventDefault();
  if (!isSuperAdmin()) return;
  const editId = document.getElementById('edit-sponsor-id').value;
  const name = document.getElementById('sponsor-name-input').value.trim();
  const category = document.getElementById('sponsor-category-input').value.trim();
  if (!name) return;

  if (editId) {
    const sp = store.appState.sponsors.find((x) => x.id === editId);
    if (sp) {
      sp.name = name;
      sp.category = category;
      sp.logo = store.tempSponsorLogo;
    }
    showToast('Sponsor diperbarui!');
  } else {
    store.appState.sponsors.push({
      id: 'sp_' + Date.now(),
      name,
      category,
      logo: store.tempSponsorLogo
    });
    showToast(`${name} ditambahkan ke daftar sponsor!`);
  }

  saveState();
  closeModal('modal-sponsor');
  renderSponsors();
}

export function triggerQuickSponsorLogo(sponsorId) {
  if (!isSuperAdmin()) return;
  store.quickReplaceSponsorId = sponsorId;
  document.getElementById('quick-sponsor-logo-input').click();
}

export async function handleQuickSponsorLogoChange(event) {
  if (!isSuperAdmin()) return;
  const file = event.target.files[0];
  if (!file || !store.quickReplaceSponsorId) return;
  try {
    const dataUrl = await compressImageToDataURL(file, 320, 0.85, true);
    const sp = store.appState.sponsors.find((x) => x.id === store.quickReplaceSponsorId);
    if (sp) {
      sp.logo = dataUrl;
      saveState();
      renderSponsors();
      showToast(`Logo ${sp.name} berhasil diunggah!`);
    }
  } catch (err) {
    showToast('Gagal mengunggah logo sponsor.', 'error');
  }
  store.quickReplaceSponsorId = '';
  event.target.value = '';
}

export function deleteSponsor(sponsorId) {
  if (!isSuperAdmin()) return;
  openConfirmModal('Hapus Sponsor?', 'Sponsor akan dihapus dari footer website.', () => {
    store.appState.sponsors = store.appState.sponsors.filter((x) => x.id !== sponsorId);
    saveState();
    renderSponsors();
    showToast('Sponsor dihapus.');
  });
}
