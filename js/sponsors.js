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
    grid.innerHTML = `<div class="w-full text-center text-xs text-zinc-500 py-3">Belum ada sponsor terdaftar.</div>`;
    renderPartners();
    return;
  }

  grid.innerHTML = sponsors.map((sp) => `
    <div class="group relative w-full sm:w-[240px] rounded-2xl bg-kpr-elevated/70 border border-kpr-border hover:border-pink-500/40 p-4 flex flex-col items-center text-center justify-between gap-3 transition">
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

  renderPartners();
}

export function renderPartners() {
  const section = document.getElementById('footer-partners-section');
  const grid = document.getElementById('footer-partners-grid');
  if (!grid) return;

  const allowEdit = isSuperAdmin();
  const partners = (store.appState && Array.isArray(store.appState.partners)) ? store.appState.partners : [];

  if (section) {
    if (partners.length === 0 && !allowEdit) {
      section.classList.add('hidden');
      return;
    }
    section.classList.remove('hidden');
  }

  const cardsHtml = partners.map((pt) => `
    <div class="group relative rounded-xl bg-kpr-elevated/70 border border-kpr-border hover:border-pink-500/40 p-2.5 flex flex-col items-center text-center justify-center gap-1.5 w-[92px] sm:w-[104px] transition">
      ${allowEdit ? `
      <div class="absolute -top-2 -right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition z-10">
        <button type="button" onclick="openPartnerModal('${pt.id}')" class="w-5 h-5 rounded-md bg-zinc-900 border border-white/15 hover:bg-pink-600 text-zinc-300 hover:text-white text-[9px] flex items-center justify-center shadow" title="Edit Official Partner">
          <i class="fa-solid fa-pen"></i>
        </button>
        <button type="button" onclick="deletePartner('${pt.id}')" class="w-5 h-5 rounded-md bg-zinc-900 border border-white/15 hover:bg-rose-600 text-zinc-300 hover:text-white text-[9px] flex items-center justify-center shadow" title="Hapus Official Partner">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>` : ''}

      <div ${allowEdit ? `onclick="triggerQuickPartnerLogo('${pt.id}')" title="Klik untuk ganti logo Official Partner"` : ''} class="w-14 h-14 sm:w-16 sm:h-16 aspect-square rounded-lg bg-zinc-950/90 border border-white/10 flex items-center justify-center p-1.5 ${allowEdit ? 'cursor-pointer hover:border-pink-500/40' : ''} overflow-hidden shrink-0 transition">
        ${pt.logo
          ? `<img src="${pt.logo}" alt="${escapeHtml(pt.name || 'Official Partner')}" class="w-full h-full object-contain rounded" />`
          : `<div class="text-center">
              <i class="fa-solid fa-handshake text-zinc-600 text-base"></i>
            </div>`
        }
      </div>

      ${pt.name ? `<div class="w-full text-[10px] font-bold text-zinc-200 leading-tight line-clamp-2">${escapeHtml(pt.name)}</div>` : ''}
    </div>
  `).join('');

  const quickUploadTile = allowEdit ? `
    <button type="button" onclick="triggerQuickPartnerLogo('NEW')" class="rounded-xl bg-kpr-elevated/40 hover:bg-pink-600/10 border border-dashed border-zinc-700 hover:border-pink-500/50 p-2.5 flex flex-col items-center justify-center gap-1.5 w-[92px] sm:w-[104px] min-h-[90px] text-zinc-400 hover:text-pink-300 transition" title="Upload foto logo Official Partner (bisa pilih beberapa foto sekaligus)">
      <div class="w-9 h-9 rounded-lg bg-zinc-900/90 border border-white/10 flex items-center justify-center">
        <i class="fa-solid fa-cloud-arrow-up text-sm"></i>
      </div>
      <span class="text-[10px] font-bold leading-tight text-center">Upload Foto</span>
    </button>
  ` : '';

  if (partners.length === 0 && allowEdit) {
    grid.innerHTML = `${quickUploadTile}<div class="text-xs text-zinc-500 self-center">Belum ada Official Partner. Klik <strong>Upload Foto</strong> atau <strong>Tambah Partner</strong> untuk menambahkan logo berukuran lebih kecil di bawah sponsor utama.</div>`;
  } else {
    grid.innerHTML = `${cardsHtml}${quickUploadTile}`;
  }
}

export function openPartnerModal(partnerId = '') {
  if (!isSuperAdmin()) return;
  document.getElementById('edit-partner-id').value = partnerId;
  const partners = (store.appState && Array.isArray(store.appState.partners)) ? store.appState.partners : [];
  if (partnerId) {
    const pt = partners.find((x) => x.id === partnerId);
    document.getElementById('modal-partner-title').textContent = 'Edit Official Partner';
    document.getElementById('partner-name-input').value = pt ? (pt.name || '') : '';
    if (pt && pt.logo) {
      store.tempPartnerLogo = pt.logo;
      const img = document.getElementById('partner-logo-preview-img');
      img.src = pt.logo;
      img.classList.remove('hidden');
      document.getElementById('partner-logo-preview-placeholder').classList.add('hidden');
      document.getElementById('remove-partner-logo-btn').classList.remove('hidden');
    } else {
      clearPartnerLogoPreview();
    }
  } else {
    document.getElementById('modal-partner-title').textContent = 'Tambah Official Partner';
    document.getElementById('partner-name-input').value = '';
    clearPartnerLogoPreview();
  }
  openModal('modal-partner');
}

export async function handlePartnerLogoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    store.tempPartnerLogo = await compressImageToDataURL(file, 240, 0.85, true);
    const img = document.getElementById('partner-logo-preview-img');
    img.src = store.tempPartnerLogo;
    img.classList.remove('hidden');
    document.getElementById('partner-logo-preview-placeholder').classList.add('hidden');
    document.getElementById('remove-partner-logo-btn').classList.remove('hidden');
  } catch (err) {
    showToast('Gagal memproses logo Official Partner.', 'error');
  }
  event.target.value = '';
}

export function clearPartnerLogoPreview() {
  store.tempPartnerLogo = '';
  const img = document.getElementById('partner-logo-preview-img');
  if (img) img.classList.add('hidden');
  const ph = document.getElementById('partner-logo-preview-placeholder');
  if (ph) ph.classList.remove('hidden');
  const btn = document.getElementById('remove-partner-logo-btn');
  if (btn) btn.classList.add('hidden');
}

export function handleSavePartner(e) {
  e.preventDefault();
  if (!isSuperAdmin()) return;
  if (!Array.isArray(store.appState.partners)) store.appState.partners = [];
  const editId = document.getElementById('edit-partner-id').value;
  const name = document.getElementById('partner-name-input').value.trim();
  const logo = store.tempPartnerLogo || '';
  if (!logo && !name) {
    showToast('Unggah foto logo atau isi nama Official Partner terlebih dahulu.', 'error');
    return;
  }

  if (editId) {
    const pt = store.appState.partners.find((x) => x.id === editId);
    if (pt) {
      pt.name = name;
      pt.logo = logo;
    }
    showToast('Official Partner diperbarui!');
  } else {
    store.appState.partners.push({
      id: 'pt_' + Date.now(),
      name,
      logo
    });
    showToast(`${name || 'Official Partner'} berhasil ditambahkan!`);
  }

  saveState();
  closeModal('modal-partner');
  renderPartners();
}

export function triggerQuickPartnerLogo(partnerId = 'NEW') {
  if (!isSuperAdmin()) return;
  store.quickReplacePartnerId = partnerId;
  const inp = document.getElementById('quick-partner-logo-input');
  if (!inp) return;
  inp.multiple = partnerId === 'NEW';
  inp.click();
}

export async function handleQuickPartnerLogoChange(event) {
  if (!isSuperAdmin()) return;
  const files = Array.from(event.target.files || []);
  if (files.length === 0) return;
  if (!Array.isArray(store.appState.partners)) store.appState.partners = [];

  try {
    if (store.quickReplacePartnerId && store.quickReplacePartnerId !== 'NEW') {
      const dataUrl = await compressImageToDataURL(files[0], 240, 0.85, true);
      const pt = store.appState.partners.find((x) => x.id === store.quickReplacePartnerId);
      if (pt) {
        pt.logo = dataUrl;
        saveState();
        renderPartners();
        showToast(`Logo ${pt.name || 'Official Partner'} berhasil diperbarui!`);
      }
    } else {
      let added = 0;
      for (let i = 0; i < files.length; i++) {
        const dataUrl = await compressImageToDataURL(files[i], 240, 0.85, true);
        store.appState.partners.push({
          id: `pt_${Date.now()}_${i}`,
          name: '',
          logo: dataUrl
        });
        added++;
      }
      if (added > 0) {
        saveState();
        renderPartners();
        showToast(added === 1 ? 'Foto Official Partner berhasil diunggah!' : `${added} foto Official Partner berhasil diunggah!`);
      }
    }
  } catch (err) {
    showToast('Gagal mengunggah foto Official Partner.', 'error');
  }
  store.quickReplacePartnerId = '';
  event.target.value = '';
}

export function deletePartner(partnerId) {
  if (!isSuperAdmin()) return;
  openConfirmModal('Hapus Official Partner?', 'Logo partner ini akan dihapus dari footer dan unduhan PNG.', () => {
    store.appState.partners = (store.appState.partners || []).filter((x) => x.id !== partnerId);
    saveState();
    renderPartners();
    showToast('Official Partner dihapus.');
  });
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
