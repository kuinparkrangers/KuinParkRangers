// =========================================================
// KONFIGURASI GLOBAL KUIN PARK RANGERS MATCH HUB
// =========================================================

// URL Web App Google Apps Script Production (.../exec)
export const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbylh1PCrefiafths1bsMBzLLC29AqzJeWAgYtr9pw18Mf9TKWXImYdyrbwfl7eopf13/exec';

// PIN fallback (hanya digunakan pada mode Staging lokal atau backend Kode.gs versi lama)
export const DEFAULT_ROLE_PINS = {
  super_admin: '9999',
  admin: '1234'
};

export const DEFAULT_RATING_WEIGHTS = {
  baseGK: 6.0,
  baseDEF: 6.0,
  baseMID: 6.0,
  baseFWD: 6.0,
  winBonus: 0.5,
  goal: 1.0,
  assist: 0.7,
  csGK: 1.5,
  csDEF: 1.2,
  csMID: 0.6,
  saveGK: 0,
  ownGoal: -0.8,
  yellowCard: -0.3,
  redCard: -1.5
};

export const DEFAULT_WEEKLY_FEE = 35000;

export const POS_ORDER = { GK: 1, DEF: 2, MID: 3, FWD: 4 };

export const POS_LABELS = {
  GK: 'Keeper (GK)',
  DEF: 'Defender (DEF)',
  MID: 'Tengah (MID)',
  FWD: 'Penyerang (FWD)'
};

export const STAGING_STORAGE_KEY = 'kpr_staging_state_v2';
export const PROD_CACHE_STORAGE_KEY = 'kpr_prod_cache_v2';
export const ENV_SESSION_KEY = 'kpr_env_mode_session';

export function isLocalhostEnv() {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = window.location.hostname || '';
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    window.location.protocol === 'file:'
  );
}
