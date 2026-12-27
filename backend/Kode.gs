/**
 * =========================================================================
 * KUIN PARK RANGERS — GOOGLE APPS SCRIPT BACKEND V2 (SECURE SERVER AUTH)
 * =========================================================================
 * Fitur:
 * 1. Penyimpanan JSON state lengkap di Google Sheets (sheet "KPR_STATE").
 * 2. Upload otomatis foto/logo base64 ke Google Drive & konversi ke URL.
 * 3. Validasi PIN di sisi server (disimpan di Script Properties — TIDAK
 *    pernah dikirim ke browser dalam payload action=state!).
 * 4. Token sesi bertanda-tangan HMAC-SHA256 (berlaku 12 jam) dengan
 *    pemisahan hak akses server:
 *      - super_admin: akses penuh menyimpan seluruh state & ubah PIN/sandi.
 *      - admin: diizinkan mengelola jadwal pekan/match, tim & pemain tim,
 *        daftar hadir, bobot rating, skor/stat match, serta Kas & Iuran,
 *        tidak dapat mengubah master pemain, logo klub, sponsor, atau PIN.
 * 5. Batch proxy gambar base64 untuk ekspor poster PNG bebas CORS.
 */

var SHEET_NAME = 'KPR_STATE';
var DRIVE_FOLDER_NAME = 'KPR_MATCH_HUB_MEDIA';
var TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam

function getOrInitSecurityProps_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('KPR_HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + new Date().getTime();
    props.setProperty('KPR_HMAC_SECRET', secret);
  }
  var saPin = props.getProperty('KPR_PIN_SUPER_ADMIN');
  if (!saPin) {
    saPin = '9999';
    props.setProperty('KPR_PIN_SUPER_ADMIN', saPin);
  }
  var adPin = props.getProperty('KPR_PIN_ADMIN');
  if (!adPin) {
    adPin = '1234';
    props.setProperty('KPR_PIN_ADMIN', adPin);
  }
  return { secret: secret, super_admin: saPin, admin: adPin };
}

function signToken_(role, expiresAt, secret) {
  var payload = role + '|' + expiresAt;
  var sigBytes = Utilities.computeHmacSha256Signature(payload, secret);
  var sig = Utilities.base64EncodeWebSafe(sigBytes);
  return Utilities.base64EncodeWebSafe(payload) + '.' + sig;
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string') return null;
  var parts = token.split('.');
  if (parts.length !== 2) return null;
  try {
    var sec = getOrInitSecurityProps_();
    var payloadStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    var segs = payloadStr.split('|');
    if (segs.length !== 2) return null;
    var role = segs[0];
    var exp = Number(segs[1]);
    if (!exp || Date.now() > exp) return null;
    var expected = signToken_(role, exp, sec.secret);
    if (expected !== token) return null;
    return { role: role, expiresAt: exp };
  } catch (e) {
    return null;
  }
}

function getStateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange('A1:B1').setValues([['KEY', 'VALUE']]);
  }
  return sheet;
}

function readRawStateFromSheet_() {
  var sheet = getStateSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    var chunks = [];
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][0]).indexOf('STATE_CHUNK_') === 0) {
        chunks.push(String(values[i][1] || ''));
      }
    }
    if (chunks.length > 0) {
      try {
        return JSON.parse(chunks.join(''));
      } catch (e) {}
    }
  }

  // Fallback: baca dari sheet legacy "DB_STATE_JSON" (kolom B baris 2..akhir)
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var legacySheet = ss.getSheetByName('DB_STATE_JSON');
  if (legacySheet && legacySheet.getLastRow() >= 2) {
    var legacyVals = legacySheet.getRange(2, 1, legacySheet.getLastRow() - 1, 2).getValues();
    var legacyChunks = [];
    for (var j = 0; j < legacyVals.length; j++) {
      var cellVal = legacyVals[j][1];
      if (cellVal !== '' && cellVal !== null && cellVal !== undefined) {
        legacyChunks.push(String(cellVal));
      }
    }
    if (legacyChunks.length > 0) {
      try {
        return JSON.parse(legacyChunks.join(''));
      } catch (e2) {}
    }
  }
  return null;
}

function writeRawStateToSheet_(stateObj) {
  // Jangan pernah menyimpan PIN ke Google Sheets publik (hapus juga legacy waGroupUrl)
  var cleanState = JSON.parse(JSON.stringify(stateObj));
  delete cleanState.rolePins;
  delete cleanState.accessHashes;
  delete cleanState.waGroupUrl;

  var jsonStr = JSON.stringify(cleanState);
  var chunkSize = 45000;
  var rows = [];
  for (var i = 0; i < jsonStr.length; i += chunkSize) {
    rows.push(['STATE_CHUNK_' + rows.length, jsonStr.substring(i, i + chunkSize)]);
  }
  var sheet = getStateSheet_();
  sheet.clearContents();
  sheet.getRange('A1:B1').setValues([['KEY', 'VALUE']]);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }
  return cleanState;
}

function getOrCreateMediaFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}
  return folder;
}

function uploadDataUrlIfNeeded_(val, prefix) {
  if (!val || typeof val !== 'string') return val;
  if (val.indexOf('data:image/') !== 0) return val;
  if (val.indexOf('data:image/svg+xml') === 0) return val; // Avatar SVG kecil tetap inline

  try {
    var match = val.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) return val;
    var mime = match[1];
    var b64 = match[2];
    var ext = mime.indexOf('png') !== -1 ? 'png' : 'jpg';
    var bytes = Utilities.base64Decode(b64);
    var blob = Utilities.newBlob(bytes, mime, prefix + '_' + new Date().getTime() + '.' + ext);
    var folder = getOrCreateMediaFolder_();
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return 'https://lh3.googleusercontent.com/d/' + file.getId();
  } catch (e) {
    return val;
  }
}

function processStateImages_(state) {
  if (!state) return state;
  state.clubLogo = uploadDataUrlIfNeeded_(state.clubLogo, 'club_logo');
  if (Array.isArray(state.players)) {
    state.players.forEach(function (p) {
      p.photo = uploadDataUrlIfNeeded_(p.photo, 'player_' + p.id);
      if (p.jerseyPhotos && typeof p.jerseyPhotos === 'object') {
        Object.keys(p.jerseyPhotos).forEach(function (k) {
          p.jerseyPhotos[k] = uploadDataUrlIfNeeded_(p.jerseyPhotos[k], 'player_' + p.id + '_jersey_' + k);
        });
      }
    });
  }
  if (Array.isArray(state.sponsors)) {
    state.sponsors.forEach(function (sp) {
      sp.logo = uploadDataUrlIfNeeded_(sp.logo, 'sponsor_' + sp.id);
    });
  }
  if (Array.isArray(state.partners)) {
    state.partners.forEach(function (pt) {
      pt.logo = uploadDataUrlIfNeeded_(pt.logo, 'partner_' + pt.id);
    });
  }
  if (Array.isArray(state.masterTeams)) {
    state.masterTeams.forEach(function (mt) {
      mt.logo = uploadDataUrlIfNeeded_(mt.logo, 'master_team_' + mt.id);
    });
  }
  if (state.masterJerseys && typeof state.masterJerseys === 'object') {
    Object.keys(state.masterJerseys).forEach(function (k) {
      state.masterJerseys[k] = uploadDataUrlIfNeeded_(state.masterJerseys[k], 'master_jersey_' + k);
    });
  }
  if (Array.isArray(state.weeks)) {
    state.weeks.forEach(function (w) {
      w.schedulePoster = uploadDataUrlIfNeeded_(w.schedulePoster, 'week_poster_' + w.id);
      w.championsPoster = uploadDataUrlIfNeeded_(w.championsPoster, 'week_champions_poster_' + w.id);
      if (Array.isArray(w.teams)) {
        w.teams.forEach(function (t) {
          t.logo = uploadDataUrlIfNeeded_(t.logo, 'team_' + t.id);
        });
      }
    });
  }
  return state;
}

/**
 * Untuk role "admin" (Pengelola Liga & Kas), izinkan perubahan pada:
 * 1. Weeks (jadwal pekan baru/info pekan, daftar hadir, tim & pemain tim, jadwal/lineup/skor match, finance).
 * 2. Bobot rating (ratingWeights) dan transaksi kas klub (clubTransactions).
 * Tetap lindungi master players, sponsors, clubLogo, dan PIN (khusus Super Admin).
 */
function mergeAdminOnlyMatchChanges_(existingState, incomingState) {
  if (!existingState || !Array.isArray(existingState.weeks)) return incomingState;
  var merged = JSON.parse(JSON.stringify(existingState));

  if (incomingState && Array.isArray(incomingState.weeks)) {
    var incWeeks = JSON.parse(JSON.stringify(incomingState.weeks));
    // Proses upload logo tim & poster jadwal/champions jika ada data URL baru
    incWeeks.forEach(function (w) {
      w.schedulePoster = uploadDataUrlIfNeeded_(w.schedulePoster, 'week_poster_' + w.id);
      w.championsPoster = uploadDataUrlIfNeeded_(w.championsPoster, 'week_champions_poster_' + w.id);
      if (Array.isArray(w.teams)) {
        w.teams.forEach(function (t) {
          t.logo = uploadDataUrlIfNeeded_(t.logo, 'team_' + t.id);
        });
      }
    });
    merged.weeks = incWeeks;
  }

  if (incomingState && Array.isArray(incomingState.masterTeams)) {
    var incMasterTeams = JSON.parse(JSON.stringify(incomingState.masterTeams));
    incMasterTeams.forEach(function (mt) {
      mt.logo = uploadDataUrlIfNeeded_(mt.logo, 'master_team_' + mt.id);
    });
    merged.masterTeams = incMasterTeams;
  }

  if (incomingState && incomingState.ratingWeights && typeof incomingState.ratingWeights === 'object') {
    merged.ratingWeights = JSON.parse(JSON.stringify(incomingState.ratingWeights));
  }
  if (incomingState && Array.isArray(incomingState.clubTransactions)) {
    merged.clubTransactions = JSON.parse(JSON.stringify(incomingState.clubTransactions));
  }
  if (incomingState && incomingState.activeWeekId) merged.activeWeekId = incomingState.activeWeekId;
  if (incomingState && incomingState.activeMatchId) merged.activeMatchId = incomingState.activeMatchId;
  return merged;
}

// =========================================================
// PUBLIC API HANDLERS (HTTP & NATIVE GAS)
// =========================================================
function apiHealthCheck() {
  getOrInitSecurityProps_();
  return { ok: true, authV2: true, timestamp: new Date().toISOString() };
}

function apiGetState() {
  var state = readRawStateFromSheet_();
  if (state) {
    delete state.rolePins; // Pastikan PIN tidak pernah bocor ke publik
    delete state.waGroupUrl; // Hapus legacy link grup WA
  }
  return { ok: true, state: state };
}

function apiVerifyPin(role, pin) {
  var sec = getOrInitSecurityProps_();
  var targetRole = String(role || '');
  if (targetRole !== 'super_admin' && targetRole !== 'admin') {
    return { ok: false, error: 'Role tidak valid.' };
  }
  var expected = String(sec[targetRole] || '');
  if (String(pin || '').trim() !== expected) {
    return { ok: false, error: 'PIN akses salah!' };
  }
  var exp = Date.now() + TOKEN_TTL_MS;
  var token = signToken_(targetRole, exp, sec.secret);
  return { ok: true, role: targetRole, authToken: token, expiresAt: exp };
}

function apiUpdatePins(authToken, superAdminPin, adminPin) {
  var session = verifyToken_(authToken);
  if (!session || session.role !== 'super_admin') {
    return { ok: false, error: 'Akses ditolak. Hanya Super Admin terautentikasi yang dapat mengubah sandi.' };
  }
  var sa = String(superAdminPin || '').trim();
  var ad = String(adminPin || '').trim();
  if (!sa && !ad) return { ok: false, error: 'Isi minimal satu sandi baru (Super Admin atau Admin).' };
  if ((sa && /\s/.test(sa)) || (ad && /\s/.test(ad))) {
    return { ok: false, error: 'Sandi tidak boleh mengandung spasi.' };
  }
  if ((sa && sa.length < 4) || (ad && ad.length < 4)) {
    return { ok: false, error: 'Sandi minimal 4 karakter.' };
  }

  var props = PropertiesService.getScriptProperties();
  if (sa) props.setProperty('KPR_PIN_SUPER_ADMIN', sa);
  if (ad) props.setProperty('KPR_PIN_ADMIN', ad);
  return { ok: true, updatedSuperAdmin: Boolean(sa), updatedAdmin: Boolean(ad) };
}

function mergePublicComments_(existingState, targetState) {
  if (!existingState || !existingState.articleComments || typeof existingState.articleComments !== 'object') {
    return targetState;
  }
  if (!targetState.articleComments || typeof targetState.articleComments !== 'object') {
    targetState.articleComments = {};
  }
  Object.keys(existingState.articleComments).forEach(function (k) {
    var exList = Array.isArray(existingState.articleComments[k]) ? existingState.articleComments[k] : [];
    var incList = Array.isArray(targetState.articleComments[k]) ? targetState.articleComments[k] : [];
    var seen = {};
    var combined = [];
    incList.forEach(function (c) {
      if (c && c.id && !seen[c.id]) {
        seen[c.id] = true;
        combined.push(c);
      }
    });
    exList.forEach(function (c) {
      if (c && c.id && !seen[c.id]) {
        seen[c.id] = true;
        combined.push(c);
      }
    });
    combined.sort(function (a, b) {
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
    targetState.articleComments[k] = combined.slice(-200);
  });
  return targetState;
}

function apiSaveState(incomingState, authToken) {
  var session = verifyToken_(authToken);
  if (!session) {
    return { ok: false, error: 'Sesi tidak valid atau kedaluwarsa. Silakan login ulang dengan PIN.' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var existing = readRawStateFromSheet_();
    var stateToSave;
    if (session.role === 'super_admin') {
      stateToSave = processStateImages_(incomingState);
      stateToSave = mergePublicComments_(existing, stateToSave);
    } else if (session.role === 'admin') {
      stateToSave = mergeAdminOnlyMatchChanges_(existing, incomingState);
      stateToSave = mergePublicComments_(existing, stateToSave);
    } else {
      return { ok: false, error: 'Akses ditolak.' };
    }
    var saved = writeRawStateToSheet_(stateToSave);
    return { ok: true, state: saved };
  } finally {
    lock.releaseLock();
  }
}

function apiAddArticleComment(weekId, articleKey, author, text, authToken) {
  var wId = String(weekId || '').trim().slice(0, 60);
  var aKey = String(articleKey || '').trim().slice(0, 40);
  var cleanAuthor = String(author || 'Pengunjung KPR').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Pengunjung KPR';
  var cleanText = String(text || '').trim().slice(0, 500);
  if (!wId || !aKey || !cleanText) {
    return { ok: false, error: 'Komentar tidak boleh kosong.' };
  }

  var session = verifyToken_(authToken);
  var roleTag = session ? session.role : 'viewer';
  var commentKey = wId + '__' + aKey;

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var state = readRawStateFromSheet_() || {};
    if (!state.articleComments || typeof state.articleComments !== 'object') {
      state.articleComments = {};
    }
    if (!Array.isArray(state.articleComments[commentKey])) {
      state.articleComments[commentKey] = [];
    }
    var newComment = {
      id: 'cmt_' + new Date().getTime() + '_' + Math.floor(Math.random() * 10000),
      author: cleanAuthor,
      text: cleanText,
      role: roleTag,
      createdAt: new Date().toISOString()
    };
    state.articleComments[commentKey].push(newComment);
    if (state.articleComments[commentKey].length > 200) {
      state.articleComments[commentKey] = state.articleComments[commentKey].slice(-200);
    }
    writeRawStateToSheet_(state);
    return {
      ok: true,
      comment: newComment,
      comments: state.articleComments[commentKey]
    };
  } finally {
    lock.releaseLock();
  }
}

function apiDeleteArticleComment(weekId, articleKey, commentId, authToken) {
  var session = verifyToken_(authToken);
  if (!session || (session.role !== 'super_admin' && session.role !== 'admin')) {
    return { ok: false, error: 'Hanya Admin atau Super Admin yang dapat menghapus komentar.' };
  }
  var commentKey = String(weekId || '').trim() + '__' + String(articleKey || '').trim();
  var targetId = String(commentId || '').trim();
  if (!commentKey || !targetId) return { ok: false, error: 'Parameter komentar tidak lengkap.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var state = readRawStateFromSheet_();
    if (!state || !state.articleComments || !Array.isArray(state.articleComments[commentKey])) {
      return { ok: true, comments: [] };
    }
    state.articleComments[commentKey] = state.articleComments[commentKey].filter(function (c) {
      return String(c.id) !== targetId;
    });
    writeRawStateToSheet_(state);
    return { ok: true, comments: state.articleComments[commentKey] };
  } finally {
    lock.releaseLock();
  }
}

function apiGetImageBase64(url) {
  try {
    if (!url) return { ok: false };
    var driveMatch = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
    var blob;
    if (driveMatch && driveMatch[1]) {
      blob = DriveApp.getFileById(driveMatch[1]).getBlob();
    } else {
      blob = UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getBlob();
    }
    var b64 = Utilities.base64Encode(blob.getBytes());
    return { ok: true, dataUrl: 'data:' + blob.getContentType() + ';base64,' + b64 };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

function apiGetImagesBase64Batch(urls) {
  var out = {};
  (urls || []).forEach(function (u) {
    var res = apiGetImageBase64(u);
    if (res && res.ok && res.dataUrl) out[u] = res.dataUrl;
  });
  return { ok: true, images: out };
}

function apiPublishToMakeWebhook(webhookUrl, caption, weekName, slides, authToken) {
  var session = verifyToken_(authToken);
  if (!session || (session.role !== 'admin' && session.role !== 'super_admin')) {
    return { ok: false, error: 'Akses ditolak. Hanya Dr Doom atau Avengers yang dapat auto-post ke Instagram.' };
  }
  var cleanUrl = String(webhookUrl || '').trim();
  if (!/^https:\/\/(hook\.[a-z0-9.-]*make\.com|hooks\.zapier\.com)\//i.test(cleanUrl)) {
    return { ok: false, error: 'URL Webhook harus berupa URL resmi Make.com (https://hook....make.com/...) atau Zapier.' };
  }
  if (!Array.isArray(slides) || slides.length === 0) {
    return { ok: false, error: 'Pilih minimal 1 gambar/slide untuk dikirim.' };
  }

  var uploaded = [];
  var maxSlides = Math.min(10, slides.length);
  for (var i = 0; i < maxSlides; i++) {
    var s = slides[i] || {};
    var pubUrl = uploadDataUrlIfNeeded_(s.dataUrl, 'ig_carousel_' + (i + 1));
    if (pubUrl && pubUrl.indexOf('https://') === 0) {
      uploaded.push({
        index: i + 1,
        label: String(s.label || ('Slide ' + (i + 1))),
        url: pubUrl
      });
    }
  }

  if (uploaded.length === 0) {
    return { ok: false, error: 'Gagal mengunggah gambar ke Google Drive.' };
  }

  var payload = {
    weekName: String(weekName || ''),
    caption: String(caption || ''),
    count: uploaded.length,
    images: uploaded,
    firstImageUrl: uploaded[0].url
  };

  var res = UrlFetchApp.fetch(cleanUrl, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    return { ok: false, error: 'Make.com Webhook merespons HTTP ' + code + ': ' + res.getContentText() };
  }
  return { ok: true, count: uploaded.length, images: uploaded, webhookStatus: code };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || '';
  if (action === 'health') return jsonResponse_(apiHealthCheck());
  if (action === 'state') return jsonResponse_(apiGetState());
  if (action === 'imageBase64') return jsonResponse_(apiGetImageBase64(e.parameter.url));
  return jsonResponse_({ ok: true, service: 'KPR Match Hub API V2', authV2: true });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = body.action || '';
    if (action === 'verifyPin') return jsonResponse_(apiVerifyPin(body.role, body.pin));
    if (action === 'updatePins') return jsonResponse_(apiUpdatePins(body.authToken, body.superAdminPin, body.adminPin));
    if (action === 'saveState') return jsonResponse_(apiSaveState(body.state, body.authToken));
    if (action === 'addArticleComment') return jsonResponse_(apiAddArticleComment(body.weekId, body.articleKey, body.author, body.text, body.authToken));
    if (action === 'deleteArticleComment') return jsonResponse_(apiDeleteArticleComment(body.weekId, body.articleKey, body.commentId, body.authToken));
    if (action === 'imagesBase64Batch') return jsonResponse_(apiGetImagesBase64Batch(body.urls));
    if (action === 'publishToMakeWebhook') {
      return jsonResponse_(apiPublishToMakeWebhook(body.webhookUrl, body.caption, body.weekName, body.slides, body.authToken));
    }
    return jsonResponse_({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}
