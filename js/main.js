// =========================================================
// ENTRY POINT UTAMA KUIN PARK RANGERS MATCH HUB (MODULAR + PWA)
// =========================================================

import {
  store,
  createSeedData,
  normalizeState,
  getActiveWeek,
  registerRenderAll
} from './state.js';
import {
  initEnvironmentAndBackendUrl,
  loadInitialState,
  initBackendSync,
  saveState,
  pushToBackendServer,
  pullFromBackendServer,
  openBackendConfigModal,
  handleSaveBackendUrl,
  copyShareableCloudUrl,
  switchEnvironmentMode,
  pullProductionSnapshotToStaging,
  clearStagingLocalCache
} from './backend.js';
import {
  initCurrentRole,
  isSuperAdmin,
  canAccessFinance,
  togglePasswordVisibility,
  applyRolePermissionsUI,
  openRoleModal,
  selectRoleOption,
  handleConfirmRoleSwitch,
  saveCustomRolePins
} from './auth.js';
import {
  renderClubLogo,
  triggerClubLogoUpload,
  handleClubLogoUpload,
  renderSponsors,
  openSponsorModal,
  handleSponsorLogoSelect,
  clearSponsorLogoPreview,
  handleSaveSponsor,
  triggerQuickSponsorLogo,
  handleQuickSponsorLogoChange,
  deleteSponsor
} from './sponsors.js';
import {
  renderMatchTab,
  handleUpdateCurrentWeekMeta,
  setMatchStatusFilter,
  stepActiveMatch,
  selectMatch,
  viewMatchInfografis,
  updatePlayerMatchStat,
  updatePlayerMatchPos,
  removePlayerFromMatchLineup,
  addPlayerToMatchLineup,
  toggleCleanSheetOverride,
  toggleMatchPlayed,
  openAddMatchModal,
  handleCreateMatch,
  openBatchMatchModal,
  switchBatchSetupMode,
  resetManual12Rows,
  appendManualMatchRow,
  setBatchCountPreset,
  toggleBatchPairBox,
  handleCreateBatchMatches,
  deleteMatch,
  openRatingWeightsModal,
  handleSaveRatingWeights,
  resetDefaultRatingWeights
} from './tabs/match.js';
import {
  renderInfografisTab,
  setInfografisMode,
  setInfografisTemplate,
  setInfografisRatio,
  handleInfografisMatchChange,
  openWeekMatchStatistic
} from './tabs/infografis.js';
import {
  previewStatisticPNG,
  downloadInfografisPNG,
  shareStatisticToWhatsAppGroup,
  openWaGroupConfigModal,
  handleSaveWaGroupUrl,
  downloadPlayerCardPNG,
  downloadRecapPNG,
  shareRecapImageToWA,
  downloadFinancePNG,
  shareFinanceImageToWA
} from './canvasExport.js?v=2.14';
import {
  renderTransferTab,
  setPlayerAttendance,
  markAllPlayersAttendance,
  openAutoBalanceModal,
  generateAutoBalancePreview,
  applyAutoBalanceTeams,
  handleTeamLogoSelect,
  clearTeamLogoPreview,
  openTeamModal,
  handleSaveTeam,
  triggerQuickTeamLogo,
  handleQuickTeamLogoChange,
  syncAllTeamsToWeekMatches,
  updatePlayerTeamPos,
  assignPlayerToTeam,
  transferPlayerInWeek,
  removePlayerFromTeam,
  deleteTeam
} from './tabs/transfer.js';
import {
  renderMasterPlayers,
  handlePlayerPhotoSelect,
  clearPlayerPhotoPreview,
  updateInitialPreview,
  handleSavePlayer,
  editMasterPlayer,
  resetPlayerForm,
  deleteMasterPlayer
} from './tabs/players.js';
import { renderRecapTab } from './tabs/recap.js';
import {
  renderFinanceTab,
  handleQuickUpdateFee,
  handleSaveWeekFinanceSettings,
  handleAddOtherIncome,
  deleteOtherIncome,
  handleAddOtherExpense,
  deleteOtherExpense,
  setPlayerPaymentStatus,
  markAllPaymentsLunas,
  handleAddClubTransaction,
  deleteClubTransaction
} from './tabs/finance.js';
import { openPlayerProfileModal } from './playerProfile.js';
import {
  shareMatchWhatsApp,
  shareRecapWhatsApp,
  shareRsvpWhatsApp,
  shareFinanceWhatsApp
} from './whatsappShare.js';
import {
  escapeHtml,
  openModal,
  closeModal,
  openConfirmModal,
  showToast
} from './utils.js';

// =========================================================
// WEEK SELECTOR & TAB NAVIGATION
// =========================================================
function renderWeekSelector() {
  const sel = document.getElementById('week-selector');
  if (sel) {
    sel.innerHTML = store.appState.weeks
      .map(
        (w) =>
          `<option value="${w.id}" ${w.id === store.appState.activeWeekId ? 'selected' : ''}>${escapeHtml(w.name)} (${(w.matches || []).length} Match)</option>`
      )
      .join('');
  }

  const matchFilterSel = document.getElementById('match-tab-week-filter');
  if (matchFilterSel) {
    matchFilterSel.innerHTML = store.appState.weeks
      .map(
        (w) =>
          `<option value="${w.id}" ${w.id === store.appState.activeWeekId ? 'selected' : ''}>${escapeHtml(w.name)} • ${(w.matches || []).length} Match</option>`
      )
      .join('');
  }
}

function handleWeekChange(weekId) {
  store.appState.activeWeekId = weekId;
  const week = getActiveWeek();
  store.appState.activeMatchId = week && week.matches.length > 0 ? week.matches[0].id : '';
  saveState();
  renderAll();
}

function stepActiveWeek(delta) {
  if (!store.appState.weeks || store.appState.weeks.length <= 1) return;
  const idx = store.appState.weeks.findIndex((w) => w.id === store.appState.activeWeekId);
  const nextIdx = (idx + delta + store.appState.weeks.length) % store.appState.weeks.length;
  handleWeekChange(store.appState.weeks[nextIdx].id);
}

function switchTab(tabName) {
  if (tabName === 'finance' && !canAccessFinance()) {
    tabName = 'match';
  }
  store.currentTab = tabName;
  document.querySelectorAll('.tab-section').forEach((sec) => sec.classList.add('hidden'));
  const target = document.getElementById(`tab-${tabName}`);
  if (target) target.classList.remove('hidden');

  const financeAllowed = canAccessFinance();
  document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
    const dt = btn.getAttribute('data-tab');
    const isActive = dt === tabName;
    const restrictedCls = dt === 'finance'
      ? (financeAllowed ? ' admin-or-super-only' : ' admin-or-super-only hidden')
      : '';
    if (isActive) {
      btn.className = `nav-tab-btn px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition bg-pink-600 text-white shadow-md shadow-pink-600/25${restrictedCls}`;
    } else {
      btn.className = `nav-tab-btn px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition text-zinc-400 hover:text-white hover:bg-kpr-elevated${restrictedCls}`;
    }
  });

  document.querySelectorAll('.mobile-nav-btn').forEach((btn) => {
    const dt = btn.getAttribute('data-tab');
    const isActive = dt === tabName;
    const restrictedCls = dt === 'finance'
      ? (financeAllowed ? ' admin-or-super-only' : ' admin-or-super-only hidden')
      : '';
    if (isActive) {
      btn.className = `mobile-nav-btn flex flex-col items-center justify-center gap-0.5 py-1.5 text-pink-400 font-extrabold transition${restrictedCls}`;
    } else {
      btn.className = `mobile-nav-btn flex flex-col items-center justify-center gap-0.5 py-1.5 text-zinc-500 hover:text-zinc-200 font-semibold transition${restrictedCls}`;
    }
  });

  if (tabName === 'match') renderMatchTab();
  if (tabName === 'infografis') renderInfografisTab();
  if (tabName === 'transfer') renderTransferTab();
  if (tabName === 'players') renderMasterPlayers();
  if (tabName === 'recap') renderRecapTab();
  if (tabName === 'finance') renderFinanceTab();
  else if (!financeAllowed) renderFinanceTab();
}

function openNewWeekModal() {
  if (!isSuperAdmin()) return;
  const nextNum = store.appState.weeks.length + 1;
  document.getElementById('new-week-name').value = `Pekan ${nextNum} — KPR League`;
  document.getElementById('new-week-date').value = new Date().toISOString().split('T')[0];
  document.getElementById('new-week-venue').value = 'Kuin Mini Soccer Arena';
  openModal('modal-new-week');
}

function handleCreateNewWeek(e) {
  e.preventDefault();
  if (!isSuperAdmin()) return;
  const name = document.getElementById('new-week-name').value.trim();
  const date = document.getElementById('new-week-date').value;
  const venue = document.getElementById('new-week-venue').value.trim();
  const copyTeams = document.getElementById('new-week-copy-teams').checked;
  if (!name) return;

  const currentWeek = getActiveWeek();
  const newWeekId = 'w_' + Date.now();
  let newTeams = [];

  if (copyTeams && currentWeek && currentWeek.teams.length > 0) {
    newTeams = currentWeek.teams.map((t, idx) => ({
      id: `${newWeekId}_t${idx + 1}`,
      name: t.name,
      color: t.color,
      logo: t.logo || '',
      playerIds: [...t.playerIds],
      playerPositions: { ...(t.playerPositions || {}) }
    }));
  } else {
    newTeams = [
      { id: `${newWeekId}_t1`, name: 'KPR PINK', color: '#ec4899', logo: '', playerIds: [], playerPositions: {} },
      { id: `${newWeekId}_t2`, name: 'KPR BLACK', color: '#3f3f46', logo: '', playerIds: [], playerPositions: {} }
    ];
  }

  const defaultFee = (currentWeek && currentWeek.finance && currentWeek.finance.feePerPlayer) || 35000;
  const newWeek = {
    id: newWeekId,
    name,
    date,
    venue,
    attendance: {},
    finance: {
      feePerPlayer: defaultFee,
      fieldCost: 0,
      otherIncome: 0,
      otherIncomes: [],
      otherExpense: 0,
      otherExpenses: [],
      note: '',
      payments: {}
    },
    teams: newTeams,
    matches: []
  };

  store.appState.weeks.push(newWeek);
  store.appState.activeWeekId = newWeekId;
  store.appState.activeMatchId = '';
  saveState();
  closeModal('modal-new-week');
  renderAll();
  showToast(`${name} berhasil dibuat!`);
}

// =========================================================
// BACKUP, RESTORE & RESET
// =========================================================
function exportBackupJSON() {
  const blob = new Blob([JSON.stringify(store.appState, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `KUIN_PARK_RANGERS_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('File backup JSON berhasil diunduh!');
}

function importBackupJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed && Array.isArray(parsed.players) && Array.isArray(parsed.weeks)) {
        store.appState = normalizeState(parsed);
        saveState();
        renderAll();
        showToast('Data backup berhasil dipulihkan!');
      } else {
        showToast('Format file JSON tidak valid.', 'error');
      }
    } catch (err) {
      showToast('Gagal membaca file JSON.', 'error');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function confirmResetAllData() {
  openConfirmModal(
    'Reset Seluruh Data?',
    'Seluruh perubahan akan dikembalikan ke data simulasi awal KUIN PARK RANGERS.',
    () => {
      store.appState = createSeedData();
      saveState();
      renderAll();
      showToast('Data berhasil di-reset ke pengaturan awal.');
    }
  );
}

// =========================================================
// PWA SERVICE WORKER & INSTALL PROMPT
// =========================================================
let deferredInstallPrompt = null;

function initPWA() {
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('pwa-install-btn');
    if (btn) btn.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const btn = document.getElementById('pwa-install-btn');
    if (btn) btn.classList.add('hidden');
    showToast('KUIN PARK RANGERS berhasil di-install sebagai aplikasi!');
  });
}

async function triggerPWAInstall() {
  if (!deferredInstallPrompt) {
    showToast('Di iOS Safari, tekan ikon Share lalu pilih "Add to Home Screen".', 'info');
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  const btn = document.getElementById('pwa-install-btn');
  if (btn) btn.classList.add('hidden');
}

// =========================================================
// MASTER RENDER & BOOTSTRAP
// =========================================================
function renderAll() {
  applyRolePermissionsUI();
  renderClubLogo();
  renderWeekSelector();
  renderSponsors();
  switchTab(store.currentTab);
}

registerRenderAll(renderAll);

// Expose UI handlers globally for inline HTML attributes
Object.assign(window, {
  // Navigation & Weeks
  switchTab,
  handleWeekChange,
  stepActiveWeek,
  openNewWeekModal,
  handleCreateNewWeek,
  // Auth
  openRoleModal,
  selectRoleOption,
  handleConfirmRoleSwitch,
  saveCustomRolePins,
  togglePasswordVisibility,
  // Backend & Staging
  openBackendConfigModal,
  handleSaveBackendUrl,
  pushToBackendServer,
  pullFromBackendServer,
  copyShareableCloudUrl,
  switchEnvironmentMode,
  pullProductionSnapshotToStaging,
  clearStagingLocalCache,
  // Club Logo & Sponsors
  triggerClubLogoUpload,
  handleClubLogoUpload,
  openSponsorModal,
  handleSponsorLogoSelect,
  clearSponsorLogoPreview,
  handleSaveSponsor,
  triggerQuickSponsorLogo,
  handleQuickSponsorLogoChange,
  deleteSponsor,
  // Match Tab
  handleUpdateCurrentWeekMeta,
  setMatchStatusFilter,
  stepActiveMatch,
  selectMatch,
  viewMatchInfografis,
  updatePlayerMatchStat,
  updatePlayerMatchPos,
  removePlayerFromMatchLineup,
  addPlayerToMatchLineup,
  toggleCleanSheetOverride,
  toggleMatchPlayed,
  openAddMatchModal,
  handleCreateMatch,
  openBatchMatchModal,
  switchBatchSetupMode,
  resetManual12Rows,
  appendManualMatchRow,
  setBatchCountPreset,
  toggleBatchPairBox,
  handleCreateBatchMatches,
  deleteMatch,
  openRatingWeightsModal,
  handleSaveRatingWeights,
  resetDefaultRatingWeights,
  // Infografis & PNG Export
  setInfografisMode,
  setInfografisTemplate,
  setInfografisRatio,
  handleInfografisMatchChange,
  openWeekMatchStatistic,
  renderInfografisTab,
  previewStatisticPNG,
  downloadInfografisPNG,
  shareStatisticToWhatsAppGroup,
  openWaGroupConfigModal,
  handleSaveWaGroupUrl,
  downloadPlayerCardPNG,
  downloadRecapPNG,
  shareRecapImageToWA,
  downloadFinancePNG,
  shareFinanceImageToWA,
  // Transfer, RSVP & Auto-Balance
  setPlayerAttendance,
  markAllPlayersAttendance,
  openAutoBalanceModal,
  generateAutoBalancePreview,
  applyAutoBalanceTeams,
  handleTeamLogoSelect,
  clearTeamLogoPreview,
  openTeamModal,
  handleSaveTeam,
  triggerQuickTeamLogo,
  handleQuickTeamLogoChange,
  syncAllTeamsToWeekMatches,
  updatePlayerTeamPos,
  assignPlayerToTeam,
  transferPlayerInWeek,
  removePlayerFromTeam,
  deleteTeam,
  // Master Players & Player Profile
  renderMasterPlayers,
  handlePlayerPhotoSelect,
  clearPlayerPhotoPreview,
  updateInitialPreview,
  handleSavePlayer,
  editMasterPlayer,
  resetPlayerForm,
  deleteMasterPlayer,
  openPlayerProfileModal,
  // Recap & Finance
  renderRecapTab,
  handleQuickUpdateFee,
  handleSaveWeekFinanceSettings,
  handleAddOtherIncome,
  deleteOtherIncome,
  handleAddOtherExpense,
  deleteOtherExpense,
  setPlayerPaymentStatus,
  markAllPaymentsLunas,
  handleAddClubTransaction,
  deleteClubTransaction,
  // WhatsApp Share
  shareMatchWhatsApp,
  shareRecapWhatsApp,
  shareRsvpWhatsApp,
  shareFinanceWhatsApp,
  // Backup, Modals & PWA
  exportBackupJSON,
  importBackupJSON,
  confirmResetAllData,
  openModal,
  closeModal,
  triggerPWAInstall
});

function initApp() {
  initPWA();
  initCurrentRole();
  initEnvironmentAndBackendUrl();
  store.appState = loadInitialState();
  renderAll();
  initBackendSync();
}

window.addEventListener('DOMContentLoaded', initApp);
