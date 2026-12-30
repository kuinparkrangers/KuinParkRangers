// =========================================================
// ENTRY POINT UTAMA KUIN PARK RANGERS MATCH HUB (MODULAR + PWA)
// =========================================================

import {
  store,
  createSeedData,
  normalizeState,
  getActiveWeek,
  applyDefaultLandingWeek,
  pickDefaultMatchIdForWeek,
  getWeekRatingWeights,
  registerRenderAll
} from './state.js';
import {
  initEnvironmentAndBackendUrl,
  loadInitialState,
  hasProductionCache,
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
} from './backend.js?v=2.96';
import {
  initCurrentRole,
  isSuperAdmin,
  canManageLeague,
  canAccessFinance,
  togglePasswordVisibility,
  applyRolePermissionsUI,
  openRoleModal,
  selectRoleOption,
  handleConfirmRoleSwitch,
  saveCustomRolePins
} from './auth.js?v=2.62';
import {
  renderClubLogo,
  triggerClubLogoUpload,
  handleClubLogoUpload,
  renderSponsors,
  renderPartners,
  openSponsorModal,
  handleSponsorLogoSelect,
  clearSponsorLogoPreview,
  handleSaveSponsor,
  triggerQuickSponsorLogo,
  handleQuickSponsorLogoChange,
  deleteSponsor,
  openPartnerModal,
  handlePartnerLogoSelect,
  clearPartnerLogoPreview,
  handleSavePartner,
  triggerQuickPartnerLogo,
  handleQuickPartnerLogoChange,
  deletePartner
} from './sponsors.js';
import {
  renderNewsTab,
  selectNewsWeek,
  toggleNewsArchiveExpand,
  shareNewsWhatsApp,
  shareNewsArticleLink,
  copyJuruKunciArticleWA,
  triggerWeekSchedulePosterUpload,
  handleWeekSchedulePosterUpload,
  removeWeekSchedulePoster,
  triggerWeekChampionsPosterUpload,
  handleWeekChampionsPosterUpload,
  removeWeekChampionsPoster,
  downloadNewsPoster,
  toggleNewsComments,
  handleSubmitArticleComment,
  handleDeleteArticleComment,
  initNewsDeepLinkFromUrl
} from './tabs/news.js?v=3.21';
import {
  renderMatchTab,
  handleUpdateCurrentWeekMeta,
  setMatchStatusFilter,
  setMatchStatsTeamFilter,
  setMatchStatsSortBy,
  stepMatchStatsPage,
  stepActiveMatch,
  setMatchSubView,
  toggleMatchLigaMetaPanel,
  finishAndNextMatch,
  selectMatch,
  viewMatchInfografis,
  updatePlayerMatchStat,
  updatePlayerMatchPos,
  removePlayerFromMatchLineup,
  addPlayerToMatchLineup,
  toggleCleanSheetOverride,
  adjustManualMatchScore,
  resetManualMatchScore,
  toggleCustomAwayTeamInput,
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
  loadRatingWeightsForWeek,
  handleSaveRatingWeights,
  resetDefaultRatingWeights,
  setQuickMatchEventSide,
  setQuickMatchEventType,
  submitQuickMatchEvent,
  toggleGoalAssistPairPanel,
  addGoalAssistPair,
  removeGoalAssistPair,
  toggleWeekMatchesLock
} from './tabs/match.js?v=3.23';
import {
  renderInfografisTab,
  toggleStatisticMenu,
  closeStatisticMenu,
  setInfografisMode,
  setInfografisTemplate,
  setInfografisRatio,
  handleInfografisMatchChange,
  openWeekMatchStatistic
} from './tabs/infografis.js?v=2.71';
import {
  previewStatisticPNG,
  downloadInfografisPNG,
  shareStatisticToWA,
  shareStatisticToSocial,
  downloadPreviewModalPNG,
  sharePreviewModalToWA,
  sharePreviewModalToSocial,
  previewStatPartPNG,
  downloadStatPartPNG,
  previewSponsorsPNG,
  downloadSponsorsPNG,
  previewAutoChampionsPosterPNG,
  shareStatPartToSocial,
  downloadPlayerCardPNG,
  downloadRecapPNG,
  shareRecapImageToWA,
  downloadFinancePNG,
  shareFinanceImageToWA,
  downloadFinanceUnpaidPNG,
  shareFinanceUnpaidImageToWA,
  openInstagramAutoPostModal,
  submitInstagramAutoPost,
  downloadSingleTeamSquadPNG,
  shareSingleTeamSquadToWA,
  downloadAllTeamsSquadPNG,
  shareAllTeamsSquadToWA,
  previewTeamsSquadPNG,
  setSquadPngRatio,
  downloadNewsSchedulePNG,
  previewNewsSchedulePNG,
  shareNewsScheduleToWA,
  previewMatchPlayersTablePNG,
  downloadMatchPlayersTablePNG,
  shareMatchPlayersTableToWA,
  previewMatchGoalkeepersTablePNG,
  downloadMatchGoalkeepersTablePNG,
  shareMatchGoalkeepersTableToWA,
  previewRecapSectionPNG,
  downloadRecapSectionPNG,
  shareRecapSectionToWA
} from './canvasExport.js?v=3.21';
import {
  renderTransferTab,
  setTransferSubView,
  toggleTeamRosterBadgeMode,
  filterRsvpPlayers,
  togglePlayerAttendance,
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
} from './tabs/transfer.js?v=2.91';
import {
  renderMasterPlayers,
  handlePlayerPhotoSelect,
  clearPlayerPhotoPreview,
  updateInitialPreview,
  renderPlayerJerseyUploadGrid,
  triggerPlayerJerseyUpload,
  handlePlayerJerseyPhotoSelect,
  triggerMasterJerseyUpload,
  handleMasterJerseyFileSelect,
  removeMasterJersey,
  removePlayerJerseyPhoto,
  addCustomJerseySlot,
  handleSavePlayer,
  editMasterPlayer,
  resetPlayerForm,
  deleteMasterPlayer
} from './tabs/players.js';
import { renderRecapTab, stepRecapStatsPage, stepRecapGkPage, stepRecapPlacementsPage } from './tabs/recap.js?v=2.83';
import {
  renderFinanceTab,
  handleQuickUpdateFee,
  handleSaveWeekFinanceSettings,
  handleAddOtherIncome,
  deleteOtherIncome,
  handleAddOtherExpense,
  deleteOtherExpense,
  updatePlayerPaymentAmount,
  resetPlayerPaymentAmount,
  setPlayerPaymentStatus,
  markAllPaymentsLunas,
  handleAddClubTransaction,
  deleteClubTransaction
} from './tabs/finance.js';
import { openPlayerProfileModal } from './playerProfile.js?v=2.67';
import {
  shareMatchWhatsApp,
  shareRecapWhatsApp,
  shareRsvpWhatsApp,
  shareFinanceWhatsApp
} from './whatsappShare.js?v=2.95';
import {
  escapeHtml,
  renderTeamCrestHTML,
  openModal,
  closeModal,
  openConfirmModal,
  showToast,
  getWeekLeagueGroup
} from './utils.js?v=2.80';
import {
  initCustomSelects,
  syncAllCustomSelects
} from './customSelect.js';

// =========================================================
// WEEK SELECTOR & TAB NAVIGATION
// =========================================================
function buildGroupedWeekOptionsHtml(weeks, activeWeekId, compact = false) {
  const groups = new Map();
  (weeks || []).forEach((w) => {
    const g = getWeekLeagueGroup(w);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(w);
  });
  return Array.from(groups.entries())
    .map(([groupName, groupWeeks]) => {
      const opts = groupWeeks
        .map((w) => {
          const cnt = (w.matches || []).length;
          const label = compact ? `${escapeHtml(w.name)} • ${cnt} Match` : `${escapeHtml(w.name)} (${cnt} Match)`;
          return `<option value="${w.id}" ${w.id === activeWeekId ? 'selected' : ''}>${label}</option>`;
        })
        .join('');
      return `<optgroup label="${escapeHtml(groupName)}">${opts}</optgroup>`;
    })
    .join('');
}

function renderWeekSelector() {
  const sel = document.getElementById('week-selector');
  if (sel) {
    sel.innerHTML = buildGroupedWeekOptionsHtml(store.appState.weeks, store.appState.activeWeekId, false);
  }

  const matchFilterSel = document.getElementById('match-tab-week-filter');
  if (matchFilterSel) {
    matchFilterSel.innerHTML = buildGroupedWeekOptionsHtml(store.appState.weeks, store.appState.activeWeekId, true);
  }
}

function handleWeekChange(weekId) {
  store.userSelectedWeekId = String(weekId || '');
  store.appState.activeWeekId = weekId;
  store.newsWeekId = '';
  const week = getActiveWeek();
  store.appState.activeMatchId = pickDefaultMatchIdForWeek(week);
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
  if ((tabName === 'finance' || tabName === 'players') && !canAccessFinance()) {
    tabName = 'news';
  }
  store.currentTab = tabName;
  document.querySelectorAll('.tab-section').forEach((sec) => sec.classList.add('hidden'));
  const target = document.getElementById(`tab-${tabName}`);
  if (target) target.classList.remove('hidden');

  const financeAllowed = canAccessFinance();
  document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
    const dt = btn.getAttribute('data-tab');
    const isActive = dt === tabName;
    const restrictedCls = (dt === 'finance' || dt === 'players')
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
    const restrictedCls = (dt === 'finance' || dt === 'players')
      ? (financeAllowed ? ' admin-or-super-only' : ' admin-or-super-only hidden')
      : '';
    if (isActive) {
      btn.className = `mobile-nav-btn flex flex-col items-center justify-center gap-0.5 py-1.5 text-pink-400 font-extrabold transition${restrictedCls}`;
    } else {
      btn.className = `mobile-nav-btn flex flex-col items-center justify-center gap-0.5 py-1.5 text-zinc-500 hover:text-zinc-200 font-semibold transition${restrictedCls}`;
    }
  });

  if (tabName === 'news') renderNewsTab();
  if (tabName === 'match') renderMatchTab();
  if (tabName === 'infografis') renderInfografisTab();
  if (tabName === 'transfer') renderTransferTab();
  if (tabName === 'players') renderMasterPlayers();
  if (tabName === 'recap') renderRecapTab();
  if (tabName === 'finance') renderFinanceTab();
  else if (!financeAllowed) renderFinanceTab();

  const matchHeaderFilters = document.getElementById('header-match-filters');
  if (matchHeaderFilters) {
    matchHeaderFilters.classList.toggle('hidden', tabName !== 'match');
  }

  const transferHeaderFilters = document.getElementById('header-transfer-filters');
  if (transferHeaderFilters) {
    transferHeaderFilters.classList.toggle('hidden', tabName !== 'transfer');
  }

  const recapHeaderFilters = document.getElementById('header-recap-filters');
  if (recapHeaderFilters) {
    recapHeaderFilters.classList.toggle('hidden', tabName !== 'recap');
  }

  const statHeaderFilters = document.getElementById('header-statistic-filters');
  if (statHeaderFilters) {
    statHeaderFilters.classList.toggle('hidden', tabName !== 'infografis');
  }

  closeStatisticMenu();
  syncAllCustomSelects();
  window.scrollTo({ top: 0, behavior: 'auto' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function getCarryOverSourceTeams() {
  const currentWeek = getActiveWeek();
  const activeByName = new Map();
  if (currentWeek && Array.isArray(currentWeek.teams)) {
    currentWeek.teams.forEach((t) => {
      activeByName.set(String(t.name || '').trim().toLowerCase(), t);
    });
  }

  // Prioritas utama: Master Tim tetap (dibuat 1x -> otomatis muncul di setiap pekan berikutnya lengkap dengan logo & warna)
  const masterTeams = (store.appState && Array.isArray(store.appState.masterTeams) && store.appState.masterTeams.length > 0)
    ? store.appState.masterTeams
    : [];

  if (masterTeams.length > 0) {
    return masterTeams.map((mt) => {
      const matchActive = activeByName.get(String(mt.name || '').trim().toLowerCase());
      return {
        name: mt.name,
        color: mt.color || (matchActive && matchActive.color) || '#ec4899',
        logo: mt.logo || (matchActive && matchActive.logo) || '',
        playerIds: matchActive && Array.isArray(matchActive.playerIds) ? matchActive.playerIds : [],
        playerPositions: (matchActive && matchActive.playerPositions) || {}
      };
    });
  }

  if (currentWeek && Array.isArray(currentWeek.teams) && currentWeek.teams.length > 0) {
    return currentWeek.teams;
  }
  const weeks = (store.appState && store.appState.weeks) || [];
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (Array.isArray(weeks[i].teams) && weeks[i].teams.length > 0) {
      return weeks[i].teams;
    }
  }
  return [];
}

function openNewWeekModal() {
  if (!canManageLeague()) return;
  const nextNum = store.appState.weeks.length + 1;
  document.getElementById('new-week-name').value = `Pekan ${nextNum} — KPR League`;
  document.getElementById('new-week-date').value = new Date().toISOString().split('T')[0];
  document.getElementById('new-week-venue').value = 'Kuin Mini Soccer Arena';

  const copyPlayersEl = document.getElementById('new-week-copy-teams');
  if (copyPlayersEl) copyPlayersEl.checked = false;

  const previewEl = document.getElementById('new-week-teams-preview');
  if (previewEl) {
    const sourceTeams = getCarryOverSourceTeams();
    if (sourceTeams.length > 0) {
      previewEl.innerHTML = sourceTeams.map((t) => `
        <span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-bold text-white">
          ${renderTeamCrestHTML(t, 'w-4 h-4 rounded', 'text-[8px]')}
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${t.color || '#ec4899'};"></span>
          <span>${escapeHtml(t.name)}</span>
        </span>
      `).join('');
    } else {
      previewEl.innerHTML = `<span class="text-[11px] text-zinc-500">Tim bawaan (KPR PINK &amp; KPR BLACK)</span>`;
    }
  }

  openModal('modal-new-week');
}

function handleCreateNewWeek(e) {
  e.preventDefault();
  if (!canManageLeague()) return;
  const name = document.getElementById('new-week-name').value.trim();
  const date = document.getElementById('new-week-date').value;
  const venue = document.getElementById('new-week-venue').value.trim();
  const copyPlayers = document.getElementById('new-week-copy-teams').checked;
  if (!name) return;

  const currentWeek = getActiveWeek();
  const sourceTeams = getCarryOverSourceTeams();
  const newWeekId = 'w_' + Date.now();
  const newAttendance = {};
  let newTeams = [];

  if (sourceTeams.length > 0) {
    // Tim (nama, logo & identitas warna) otomatis terbawa ke pekan berikutnya
    newTeams = sourceTeams.map((t, idx) => {
      const copiedIds = copyPlayers ? [...(t.playerIds || [])] : [];
      const copiedPos = copyPlayers ? { ...(t.playerPositions || {}) } : {};
      copiedIds.forEach((pid) => {
        newAttendance[String(pid)] = 'HADIR';
      });
      return {
        id: `${newWeekId}_t${idx + 1}`,
        name: t.name,
        color: t.color || '#ec4899',
        logo: t.logo || '',
        playerIds: copiedIds,
        playerPositions: copiedPos
      };
    });
  } else {
    newTeams = [
      { id: `${newWeekId}_t1`, name: 'KPR PINK', color: '#ec4899', logo: '', playerIds: [], playerPositions: {} },
      { id: `${newWeekId}_t2`, name: 'KPR BLACK', color: '#3f3f46', logo: '', playerIds: [], playerPositions: {} }
    ];
  }

  const defaultFee = (currentWeek && currentWeek.finance && currentWeek.finance.feePerPlayer) || 35000;
  const inheritedWeights = { ...getWeekRatingWeights(currentWeek) };
  const newWeek = {
    id: newWeekId,
    name,
    date,
    venue,
    ratingWeights: inheritedWeights,
    attendance: newAttendance,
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
  store.userSelectedWeekId = newWeekId;
  store.appState.activeWeekId = newWeekId;
  store.appState.activeMatchId = '';
  saveState();
  closeModal('modal-new-week');
  renderAll();
  showToast(`${name} berhasil dibuat dengan ${newTeams.length} tim otomatis (logo & warna)!`);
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
// PWA SERVICE WORKER, INSTALL PROMPT (ANDROID/IOS) & SPLASH
// =========================================================
let deferredInstallPrompt = null;

function isStandaloneAppMode() {
  return (
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );
}

function initPWA() {
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    const needsTailwindRecovery = typeof window.tailwind === 'undefined';
    if (needsTailwindRecovery) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        try {
          if (!sessionStorage.getItem('kpr_sw_recovered_v244')) {
            sessionStorage.setItem('kpr_sw_recovered_v244', '1');
            window.location.reload();
          }
        } catch (e) {}
      });
    }
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
      })
      .catch(() => {});
  }

  // Tampilkan tombol Install App jika belum terpasang sebagai aplikasi standalone (mendukung Android & iOS)
  const installBtn = document.getElementById('pwa-install-btn');
  if (installBtn && !isStandaloneAppMode()) {
    installBtn.classList.remove('hidden');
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
    closeModal('modal-pwa-install');
    showToast('KUIN PARK RANGERS berhasil di-install sebagai aplikasi!');
  });
}

async function triggerPWAInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (choice && choice.outcome === 'accepted') {
      const btn = document.getElementById('pwa-install-btn');
      if (btn) btn.classList.add('hidden');
    }
    return;
  }
  openModal('modal-pwa-install');
}

function hideBrandSplashScreen(minDurationMs = 700, startedAt = Date.now()) {
  const splash = document.getElementById('kpr-splash-screen');
  if (!splash) return;
  const statusEl = document.getElementById('kpr-splash-status');
  if (statusEl) statusEl.textContent = 'Siap digunakan!';
  const elapsed = Date.now() - startedAt;
  const wait = Math.max(0, minDurationMs - elapsed);
  setTimeout(() => {
    splash.classList.add('kpr-splash-hidden');
    setTimeout(() => {
      if (splash && splash.parentNode) splash.style.display = 'none';
    }, 500);
  }, wait);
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
  // Club Logo, Sponsors & Official Partners
  triggerClubLogoUpload,
  handleClubLogoUpload,
  openSponsorModal,
  handleSponsorLogoSelect,
  clearSponsorLogoPreview,
  handleSaveSponsor,
  triggerQuickSponsorLogo,
  handleQuickSponsorLogoChange,
  deleteSponsor,
  openPartnerModal,
  handlePartnerLogoSelect,
  clearPartnerLogoPreview,
  handleSavePartner,
  triggerQuickPartnerLogo,
  handleQuickPartnerLogoChange,
  deletePartner,
  // Match Tab
  handleUpdateCurrentWeekMeta,
  setMatchStatusFilter,
  setMatchStatsTeamFilter,
  setMatchStatsSortBy,
  stepMatchStatsPage,
  stepActiveMatch,
  setMatchSubView,
  toggleMatchLigaMetaPanel,
  finishAndNextMatch,
  selectMatch,
  viewMatchInfografis,
  updatePlayerMatchStat,
  updatePlayerMatchPos,
  removePlayerFromMatchLineup,
  addPlayerToMatchLineup,
  toggleCleanSheetOverride,
  adjustManualMatchScore,
  resetManualMatchScore,
  toggleCustomAwayTeamInput,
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
  loadRatingWeightsForWeek,
  handleSaveRatingWeights,
  resetDefaultRatingWeights,
  setQuickMatchEventSide,
  setQuickMatchEventType,
  submitQuickMatchEvent,
  toggleGoalAssistPairPanel,
  addGoalAssistPair,
  removeGoalAssistPair,
  toggleWeekMatchesLock,
  // Infografis & PNG Export
  toggleStatisticMenu,
  closeStatisticMenu,
  setInfografisMode,
  setInfografisTemplate,
  setInfografisRatio,
  handleInfografisMatchChange,
  openWeekMatchStatistic,
  renderInfografisTab,
  previewStatisticPNG,
  downloadInfografisPNG,
  shareStatisticToWA,
  shareStatisticToSocial,
  downloadPreviewModalPNG,
  sharePreviewModalToWA,
  sharePreviewModalToSocial,
  previewStatPartPNG,
  downloadStatPartPNG,
  previewSponsorsPNG,
  downloadSponsorsPNG,
  previewAutoChampionsPosterPNG,
  shareStatPartToSocial,
  downloadPlayerCardPNG,
  downloadRecapPNG,
  shareRecapImageToWA,
  downloadFinancePNG,
  shareFinanceImageToWA,
  downloadFinanceUnpaidPNG,
  shareFinanceUnpaidImageToWA,
  openInstagramAutoPostModal,
  submitInstagramAutoPost,
  downloadSingleTeamSquadPNG,
  shareSingleTeamSquadToWA,
  downloadAllTeamsSquadPNG,
  shareAllTeamsSquadToWA,
  previewTeamsSquadPNG,
  setSquadPngRatio,
  downloadNewsSchedulePNG,
  previewNewsSchedulePNG,
  shareNewsScheduleToWA,
  previewMatchPlayersTablePNG,
  downloadMatchPlayersTablePNG,
  shareMatchPlayersTableToWA,
  previewMatchGoalkeepersTablePNG,
  downloadMatchGoalkeepersTablePNG,
  shareMatchGoalkeepersTableToWA,
  previewRecapSectionPNG,
  downloadRecapSectionPNG,
  shareRecapSectionToWA,
  // Transfer, RSVP & Auto-Balance
  setTransferSubView,
  toggleTeamRosterBadgeMode,
  filterRsvpPlayers,
  togglePlayerAttendance,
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
  renderPlayerJerseyUploadGrid,
  triggerPlayerJerseyUpload,
  handlePlayerJerseyPhotoSelect,
  triggerMasterJerseyUpload,
  handleMasterJerseyFileSelect,
  removeMasterJersey,
  removePlayerJerseyPhoto,
  addCustomJerseySlot,
  handleSavePlayer,
  editMasterPlayer,
  resetPlayerForm,
  deleteMasterPlayer,
  openPlayerProfileModal,
  // Recap & Finance
  renderRecapTab,
  stepRecapStatsPage,
  stepRecapGkPage,
  stepRecapPlacementsPage,
  handleQuickUpdateFee,
  handleSaveWeekFinanceSettings,
  handleAddOtherIncome,
  deleteOtherIncome,
  handleAddOtherExpense,
  deleteOtherExpense,
  updatePlayerPaymentAmount,
  resetPlayerPaymentAmount,
  setPlayerPaymentStatus,
  markAllPaymentsLunas,
  handleAddClubTransaction,
  deleteClubTransaction,
  // News & WhatsApp Share
  selectNewsWeek,
  toggleNewsArchiveExpand,
  shareNewsWhatsApp,
  shareNewsArticleLink,
  copyJuruKunciArticleWA,
  triggerWeekSchedulePosterUpload,
  handleWeekSchedulePosterUpload,
  removeWeekSchedulePoster,
  triggerWeekChampionsPosterUpload,
  handleWeekChampionsPosterUpload,
  removeWeekChampionsPoster,
  downloadNewsPoster,
  toggleNewsComments,
  handleSubmitArticleComment,
  handleDeleteArticleComment,
  shareMatchWhatsApp,
  shareRecapWhatsApp,
  shareRsvpWhatsApp,
  shareFinanceWhatsApp,
  // Backup, Modals & PWA
  exportBackupJSON,
  importBackupJSON,
  confirmResetAllData,
  openModal: (id) => {
    openModal(id);
    syncAllCustomSelects();
  },
  closeModal,
  triggerPWAInstall
});

async function initApp() {
  const splashStart = Date.now();
  const statusEl = document.getElementById('kpr-splash-status');

  initPWA();
  initCustomSelects();
  initCurrentRole();
  initNewsDeepLinkFromUrl();
  initEnvironmentAndBackendUrl();

  const isProdFirstLoad = store.envMode === 'production' && !hasProductionCache();
  store.appState = loadInitialState();
  applyDefaultLandingWeek(store.appState);
  if (!store.userSelectedWeekId && !store.newsWeekId && store.appState && Array.isArray(store.appState.weeks) && store.appState.weeks.length > 0) {
    const latest = store.appState.weeks[store.appState.weeks.length - 1];
    if (latest) {
      store.appState.activeWeekId = latest.id;
      store.appState.activeMatchId = pickDefaultMatchIdForWeek(latest);
    }
  }

  // Jika sudah ada cache data Production atau di Staging, langsung render di belakang splash.
  // Jika kunjungan pertama Production (belum ada cache), tunggu data asli Google Sheets dulu agar tidak tampil data simulasi awal!
  if (!isProdFirstLoad) {
    renderAll();
  }

  if (statusEl) {
    statusEl.textContent =
      store.envMode === 'staging'
        ? 'Menyiapkan mode Staging Lokal...'
        : isProdFirstLoad
        ? 'Mengambil data terbaru KUIN PARK RANGERS...'
        : 'Football, Brotherhood, Respect.';
  }

  // Kunjungan pertama tanpa cache: tunggu maksimal 5.5 detik agar data asli masuk sebelum splash ditutup.
  // Kunjungan berikutnya (sudah ada cache): tampil instan (<0.5 dtk) dan sync di background tanpa memblokir UI.
  if (isProdFirstLoad) {
    let synced = false;
    try {
      synced = await Promise.race([
        initBackendSync(),
        new Promise((resolve) => setTimeout(() => resolve(false), 5500))
      ]);
    } catch (e) {}
    if (!synced) {
      renderAll();
    }
  } else {
    initBackendSync().catch(() => {});
  }

  hideBrandSplashScreen(450, splashStart);
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
