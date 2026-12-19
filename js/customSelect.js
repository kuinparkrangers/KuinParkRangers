// =========================================================
// MODERN CUSTOM DROPDOWN PICKER (MOBILE BOTTOM SHEET & DESKTOP POPOVER)
// Menggantikan popup native fullscreen <select> di Android/iOS
// tanpa merusak onchange, value, atau ID elemen <select> asli.
// =========================================================

import { escapeHtml } from './utils.js';

const SELECT_META_TITLES = {
  'week-selector': 'Pilih Liga Pekan',
  'match-tab-week-filter': 'Pilih Liga Pekan',
  'info-match-select': 'Pilih Pertandingan',
  'info-team-filter': 'Filter Tim',
  'info-ratio-select': 'Pilih Rasio Poster',
  'squad-png-ratio-select': 'Ukuran PNG / Post Instagram',
  'recap-week-filter': 'Cakupan Rekap',
  'recap-sort-by': 'Urutkan Pemain Berdasarkan',
  'player-pos-input': 'Pilih Posisi Utama',
  'club-tx-type': 'Jenis Transaksi Kas',
  'autobalance-pool-select': 'Sumber Pemain Auto-Balance',
  'match-home-team-select': 'Pilih Tim Home',
  'match-away-team-select': 'Pilih Tim Away',
  'batch-match-mode': 'Mode Pertandingan Tim',
  'batch-team-a-select': 'Pilih Tim A',
  'batch-team-b-select': 'Pilih Tim B'
};

let activeSelect = null;
let activeTrigger = null;
let overlayEl = null;
let panelEl = null;
let titleEl = null;
let searchWrapEl = null;
let searchInputEl = null;
let listEl = null;
let observerStarted = false;
let syncRafId = null;

function isMobileViewport() {
  return window.innerWidth < 640;
}

function getSelectLabelText(select) {
  if (!select) return 'Pilih Opsi';
  if (select.id && SELECT_META_TITLES[select.id]) {
    return SELECT_META_TITLES[select.id];
  }
  if (select.getAttribute('aria-label')) {
    return select.getAttribute('aria-label');
  }
  if (select.title) {
    return select.title;
  }
  if (select.id) {
    const lbl = document.querySelector(`label[for="${select.id}"]`);
    if (lbl && lbl.textContent.trim()) {
      return lbl.textContent.trim().replace(/[:*]+$/, '').trim();
    }
  }
  const firstOpt = select.options && select.options[0];
  if (firstOpt && firstOpt.value === '' && firstOpt.textContent.trim()) {
    return firstOpt.textContent.trim().replace(/^[+•-]\s*/, '');
  }
  return 'Pilih Opsi';
}

function ensureOverlayElements() {
  if (overlayEl) return;

  overlayEl = document.createElement('div');
  overlayEl.id = 'kpr-custom-select-overlay';
  overlayEl.className = 'kpr-select-overlay hidden';
  overlayEl.innerHTML = `
    <div id="kpr-select-backdrop" class="kpr-select-backdrop"></div>
    <div id="kpr-select-panel" class="kpr-select-panel" role="listbox">
      <div class="kpr-select-sheet-handle sm:hidden">
        <span></span>
      </div>
      <div class="kpr-select-panel-header">
        <span id="kpr-select-panel-title" class="text-xs font-extrabold text-zinc-200 tracking-wide truncate">Pilih Opsi</span>
        <button type="button" id="kpr-select-close-btn" class="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center text-xs transition" aria-label="Tutup pilihan">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div id="kpr-select-search-wrap" class="hidden px-3 pb-2">
        <div class="relative">
          <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500"></i>
          <input type="text" id="kpr-select-search-input" placeholder="Cari pilihan..." class="w-full bg-zinc-900/90 border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500" />
        </div>
      </div>
      <div id="kpr-select-options-list" class="kpr-select-options-list"></div>
    </div>
  `;

  document.body.appendChild(overlayEl);
  panelEl = document.getElementById('kpr-select-panel');
  titleEl = document.getElementById('kpr-select-panel-title');
  searchWrapEl = document.getElementById('kpr-select-search-wrap');
  searchInputEl = document.getElementById('kpr-select-search-input');
  listEl = document.getElementById('kpr-select-options-list');

  document.getElementById('kpr-select-backdrop').addEventListener('click', closeCustomSelectMenu);
  document.getElementById('kpr-select-close-btn').addEventListener('click', closeCustomSelectMenu);

  searchInputEl.addEventListener('input', () => {
    if (activeSelect) renderOptionsList(activeSelect, searchInputEl.value);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeSelect) {
      closeCustomSelectMenu();
    }
  });

  window.addEventListener('resize', () => {
    if (activeSelect && activeTrigger) {
      positionPanel(activeTrigger);
    }
  });
}

function getSelectedOptionText(select) {
  if (!select || !select.options || select.options.length === 0) return '-';
  const idx = select.selectedIndex >= 0 ? select.selectedIndex : 0;
  const opt = select.options[idx];
  return opt ? opt.textContent.trim() : '-';
}

function mirrorSelectClassesToTrigger(select, trigger) {
  const skip = new Set(['kpr-native-select-hidden', 'cursor-pointer']);
  const tokens = Array.from(select.classList).filter((c) => !skip.has(c));
  const isCompact =
    tokens.some((c) => c.includes('text-[10px]') || c.includes('text-[11px]')) ||
    tokens.includes('py-0.5') ||
    tokens.includes('py-1');
  trigger.className = `kpr-select-trigger ${isCompact ? 'kpr-select-trigger-compact' : ''} ${tokens.join(' ')}`.trim();
  trigger.disabled = Boolean(select.disabled);
}

export function syncCustomSelect(select) {
  if (!select || !select._kprTrigger) return;
  const trigger = select._kprTrigger;
  mirrorSelectClassesToTrigger(select, trigger);
  const labelSpan = trigger.querySelector('.kpr-select-trigger-label');
  if (labelSpan) {
    labelSpan.textContent = getSelectedOptionText(select);
  }
  trigger.setAttribute('aria-expanded', activeSelect === select ? 'true' : 'false');
}

export function upgradeSelectElement(select) {
  if (!select || select.tagName !== 'SELECT' || select.hasAttribute('data-native-select')) return;
  if (select._kprTrigger && select._kprTrigger.isConnected) {
    syncCustomSelect(select);
    return;
  }

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.innerHTML = `
    <span class="kpr-select-trigger-label truncate"></span>
    <i class="fa-solid fa-chevron-down kpr-select-trigger-chevron"></i>
  `;

  select.classList.add('kpr-native-select-hidden');
  select.setAttribute('tabindex', '-1');
  select.setAttribute('aria-hidden', 'true');
  select._kprTrigger = trigger;

  if (select.parentNode) {
    select.parentNode.insertBefore(trigger, select.nextSibling);
  }

  syncCustomSelect(select);

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (select.disabled) return;
    if (activeSelect === select) {
      closeCustomSelectMenu();
    } else {
      openCustomSelectMenu(select, trigger);
    }
  });

  // Watch option/class/disabled changes on this specific <select>
  const localObs = new MutationObserver(() => {
    syncCustomSelect(select);
    if (activeSelect === select) {
      renderOptionsList(select, searchInputEl ? searchInputEl.value : '');
    }
  });
  localObs.observe(select, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'disabled', 'selected']
  });
}

function renderOptionsList(select, filterQuery = '') {
  if (!listEl) return;
  const q = String(filterQuery || '').trim().toLowerCase();
  const options = Array.from(select.options || []);
  const currentVal = select.value;

  const filtered = options.filter((opt) => {
    if (!q) return true;
    return opt.textContent.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="py-6 text-center text-xs text-zinc-500">Pilihan tidak ditemukan.</div>`;
    return;
  }

  let lastGroupLabel = null;
  listEl.innerHTML = filtered
    .map((opt) => {
      const isSelected = opt.value === currentVal;
      const isDisabled = opt.disabled;
      const origIdx = options.indexOf(opt);
      const grpLabel = opt.parentElement && opt.parentElement.tagName === 'OPTGROUP'
        ? (opt.parentElement.getAttribute('label') || '')
        : '';
      let grpHeader = '';
      if (grpLabel && grpLabel !== lastGroupLabel) {
        lastGroupLabel = grpLabel;
        grpHeader = `<div class="px-2.5 pt-2.5 pb-1 text-[10px] font-black uppercase tracking-wider text-pink-400/90">${escapeHtml(grpLabel)}</div>`;
      } else if (!grpLabel) {
        lastGroupLabel = null;
      }
      return `${grpHeader}
        <button
          type="button"
          data-opt-idx="${origIdx}"
          ${isDisabled ? 'disabled' : ''}
          class="kpr-select-option ${isSelected ? 'is-selected' : ''} ${isDisabled ? 'opacity-45 cursor-not-allowed' : ''}"
          role="option"
          aria-selected="${isSelected ? 'true' : 'false'}"
        >
          <span class="truncate text-left">${escapeHtml(opt.textContent.trim())}</span>
          ${isSelected ? '<i class="fa-solid fa-circle-check text-pink-400 text-sm shrink-0"></i>' : '<span class="w-4 shrink-0"></span>'}
        </button>
      `;
    })
    .join('');

  listEl.querySelectorAll('.kpr-select-option').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-opt-idx'), 10);
      const chosen = select.options[idx];
      if (!chosen || chosen.disabled) return;
      const changed = select.value !== chosen.value;
      select.value = chosen.value;
      syncCustomSelect(select);
      closeCustomSelectMenu();
      if (changed) {
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  });

  // Scroll opsi terpilih agar langsung terlihat
  requestAnimationFrame(() => {
    const selBtn = listEl.querySelector('.kpr-select-option.is-selected');
    if (selBtn) selBtn.scrollIntoView({ block: 'nearest' });
  });
}

function positionPanel(trigger) {
  if (!panelEl || !trigger) return;
  if (isMobileViewport()) {
    panelEl.classList.add('is-mobile-sheet');
    panelEl.classList.remove('is-desktop-popover');
    panelEl.style.top = '';
    panelEl.style.left = '';
    panelEl.style.width = '';
    panelEl.style.bottom = '';
    return;
  }

  panelEl.classList.remove('is-mobile-sheet');
  panelEl.classList.add('is-desktop-popover');

  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const desiredW = Math.min(vw - 24, Math.max(rect.width, 230), 340);

  let left = rect.left;
  if (left + desiredW > vw - 12) {
    left = Math.max(12, vw - desiredW - 12);
  }

  const spaceBelow = vh - rect.bottom - 14;
  const spaceAbove = rect.top - 14;
  const estHeight = Math.min(340, Math.max(150, (activeSelect ? activeSelect.options.length : 4) * 42 + 64));

  panelEl.style.width = `${Math.round(desiredW)}px`;
  panelEl.style.left = `${Math.round(left)}px`;

  if (spaceBelow >= estHeight || spaceBelow >= spaceAbove) {
    panelEl.style.top = `${Math.round(rect.bottom + 6)}px`;
    panelEl.style.bottom = '';
  } else {
    panelEl.style.top = '';
    panelEl.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
  }
}

export function openCustomSelectMenu(select, trigger) {
  ensureOverlayElements();
  if (activeTrigger && activeTrigger !== trigger) {
    activeTrigger.classList.remove('is-open');
    activeTrigger.setAttribute('aria-expanded', 'false');
  }

  activeSelect = select;
  activeTrigger = trigger;
  trigger.classList.add('is-open');
  trigger.setAttribute('aria-expanded', 'true');

  if (titleEl) titleEl.textContent = getSelectLabelText(select);

  const showSearch = select.options && select.options.length >= 8;
  if (searchWrapEl && searchInputEl) {
    searchInputEl.value = '';
    if (showSearch) searchWrapEl.classList.remove('hidden');
    else searchWrapEl.classList.add('hidden');
  }

  renderOptionsList(select, '');
  overlayEl.classList.remove('hidden');
  positionPanel(trigger);

  requestAnimationFrame(() => {
    overlayEl.classList.add('is-visible');
    if (showSearch && !isMobileViewport()) {
      searchInputEl.focus();
    }
  });
}

export function closeCustomSelectMenu() {
  if (!overlayEl) return;
  overlayEl.classList.remove('is-visible');
  if (activeTrigger) {
    activeTrigger.classList.remove('is-open');
    activeTrigger.setAttribute('aria-expanded', 'false');
  }
  activeSelect = null;
  activeTrigger = null;
  setTimeout(() => {
    if (!activeSelect && overlayEl) {
      overlayEl.classList.add('hidden');
    }
  }, 180);
}

export function syncAllCustomSelects() {
  document.querySelectorAll('select:not([data-native-select])').forEach((sel) => {
    upgradeSelectElement(sel);
  });
}

function scheduleSyncAll() {
  if (syncRafId) return;
  syncRafId = requestAnimationFrame(() => {
    syncRafId = null;
    syncAllCustomSelects();
  });
}

export function initCustomSelects() {
  ensureOverlayElements();
  syncAllCustomSelects();

  if (observerStarted) return;
  observerStarted = true;

  document.addEventListener('change', (e) => {
    if (e.target && e.target.tagName === 'SELECT') {
      syncCustomSelect(e.target);
    }
  });

  document.addEventListener('kpr:sync-selects', scheduleSyncAll);

  const bodyObs = new MutationObserver((mutations) => {
    let needsScan = false;
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.addedNodes && m.addedNodes.length > 0) {
        for (let j = 0; j < m.addedNodes.length; j++) {
          const node = m.addedNodes[j];
          if (node.nodeType !== 1) continue;
          if (node.id === 'kpr-custom-select-overlay' || (node.classList && node.classList.contains('kpr-select-trigger'))) {
            continue;
          }
          if (node.tagName === 'SELECT' || (node.querySelector && node.querySelector('select'))) {
            needsScan = true;
            break;
          }
        }
      }
      if (needsScan) break;
    }
    if (needsScan) scheduleSyncAll();
  });

  bodyObs.observe(document.body, { childList: true, subtree: true });
}
