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
 *      - admin: diizinkan mengubah skor/stat/status match (lineups & played)
 *        serta mengelola Kas & Iuran (week.finance & clubTransactions),
 *        tidak dapat mengubah master pemain, tim, bobot rating, sponsor, dll.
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
  if (lastRow < 2) return null;
  var values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  var chunks = [];
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).indexOf('STATE_CHUNK_') === 0) {
      chunks.push(String(values[i][1] || ''));
    }
  }
  if (chunks.length === 0) return null;
  try {
    return JSON.parse(chunks.join(''));
  } catch (e) {
    return null;
  }
}

function writeRawStateToSheet_(stateObj) {
  // Jangan pernah menyimpan PIN ke Google Sheets publik
  var cleanState = JSON.parse(JSON.stringify(stateObj));
  delete cleanState.rolePins;
  delete cleanState.accessHashes;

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
    });
  }
  if (Array.isArray(state.sponsors)) {
    state.sponsors.forEach(function (sp) {
      sp.logo = uploadDataUrlIfNeeded_(sp.logo, 'sponsor_' + sp.id);
    });
  }
  if (Array.isArray(state.weeks)) {
    state.weeks.forEach(function (w) {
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
 * Untuk role "admin" (Operator Lapangan & Bendahara), izinkan perubahan pada:
 * 1. Stats lineup (goals, assists, saves, ownGoals, yellowCards, redCards) & status played.
 * 2. Data Kas & Iuran pekan (week.finance) serta transaksi kas tambahan klub (clubTransactions).
 */
function mergeAdminOnlyMatchChanges_(existingState, incomingState) {
  if (!existingState || !Array.isArray(existingState.weeks)) return incomingState;
  var merged = JSON.parse(JSON.stringify(existingState));
  var incWeeks = (incomingState && incomingState.weeks) || [];

  merged.weeks.forEach(function (w) {
    var incW = incWeeks.filter(function (x) { return String(x.id) === String(w.id); })[0];
    if (!incW) return;
    if (incW.finance && typeof incW.finance === 'object') {
      w.finance = JSON.parse(JSON.stringify(incW.finance));
    }
    if (!Array.isArray(incW.matches)) return;
    w.matches.forEach(function (m) {
      var incM = incW.matches.filter(function (x) { return String(x.id) === String(m.id); })[0];
      if (!incM) return;
      m.played = Boolean(incM.played);
      ['home', 'away'].forEach(function (side) {
        if (!m.lineups || !m.lineups[side] || !incM.lineups || !incM.lineups[side]) return;
        m.lineups[side].forEach(function (entry) {
          var incE = incM.lineups[side].filter(function (x) { return String(x.playerId) === String(entry.playerId); })[0];
          if (!incE) return;
          entry.goals = Math.max(0, Number(incE.goals) || 0);
          entry.assists = Math.max(0, Number(incE.assists) || 0);
          entry.saves = Math.max(0, Number(incE.saves) || 0);
          entry.ownGoals = Math.max(0, Number(incE.ownGoals) || 0);
          entry.yellowCards = Math.min(2, Math.max(0, Number(incE.yellowCards) || 0));
          entry.redCards = Math.min(1, Math.max(0, Number(incE.redCards) || 0));
        });
      });
    });
  });

  if (incomingState && Array.isArray(incomingState.clubTransactions)) {
    merged.clubTransactions = JSON.parse(JSON.stringify(incomingState.clubTransactions));
  }
  if (incomingState.activeWeekId) merged.activeWeekId = incomingState.activeWeekId;
  if (incomingState.activeMatchId) merged.activeMatchId = incomingState.activeMatchId;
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

function apiSaveState(incomingState, authToken) {
  var session = verifyToken_(authToken);
  if (!session) {
    return { ok: false, error: 'Sesi tidak valid atau kedaluwarsa. Silakan login ulang dengan PIN.' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var stateToSave;
    if (session.role === 'super_admin') {
      stateToSave = processStateImages_(incomingState);
    } else if (session.role === 'admin') {
      var existing = readRawStateFromSheet_();
      stateToSave = mergeAdminOnlyMatchChanges_(existing, incomingState);
    } else {
      return { ok: false, error: 'Akses ditolak.' };
    }
    var saved = writeRawStateToSheet_(stateToSave);
    return { ok: true, state: saved };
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
    if (action === 'imagesBase64Batch') return jsonResponse_(apiGetImagesBase64Batch(body.urls));
    return jsonResponse_({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}
