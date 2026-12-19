// =========================================================
// UTILITAS, SVG IKON, FORMATTER, MODAL & TOAST
// =========================================================

export function getSoccerBallSVG(size = 14) {
  return `<img src="./assets/icon-ball.png?v=2.71" alt="Goal" width="${size}" height="${size}" style="width:${size}px;height:${size}px;" class="inline-block object-contain align-middle shrink-0" />`;
}

export function getOwnGoalBallSVG(size = 14) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" class="shrink-0">
    <circle cx="12" cy="12" r="10.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.6"/>
    <polygon points="12,7.2 16.4,10.4 14.7,15.5 9.3,15.5 7.6,10.4" fill="#ffffff"/>
  </svg>`;
}

export function getAdidasBootSVG(size = 15) {
  return `<img src="./assets/icon-boot.png?v=2.71" alt="Assist" width="${size}" height="${size}" style="width:${size}px;height:${size}px;" class="inline-block object-contain align-middle shrink-0" />`;
}

export function getKeeperGloveSVG(size = 14) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" class="shrink-0">
    <path d="M7.5 11V5.2C7.5 4.4 8.1 3.8 8.9 3.8C9.7 3.8 10.3 4.4 10.3 5.2V9.8H11V3.8C11 3 11.6 2.4 12.4 2.4C13.2 2.4 13.8 3 13.8 3.8V9.8H14.5V4.6C14.5 3.8 15.1 3.2 15.9 3.2C16.7 3.2 17.3 3.8 17.3 4.6V10.5H17.9V6.5C17.9 5.8 18.5 5.2 19.2 5.2C19.9 5.2 20.5 5.8 20.5 6.5V14.2C20.5 17.4 18.1 19.8 14.8 19.8H10.2C7.8 19.8 6.1 18.3 5.4 16.1L3.7 12.3C3.3 11.5 3.7 10.6 4.5 10.3C5.3 10 6.2 10.4 6.6 11.2L7.5 13V11Z" fill="#10b981" stroke="#064e3b" stroke-width="1.4" stroke-linejoin="round"/>
    <rect x="8.2" y="19.4" width="9.2" height="2.6" rx="1.2" fill="#065f46"/>
  </svg>`;
}

export function getCardSVG(type = 'yellow', size = 13) {
  const fill = type === 'red' ? '#ef4444' : '#facc15';
  const stroke = type === 'red' ? '#991b1b' : '#854d0e';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" class="shrink-0">
    <rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
  </svg>`;
}

export function buildAvatarDataUri(name, bgHex = '#ec4899') {
  const parts = (name || 'KP').trim().split(/\s+/);
  const initials = parts.length >= 2
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : (name || 'KP').slice(0, 2).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgHex}"/><stop offset="100%" stop-color="#18181b"/></linearGradient></defs>
    <rect width="160" height="160" rx="80" fill="url(#g)"/>
    <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="56">${initials}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

export function compressImageToDataURL(file, maxSize = 180, quality = 0.82, keepTransparency = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > h) {
          if (w > maxSize) { h = Math.round((h * maxSize) / w); w = maxSize; }
        } else {
          if (h > maxSize) { w = Math.round((w * maxSize) / h); h = maxSize; }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(keepTransparency ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function getTeamInitials(name) {
  const clean = (name || 'KPR').replace(/^KPR\s+/i, '').trim();
  return (clean || name || 'KPR').slice(0, 2).toUpperCase();
}

export function renderTeamCrestHTML(team, sizeClasses = 'w-10 h-10', textClass = 'text-xs') {
  const color = (team && team.color) || '#ec4899';
  if (team && team.logo) {
    return `<img src="${team.logo}" alt="${escapeHtml(team.name)}" class="${sizeClasses} rounded-xl object-cover border border-white/20 shrink-0 bg-zinc-900" />`;
  }
  return `<div class="${sizeClasses} rounded-xl flex items-center justify-center font-black ${textClass} text-white border border-white/20 shrink-0" style="background-color: ${color};">
    ${escapeHtml(getTeamInitials(team ? team.name : 'KPR'))}
  </div>`;
}

export function getPlayerInitials(name) {
  const parts = (name || 'KP').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name || 'KP').slice(0, 2).toUpperCase();
}

export function formatRatingComma(num) {
  return Number(num || 0).toFixed(1).replace('.', ',');
}

export function formatRupiah(amount) {
  const n = Number(amount) || 0;
  const sign = n < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(n).toLocaleString('id-ID')}`;
}

export function getRatingBadgeHex(rating) {
  const val = Math.round(Number(rating || 0) * 10) / 10;
  if (val >= 8.0) return '#3b82f6';
  if (val >= 7.0) return '#22c55e';
  if (val >= 6.0) return '#f97316';
  return '#ef4444';
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeFormationString(playersList) {
  const def = playersList.filter((p) => p.pos === 'DEF').length;
  const mid = playersList.filter((p) => p.pos === 'MID').length;
  const fwd = playersList.filter((p) => p.pos === 'FWD').length;
  return `${def}-${mid}-${fwd}`;
}

export async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {}

  const tempInput = document.createElement('textarea');
  tempInput.value = text;
  tempInput.style.position = 'fixed';
  tempInput.style.opacity = '0';
  document.body.appendChild(tempInput);
  tempInput.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (err) {
    ok = false;
  }
  document.body.removeChild(tempInput);
  return ok;
}

export function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.classList.add('flex');
  document.dispatchEvent(new CustomEvent('kpr:sync-selects'));
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  el.classList.remove('flex');
}

export function openConfirmModal(title, desc, onConfirm) {
  document.getElementById('confirm-modal-title').textContent = title;
  document.getElementById('confirm-modal-desc').textContent = desc;
  const btn = document.getElementById('confirm-modal-action-btn');
  btn.onclick = () => {
    closeModal('modal-confirm');
    if (typeof onConfirm === 'function') onConfirm();
  };
  openModal('modal-confirm');
}

let toastTimer = null;
export function showToast(msg, type = 'success') {
  const toast = document.getElementById('toast-notification');
  const icon = document.getElementById('toast-icon');
  const text = document.getElementById('toast-message');
  if (!toast || !icon || !text) return;

  text.textContent = msg;
  if (type === 'error') {
    icon.className = 'fa-solid fa-circle-exclamation text-rose-400 text-sm';
  } else if (type === 'info') {
    icon.className = 'fa-solid fa-circle-info text-sky-400 text-sm';
  } else {
    icon.className = 'fa-solid fa-circle-check text-emerald-400 text-sm';
  }

  toast.classList.remove('opacity-0', 'translate-y-3');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-3');
  }, 3200);
}

export function bindTableScrollEndHints(rootEl = document) {
  const wraps = (rootEl || document).querySelectorAll('[data-scroll-hint-wrap]');
  wraps.forEach((wrap) => {
    const scroller = wrap.querySelector('[data-scroll-hint-scroller]');
    const btn = wrap.querySelector('[data-scroll-back-btn]');
    if (!scroller || !btn) return;

    const updateHint = () => {
      const hasOverflow = scroller.scrollWidth > scroller.clientWidth + 14;
      const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 8;
      if (hasOverflow && atEnd) {
        btn.classList.remove('hidden');
      } else {
        btn.classList.add('hidden');
      }
    };

    if (!scroller.dataset.scrollHintBound) {
      scroller.dataset.scrollHintBound = '1';
      scroller.addEventListener('scroll', updateHint, { passive: true });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        scroller.scrollTo({ left: 0, behavior: 'smooth' });
      });
    }
    updateHint();
  });
}

const ID_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

export function getWeekLeagueGroup(week) {
  const name = String((week && week.name) || '').trim();
  const dateStr = String((week && week.date) || '').trim();
  const lower = name.toLowerCase();

  const yearMatch = name.match(/\b(20\d{2})\b/) || dateStr.match(/^(20\d{2})-/);
  const year = yearMatch ? yearMatch[1] : '2026';

  if (lower.includes('world cup')) {
    return `World Cup KPR (${year})`;
  }

  for (const m of ID_MONTHS) {
    if (lower.includes(m.toLowerCase())) {
      return `${m} ${year}`;
    }
  }

  const dm = dateStr.match(/^(\d{4})-(\d{2})/);
  if (dm) {
    const mIdx = parseInt(dm[2], 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${ID_MONTHS[mIdx]} ${dm[1]}`;
    }
  }

  return 'Liga Lainnya';
}

export function resolveRecapScopeWeeks(weeks, scope = 'ALL') {
  const list = Array.isArray(weeks) ? weeks : [];
  if (!scope || scope === 'ALL') {
    return { targetWeeks: list, scopeLabel: 'Semua Pekan', isMultiWeek: true };
  }
  if (scope.startsWith('GROUP:')) {
    const groupName = scope.slice(6);
    const targetWeeks = list.filter((w) => getWeekLeagueGroup(w) === groupName);
    return { targetWeeks, scopeLabel: groupName, isMultiWeek: true };
  }
  const targetWeeks = list.filter((w) => w.id === scope);
  return {
    targetWeeks,
    scopeLabel: targetWeeks[0] ? targetWeeks[0].name : 'Liga Pekanan',
    isMultiWeek: false
  };
}
