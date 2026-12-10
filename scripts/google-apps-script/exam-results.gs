/**
 * Gắn script vào Google Spreadsheet rồi deploy Web App:
 * Execute as: Me
 * Who has access: Anyone
 * Dán URL /exec vào NEXT_PUBLIC_EXAM_RESULTS_URL.
 * Sau khi sửa: Deploy > Manage deployments > Edit > New version > Deploy.
 *
 * Mỗi kỳ thi trong exam_sessions có một sheet kết quả.
 * Tên sheet lấy từ cột name. Ký tự không hợp lệ (: \ / ? * [ ]) bị bỏ.
 * Trùng tên, hoặc trùng exam_results / exam_sessions, thì thêm " - {id}".
 * Đổi tên kỳ thi thì đổi tên sheet tương ứng.
 * Bài có examSessionId / examSessionName ghi vào sheet kỳ đó.
 * exam_results chỉ giữ bài không gắn kỳ thi (luyện tập).
 * Mở spreadsheet, chạy syncExamResultColumns, hoặc GET danh sách kết quả
 * sẽ chuyển dòng cũ của các kỳ thi từ exam_results sang sheet kỳ tương ứng.
 * Cột còn thiếu được nối vào cuối header, không đổi thứ tự cột cũ.
 * outcome: submitted | exited. exitedAt để trống khi nộp bài.
 * POST ghi một kết quả. GET gộp mọi sheet kỳ thi và sheet luyện tập.
 * GET lọc from/to theo submittedAt khi client gửi; bỏ trống thì trả hết.
 * action=getExamSessions trả về exam_sessions, gồm cột rosterSheet nếu có.
 * action=lookupCandidate&examSessionId=&candidateNumber= tra số báo danh
 * trong đúng sheet rosterSheet của kỳ đó, rồi map cấp đai qua belt_rank_map.
 * Danh sách kỳ thi, bảng đai và từng roster được nhớ 60 giây. Lần tra cứu
 * sau không đọc lại spreadsheet. Sửa sheet thì chờ hết 60 giây hoặc deploy lại.
 * Sheet rosterSheet là danh sách thí sinh, không phải sheet kết quả.
 * action=getAttemptData&id=... tìm trong sheet kỳ thi, rồi tới exam_results.
 *
 * Hàm gắn trigger / menu / trình sửa script: doGet, doPost, onOpen, onEdit,
 * syncExamResultColumns, createExamSession, taoSBDChoSheetHienTai, taoSBDChoTatCaSheet.
 */

var RESULTS = 'exam_results';
var SESSIONS = 'exam_sessions';

var RESULT_HEADERS = [
  'id',
  'fullName',
  'candidateNumber',
  'rankId',
  'paperName',
  'score',
  'correctCount',
  'totalQuestions',
  'startedAt',
  'submittedAt',
  'durationMs',
  'club',
  'dojo',
  'dateOfBirth',
  'coach',
  'outcome',
  'exitedAt',
  'examSessionId',
  'examSessionName',
  'attemptData',
];

var SESSION_HEADERS = ['id', 'name', 'status', 'createdAt', 'rosterSheet'];
var BELT_MAP = 'belt_rank_map';

function text(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function respond(payload, e) {
  var callback = e && e.parameter ? text(e.parameter.callback) : '';
  var json = JSON.stringify(payload);
  if (callback && /^[A-Za-z_][A-Za-z0-9_]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');').setMimeType(
      ContentService.MimeType.JAVASCRIPT
    );
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function openBook() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Hãy gắn script vào một Google Spreadsheet.');
  return {
    ss: ss,
    found: Object.create(null),
    headers: Object.create(null),
    results: Object.create(null),
    owners: null,
    sessionList: null,
    sessionSheet: null,
    byId: Object.create(null),
    byName: Object.create(null),
    sheets: null,
    zone: '',
  };
}

function sheetByName(book, name) {
  if (!name) return null;
  if (Object.prototype.hasOwnProperty.call(book.found, name)) return book.found[name];
  var sheet = book.ss.getSheetByName(name);
  book.found[name] = sheet || null;
  return book.found[name];
}

function headerNames(book, sheet) {
  var key = String(sheet.getSheetId());
  if (book.headers[key]) return book.headers[key];
  var width = Math.max(sheet.getLastColumn(), 1);
  var names = sheet.getRange(1, 1, 1, width).getValues()[0].map(text);
  book.headers[key] = names;
  return names;
}

function ensureHeader(book, sheet, wanted) {
  var names = headerNames(book, sheet);
  var present = Object.create(null);
  var lastUsed = 0;
  for (var i = 0; i < names.length; i++) {
    if (!names[i]) continue;
    present[names[i]] = true;
    lastUsed = i + 1;
  }

  var key = String(sheet.getSheetId());
  if (!lastUsed) {
    sheet.getRange(1, 1, 1, wanted.length).setValues([wanted]);
    names = wanted.slice();
  } else {
    var missing = [];
    for (var j = 0; j < wanted.length; j++) {
      if (!present[wanted[j]]) missing.push(wanted[j]);
    }
    if (!missing.length) {
      if (lastUsed !== names.length) names = names.slice(0, lastUsed);
    } else {
      sheet.getRange(1, lastUsed + 1, 1, missing.length).setValues([missing]);
      names = names.slice(0, lastUsed).concat(missing);
    }
  }
  book.headers[key] = names;
  return names;
}

function sheetTitle(name) {
  var cleaned = text(name)
    .replace(/[\u0000-\u001F]/g, '')
    .replace(/[\\\/\?\*\[\]:]/g, ' ')
    .replace(/^'+|'+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length > 100) cleaned = cleaned.slice(0, 100).trim();
  return cleaned;
}

function loadSessions(book, create, compact) {
  if (book.sessionList && !compact && (book.sessionSheet || !create)) return book.sessionList;

  var sheet = sheetByName(book, SESSIONS);
  if (!sheet && create) {
    sheet = book.ss.insertSheet(SESSIONS);
    book.found[SESSIONS] = sheet;
  }
  book.sessionSheet = sheet;
  book.byId = Object.create(null);
  book.byName = Object.create(null);
  book.owners = Object.create(null);
  book.sheets = null;
  if (!sheet) {
    book.sessionList = [];
    return book.sessionList;
  }

  var header = ensureHeader(book, sheet, SESSION_HEADERS);
  var idCol = header.indexOf('id');
  var nameCol = header.indexOf('name');
  var statusCol = header.indexOf('status');
  var createdCol = header.indexOf('createdAt');
  var width = header.length;
  var lastRow = sheet.getLastRow();
  var values = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, width).getValues() : [];
  var kept = [];
  var list = [];
  var dirty = false;

  for (var i = 0; i < values.length; i++) {
    var id = idCol >= 0 ? text(values[i][idCol]) : '';
    var name = nameCol >= 0 ? text(values[i][nameCol]) : '';
    if (!id && !name) {
      dirty = true;
      continue;
    }
    if (compact) kept.push(values[i]);
    if (!id) continue;
    var rosterCol = header.indexOf('rosterSheet');
    var session = {
      id: id,
      name: name,
      status: statusCol >= 0 && (values[i][statusCol] === true || String(values[i][statusCol]).toUpperCase() === 'TRUE'),
      createdAt: createdCol >= 0 ? text(values[i][createdCol]) : '',
      rosterSheet: rosterCol >= 0 ? text(values[i][rosterCol]) : '',
    };
    list.push(session);
    if (!book.byId[id]) book.byId[id] = session;
    if (name && !book.byName[name]) book.byName[name] = session;
  }

  if (compact && dirty && lastRow >= 2) {
    if (statusCol >= 0) sheet.getRange(2, statusCol + 1, lastRow - 1, 1).removeCheckboxes();
    sheet.getRange(2, 1, lastRow - 1, width).clearContent();
    if (kept.length) sheet.getRange(2, 1, kept.length, width).setValues(kept);
  }
  if (compact && statusCol >= 0 && kept.length) {
    sheet.getRange(2, statusCol + 1, kept.length, 1).insertCheckboxes();
  }

  book.sessionHeight = compact && dirty ? kept.length : values.length;
  book.sessionList = list;
  return list;
}

function resolveSession(book, sessionName, sessionId) {
  function withSuffix(base, id) {
    var suffix = ' - ' + (id || 'ky');
    var room = 100 - suffix.length;
    var head = base;
    if (head.length > room) head = head.slice(0, Math.max(room, 0)).trim();
    var title = (head + suffix).trim();
    if (title.length > 100) title = title.slice(0, 100).trim();
    return title;
  }

  var base = sheetTitle(sessionName) || sheetTitle(sessionId);
  if (!base) return { title: '', sheet: null };
  var suffixed = withSuffix(base, sessionId);
  var rosterTitle = '';
  if (sessionId) {
    loadSessions(book, false);
    var owningSession = book.byId[sessionId];
    rosterTitle = owningSession ? sheetTitle(owningSession.rosterSheet) : '';
  }
  if (rosterTitle && base === rosterTitle) {
    return { title: sessionId ? suffixed : '', sheet: sessionId ? sheetByName(book, suffixed) : null };
  }
  if (sessionId) {
    var suffixSheet = sheetByName(book, suffixed);
    if (suffixSheet) return { title: suffixed, sheet: suffixSheet };
  }
  if (base === RESULTS || base === SESSIONS) {
    return { title: sessionId ? suffixed : '', sheet: null };
  }

  if (!book.owners) book.owners = Object.create(null);
  if (!Object.prototype.hasOwnProperty.call(book.owners, base)) {
    var list = loadSessions(book, false);
    var owner = '';
    for (var i = 0; i < list.length; i++) {
      if (sheetTitle(list[i].name) !== base) continue;
      if (list[i].id && sheetByName(book, withSuffix(base, list[i].id))) continue;
      owner = list[i].id;
      break;
    }
    book.owners[base] = owner;
  }

  if (!book.owners[base] || book.owners[base] === sessionId) {
    return { title: base, sheet: sheetByName(book, base) };
  }
  return { title: sessionId ? suffixed : base, sheet: null };
}

function ensureResult(book, name) {
  if (!name || name === SESSIONS) throw new Error('Tên sheet kỳ thi không hợp lệ.');
  if (book.results[name]) return book.results[name];

  var sheet = sheetByName(book, name);
  if (!sheet) {
    sheet = book.ss.insertSheet(name);
    book.found[name] = sheet;
    book.sheets = null;
  }
  var hadDateOfBirth = headerNames(book, sheet).indexOf('dateOfBirth') >= 0;
  var header = ensureHeader(book, sheet, RESULT_HEADERS);
  var dob = header.indexOf('dateOfBirth');
  if (dob >= 0 && !hadDateOfBirth) {
    sheet.getRange(2, dob + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  }
  var pack = { sheet: sheet, header: header };
  book.results[name] = pack;
  return pack;
}

function adoptSession(book, oldName, newName, sessionId) {
  var target = resolveSession(book, newName, sessionId);
  if (!target.title) return null;
  var previous = oldName ? resolveSession(book, oldName, sessionId).sheet : null;
  if (
    previous &&
    previous.getName() !== target.title &&
    previous.getName() !== RESULTS &&
    previous.getName() !== SESSIONS &&
    !sheetByName(book, target.title)
  ) {
    var previousName = previous.getName();
    previous.setName(target.title);
    book.found[previousName] = null;
    book.found[target.title] = previous;
    book.owners = null;
    book.sheets = null;
    if (book.results[previousName]) {
      book.results[target.title] = book.results[previousName];
      delete book.results[previousName];
    }
  }
  return ensureResult(book, target.title).sheet;
}

function resultSheets(book) {
  if (book.sheets) return book.sheets;
  var seen = Object.create(null);
  var sheets = [];
  var list = loadSessions(book, false);
  for (var i = 0; i < list.length; i++) {
    if (!list[i].name) continue;
    var sheet = resolveSession(book, list[i].name, list[i].id).sheet;
    if (!sheet || seen[sheet.getSheetId()]) continue;
    seen[sheet.getSheetId()] = true;
    sheets.push(sheet);
  }
  var legacy = sheetByName(book, RESULTS);
  if (legacy && !seen[legacy.getSheetId()]) sheets.push(legacy);
  book.sheets = sheets;
  return sheets;
}

function findRow(sheet, header, id) {
  var col = header.indexOf('id');
  var lastRow = sheet.getLastRow();
  if (col < 0 || lastRow < 2) return 0;
  var ids = sheet.getRange(2, col + 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (text(ids[i][0]) === id) return i + 2;
  }
  return 0;
}

function nextSessionId(ids) {
  var maxId = 0;
  for (var i = 0; i < ids.length; i++) {
    var n = parseInt(text(ids[i]).replace(/\D/g, ''), 10);
    if (!isNaN(n) && n > maxId) maxId = n;
  }
  var next = String(maxId + 1);
  if (next.length < 3) next = ('000' + next).slice(-3);
  return 'KT' + next;
}

function appendRecords(sheet, header, records) {
  if (!records.length) return;
  var rows = [];
  for (var r = 0; r < records.length; r++) {
    var record = records[r];
    var row = [];
    for (var c = 0; c < header.length; c++) row.push('');
    for (var k = 0; k < RESULT_HEADERS.length; k++) {
      var key = RESULT_HEADERS[k];
      var col = header.indexOf(key);
      if (col < 0) continue;
      var value = record[key];
      row[col] = value === undefined || value === null ? '' : value;
    }
    rows.push(row);
  }
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, header.length).setValues(rows);
}

function moveLegacy(book) {
  var legacy = sheetByName(book, RESULTS);
  if (!legacy || legacy.getLastRow() < 2) return;

  book.sessionList = null;
  book.owners = null;
  book.sheets = null;
  loadSessions(book, true);
  var lastRow = legacy.getLastRow();
  var lastCol = legacy.getLastColumn();
  if (lastCol < 1) return;
  var values = legacy.getRange(1, 1, lastRow, lastCol).getValues();
  var index = Object.create(null);
  for (var c = 0; c < values[0].length; c++) {
    var columnName = text(values[0][c]);
    if (columnName) index[columnName] = c;
  }
  if (index.id === undefined) return;

  var groups = [];
  var grouped = Object.create(null);
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var id = text(row[index.id]);
    if (!id) continue;
    var sessionId = index.examSessionId === undefined ? '' : text(row[index.examSessionId]);
    var sessionName = index.examSessionName === undefined ? '' : text(row[index.examSessionName]);
    var match = (sessionId && book.byId[sessionId]) || (sessionName && book.byName[sessionName]) || null;
    if (!match || !match.name) continue;
    var title = resolveSession(book, match.name, match.id).title;
    if (!title || title === RESULTS) continue;
    if (!grouped[title]) {
      grouped[title] = { title: title, items: [] };
      groups.push(grouped[title]);
    }
    grouped[title].items.push({ id: id, row: row });
  }
  if (!groups.length) return;

  var moved = Object.create(null);
  for (var g = 0; g < groups.length; g++) {
    var pack = ensureResult(book, groups[g].title);
    if (pack.sheet.getSheetId() === legacy.getSheetId()) continue;
    var have = Object.create(null);
    var idCol = pack.header.indexOf('id');
    var targetLast = pack.sheet.getLastRow();
    if (idCol >= 0 && targetLast >= 2) {
      var ids = pack.sheet.getRange(2, idCol + 1, targetLast - 1, 1).getValues();
      for (var n = 0; n < ids.length; n++) {
        var existingId = text(ids[n][0]);
        if (existingId) have[existingId] = true;
      }
    }
    var batch = [];
    var items = groups[g].items;
    for (var r = 0; r < items.length; r++) {
      if (!have[items[r].id]) {
        var record = {};
        for (var h = 0; h < RESULT_HEADERS.length; h++) {
          var key = RESULT_HEADERS[h];
          record[key] = index[key] === undefined ? '' : items[r].row[index[key]];
        }
        batch.push(record);
        have[items[r].id] = true;
      }
      moved[items[r].id] = true;
    }
    appendRecords(pack.sheet, pack.header, batch);
  }

  var kept = [];
  for (var k = 1; k < values.length; k++) {
    var keptId = text(values[k][index.id]);
    if (keptId && moved[keptId]) continue;
    kept.push(values[k]);
  }
  var removed = values.length - 1 - kept.length;
  if (!removed) return;
  if (kept.length) legacy.getRange(2, 1, kept.length, lastCol).setValues(kept);
  legacy.getRange(2 + kept.length, 1, removed, lastCol).clearContent();
}

function migrateLegacy(book) {
  if (scriptCacheGet('legacy-migrated-v1')) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return;
  try {
    moveLegacy(book);
    scriptCachePut('legacy-migrated-v1', true);
  } finally {
    lock.releaseLock();
  }
}

function readResults(book, sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  if (!book.zone) book.zone = book.ss.getSpreadsheetTimeZone();

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var header = headerRow.map(text);
  var skip = header.indexOf('attemptData');
  var height = lastRow - 1;
  var rows = [];
  if (skip < 0) {
    rows = sheet.getRange(2, 1, height, lastCol).getValues();
  } else {
    var left = skip > 0 ? sheet.getRange(2, 1, height, skip).getValues() : null;
    var rightWidth = lastCol - skip - 1;
    var right = rightWidth > 0 ? sheet.getRange(2, skip + 2, height, rightWidth).getValues() : null;
    for (var r = 0; r < height; r++) {
      var line = left ? left[r].slice() : [];
      line.push('');
      if (right) {
        var extra = right[r];
        for (var c = 0; c < extra.length; c++) line.push(extra[c]);
      }
      rows.push(line);
    }
  }

  var col = Object.create(null);
  for (var i = 0; i < header.length; i++) {
    if (header[i]) col[header[i]] = i;
  }
  function cell(row, name) {
    return col[name] === undefined ? '' : row[col[name]];
  }
  function instant(value) {
    if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
      return value.toISOString();
    }
    return text(value);
  }
  var out = [];
  for (var rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    var row = rows[rowIndex];
    var id = text(cell(row, 'id'));
    if (!id) continue;
    var dateOfBirth = cell(row, 'dateOfBirth');
    out.push({
      id: id,
      fullName: text(cell(row, 'fullName')),
      candidateNumber: text(cell(row, 'candidateNumber')),
      rankId: text(cell(row, 'rankId')),
      paperName: text(cell(row, 'paperName')),
      score: Number(cell(row, 'score')),
      correctCount: Number(cell(row, 'correctCount')),
      totalQuestions: Number(cell(row, 'totalQuestions')),
      startedAt: instant(cell(row, 'startedAt')),
      submittedAt: instant(cell(row, 'submittedAt')),
      durationMs: Number(cell(row, 'durationMs')),
      club: text(cell(row, 'club')),
      dojo: text(cell(row, 'dojo')),
      dateOfBirth:
        Object.prototype.toString.call(dateOfBirth) === '[object Date]' && !isNaN(dateOfBirth.getTime())
          ? Utilities.formatDate(dateOfBirth, book.zone, 'yyyy-MM-dd')
          : text(dateOfBirth),
      coach: text(cell(row, 'coach')),
      outcome: text(cell(row, 'outcome')) === 'exited' ? 'exited' : 'submitted',
      exitedAt: text(cell(row, 'exitedAt')),
      examSessionId: text(cell(row, 'examSessionId')),
      examSessionName: text(cell(row, 'examSessionName')),
    });
  }
  return out;
}

function normalize(body) {
  if (!body || typeof body !== 'object') return null;
  function numberOrNull(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    if (typeof value === 'string' && text(value) !== '' && isFinite(Number(value))) return Number(value);
    return null;
  }
  var id = text(body.id);
  var fullName = text(body.fullName);
  var rankId = text(body.rankId);
  var paperName = text(body.paperName);
  var startedAt = text(body.startedAt);
  var submittedAt = text(body.submittedAt);
  var score = numberOrNull(body.score);
  var correctCount = numberOrNull(body.correctCount);
  var totalQuestions = numberOrNull(body.totalQuestions);
  var durationMs = numberOrNull(body.durationMs);

  if (!id || !fullName || !rankId || !paperName || !startedAt || !submittedAt) return null;
  if (score === null || correctCount === null || totalQuestions === null || durationMs === null) return null;
  var outcome = text(body.outcome) === 'exited' ? 'exited' : 'submitted';
  return {
    id: id,
    fullName: fullName,
    candidateNumber: text(body.candidateNumber),
    rankId: rankId,
    paperName: paperName,
    score: score,
    correctCount: correctCount,
    totalQuestions: totalQuestions,
    startedAt: startedAt,
    submittedAt: submittedAt,
    durationMs: durationMs,
    club: text(body.club),
    dojo: text(body.dojo),
    dateOfBirth: text(body.dateOfBirth),
    coach: text(body.coach),
    outcome: outcome,
    exitedAt: outcome === 'exited' ? text(body.exitedAt) : '',
    examSessionId: text(body.examSessionId),
    examSessionName: text(body.examSessionName),
    attemptData: text(body.attemptData),
  };
}

function attemptData(book, id) {
  var sheets = resultSheets(book);
  for (var i = 0; i < sheets.length; i++) {
    var header = headerNames(book, sheets[i]);
    if (header.indexOf('attemptData') < 0) continue;
    var row = findRow(sheets[i], header, id);
    if (!row) continue;
    return text(sheets[i].getRange(row, header.indexOf('attemptData') + 1).getValue());
  }
  return null;
}

function columnIndex(header, name) {
  for (var i = 0; i < header.length; i++) {
    if (text(header[i]).toUpperCase() === name.toUpperCase()) return i;
  }
  return -1;
}

function scriptCacheGet(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function scriptCachePut(key, value) {
  try {
    var raw = JSON.stringify(value);
    if (raw.length > 90000) return;
    CacheService.getScriptCache().put(key, raw, 60);
  } catch (error) {}
}

function sessionCatalog(book) {
  var cached = scriptCacheGet('exam-sessions-v1');
  if (cached) return cached;
  if (!book) book = openBook();
  var sheet = sheetByName(book, SESSIONS);
  var list = [];
  if (sheet) {
    var values = sheet.getDataRange().getValues();
    var header = values.length ? values[0].map(text) : [];
    var idCol = header.indexOf('id');
    var nameCol = header.indexOf('name');
    var statusCol = header.indexOf('status');
    var createdCol = header.indexOf('createdAt');
    var rosterCol = header.indexOf('rosterSheet');
    for (var i = 1; i < values.length; i++) {
      var id = idCol >= 0 ? text(values[i][idCol]) : '';
      if (!id) continue;
      list.push({
        id: id,
        name: nameCol >= 0 ? text(values[i][nameCol]) : '',
        status:
          statusCol >= 0 &&
          (values[i][statusCol] === true || String(values[i][statusCol]).toUpperCase() === 'TRUE'),
        createdAt: createdCol >= 0 ? text(values[i][createdCol]) : '',
        rosterSheet: rosterCol >= 0 ? text(values[i][rosterCol]) : '',
      });
    }
  }
  scriptCachePut('exam-sessions-v1', list);
  return list;
}

function beltCatalog(book) {
  var cached = scriptCacheGet('belt-map-v1');
  if (cached) return cached;
  if (!book) book = openBook();
  var catalog = { map: {}, bad: {} };
  var sheet = sheetByName(book, BELT_MAP);
  var values = sheet ? sheet.getDataRange().getValues() : [];
  var header = values.length ? values[0].map(text) : [];
  var rankCol = header.indexOf('rankId');
  var capCol = header.indexOf('capDai');
  if (rankCol >= 0 && capCol >= 0) {
    for (var i = 1; i < values.length; i++) {
      var cap = text(values[i][capCol]);
      var rankId = text(values[i][rankCol]);
      if (!cap || !rankId) continue;
      if (catalog.map[cap] && catalog.map[cap] !== rankId) {
        catalog.bad[cap] = true;
        continue;
      }
      catalog.map[cap] = rankId;
    }
  }
  scriptCachePut('belt-map-v1', catalog);
  return catalog;
}

function rosterCatalog(book, sheetName) {
  var key = 'roster-v1:' + sheetName;
  var cached = scriptCacheGet(key);
  if (cached) return cached;
  if (!book) book = openBook();
  var sheet = sheetByName(book, sheetName);
  if (!sheet) return null;
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return { error: 'empty' };
  var header = values[0].map(text);
  var sbdCol = columnIndex(header, 'SỐ BÁO DANH');
  var nameCol = columnIndex(header, 'HỌ TÊN');
  var clubCol = columnIndex(header, 'CÂU LẠC BỘ');
  var addressCol = columnIndex(header, 'ĐỊA CHỈ');
  var yearCol = columnIndex(header, 'NĂM SINH');
  var genderCol = columnIndex(header, 'GIỚI TÍNH');
  var beltCol = columnIndex(header, 'CẤP ĐAI HIỆN TẠI');
  if (sbdCol < 0 || nameCol < 0 || beltCol < 0) return { error: 'columns' };
  var rows = {};
  var dups = {};
  for (var i = 1; i < values.length; i++) {
    var number = text(values[i][sbdCol]);
    if (!number) continue;
    if (rows[number]) {
      dups[number] = true;
      continue;
    }
    rows[number] = {
      fullName: text(values[i][nameCol]),
      club: clubCol >= 0 ? text(values[i][clubCol]) : '',
      address: addressCol >= 0 ? text(values[i][addressCol]) : '',
      birthYear: yearCol >= 0 ? text(values[i][yearCol]) : '',
      gender: genderCol >= 0 ? text(values[i][genderCol]) : '',
      capDai: text(values[i][beltCol]),
    };
  }
  var catalog = { rows: rows, dups: dups };
  scriptCachePut(key, catalog);
  return catalog;
}

function rankForCap(book, capDai) {
  var sheet = sheetByName(book, BELT_MAP);
  if (!sheet || sheet.getLastRow() < 2) return '';
  var header = headerNames(book, sheet);
  var rankCol = header.indexOf('rankId');
  var capCol = header.indexOf('capDai');
  if (rankCol < 0 || capCol < 0) return '';
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, header.length).getValues();
  var found = '';
  for (var i = 0; i < values.length; i++) {
    if (text(values[i][capCol]) !== capDai) continue;
    var rankId = text(values[i][rankCol]);
    if (!rankId) continue;
    if (found && found !== rankId) return null;
    found = rankId;
  }
  return found;
}

function findSession(sessions, sessionId) {
  for (var i = 0; i < sessions.length; i++) {
    if (sessions[i].id === sessionId) return sessions[i];
  }
  return null;
}

function lookupCandidate(book, sessionId, candidateNumber) {
  if (!sessionId) return { ok: false, error: 'Thiếu kỳ thi.' };
  if (!candidateNumber) return { ok: false, error: 'Thiếu số báo danh.' };
  var sessions = scriptCacheGet('exam-sessions-v1');
  var session = sessions ? findSession(sessions, sessionId) : null;
  var roster = session && session.rosterSheet ? scriptCacheGet('roster-v1:' + session.rosterSheet) : null;
  var belts = scriptCacheGet('belt-map-v1');
  if (!sessions || (session && session.rosterSheet && !roster) || !belts) {
    if (!book) book = openBook();
    if (!sessions) {
      sessions = sessionCatalog(book);
      session = findSession(sessions, sessionId);
      roster = session && session.rosterSheet ? scriptCacheGet('roster-v1:' + session.rosterSheet) : null;
    }
  }
  if (!session) return { ok: false, error: 'Không tìm thấy kỳ thi.' };
  if (!session.status) return { ok: false, error: 'Kỳ thi chưa mở.' };
  if (!session.rosterSheet) return { ok: false, error: 'Kỳ thi chưa có danh sách thí sinh.' };
  if (!roster) {
    if (!book) book = openBook();
    roster = rosterCatalog(book, session.rosterSheet);
  }
  if (!belts) {
    if (!book) book = openBook();
    belts = beltCatalog(book);
  }

  if (!roster || roster.error === 'empty') {
    return { ok: false, error: 'Không tìm thấy danh sách thí sinh của kỳ thi.' };
  }
  if (roster.error === 'columns') {
    return { ok: false, error: 'Danh sách thí sinh thiếu cột số báo danh, họ tên hoặc cấp đai.' };
  }
  if (roster.dups[candidateNumber]) return { ok: false, error: 'Số báo danh bị trùng trong kỳ thi này.' };
  var row = roster.rows[candidateNumber];
  if (!row) return { ok: false, error: 'Không tìm thấy số báo danh trong kỳ thi này.' };

  if (belts.bad[row.capDai]) return { ok: false, error: 'Cấp đai đang map tới nhiều rankId.' };
  var rankId = belts.map[row.capDai] || '';
  if (!rankId) return { ok: false, error: 'Cấp đai chưa có trong belt_rank_map.' };

  return {
    ok: true,
    candidate: {
      examSessionId: session.id,
      examSessionName: session.name,
      candidateNumber: candidateNumber,
      fullName: row.fullName,
      club: row.club,
      address: row.address,
      birthYear: row.birthYear,
      gender: row.gender,
      capDai: row.capDai,
      rankId: rankId,
    },
  };
}

function doGet(e) {
  try {
    var params = e && e.parameter ? e.parameter : {};
    var action = text(params.action);
    if (action === 'getExamSessions') {
      return respond({ ok: true, examSessions: sessionCatalog(null) }, e);
    }
    if (action === 'lookupCandidate') {
      return respond(
        lookupCandidate(null, text(params.examSessionId), text(params.candidateNumber)),
        e
      );
    }
    if (action === 'getAttemptData') {
      var id = text(params.id);
      if (!id) return respond({ ok: false, error: 'Thiếu id bài thi.' }, e);
      var data = attemptData(openBook(), id);
      if (data === null) return respond({ ok: false, error: 'Không tìm thấy bài thi.' }, e);
      return respond({ ok: true, attemptData: data }, e);
    }

    var book = openBook();
    migrateLegacy(book);
    var from = text(params.from);
    var to = text(params.to);
    var merged = [];
    var seen = Object.create(null);
    var sheets = resultSheets(book);
    for (var s = 0; s < sheets.length; s++) {
      var rows = readResults(book, sheets[s]);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (!row.id || seen[row.id]) continue;
        seen[row.id] = true;
        if (from && row.submittedAt < from) continue;
        if (to && row.submittedAt >= to) continue;
        merged.push(row);
      }
    }
    return respond({ ok: true, results: merged }, e);
  } catch (error) {
    return respond({ ok: false, error: String(error) }, e);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var body = null;
    if (e && e.parameter && e.parameter.payload) body = JSON.parse(e.parameter.payload);
    else if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
    var record = normalize(body);
    if (!record) return respond({ ok: false, error: 'Dữ liệu không hợp lệ.' });

    var book = openBook();
    var sheets = resultSheets(book);
    for (var i = 0; i < sheets.length; i++) {
      if (findRow(sheets[i], headerNames(book, sheets[i]), record.id)) {
        return respond({ ok: true, duplicate: true });
      }
    }

    loadSessions(book, true);
    var match =
      (record.examSessionId && book.byId[record.examSessionId]) ||
      (record.examSessionName && book.byName[record.examSessionName]) ||
      null;
    var targetName = match && match.name ? resolveSession(book, match.name, match.id).title : '';
    if (!targetName) {
      var loose = sheetTitle(record.examSessionName);
      var byIdName = sheetTitle(record.examSessionId);
      if (loose && loose !== RESULTS && loose !== SESSIONS) targetName = loose;
      else if (!record.examSessionId && !record.examSessionName) targetName = RESULTS;
      else targetName = byIdName && byIdName !== RESULTS && byIdName !== SESSIONS ? byIdName : RESULTS;
    }
    var pack = ensureResult(book, targetName);
    appendRecords(pack.sheet, pack.header, [record]);
    return respond({ ok: true, duplicate: false });
  } catch (error) {
    return respond({ ok: false, error: String(error) });
  } finally {
    lock.releaseLock();
  }
}

function onOpen() {
  try {
    syncExamResultColumns();
  } catch (error) {
    // Không chặn khi mở spreadsheet.
  }

  try {
    var ui = SpreadsheetApp.getUi();
    ui.createMenu('Kỳ thi')
      .addItem('Tạo kỳ thi mới', 'createExamSession')
      .addToUi();

    ui.createMenu('Tiện ích SBD')
      .addItem('Tạo SBD cho sheet hiện tại (từ 001)', 'taoSBDChoSheetHienTai')
      .addItem('Tạo SBD liên tục cho tất cả sheet', 'taoSBDChoTatCaSheet')
      .addToUi();
  } catch (error) {
    // Menu chỉ hiện khi mở spreadsheet.
  }
}

function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== SESSIONS) return;
  var rowIndex = e.range.getRow();
  if (rowIndex <= 1) return;

  var width = Math.max(sheet.getLastColumn(), 1);
  var header = sheet.getRange(1, 1, 1, width).getValues()[0].map(text);
  var nameCol = header.indexOf('name');
  var idCol = header.indexOf('id');
  if (e.range.getColumn() !== nameCol + 1 || idCol < 0) return;

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (lockError) {
    return;
  }
  try {
    var row = sheet.getRange(rowIndex, 1, 1, header.length).getValues()[0];
    var sessionId = text(row[idCol]);
    if (!sessionId) {
      var lastRow = sheet.getLastRow();
      var idValues = lastRow >= 2 ? sheet.getRange(2, idCol + 1, lastRow - 1, 1).getValues() : [];
      var ids = [];
      for (var i = 0; i < idValues.length; i++) ids.push(idValues[i][0]);
      sessionId = nextSessionId(ids);
      sheet.getRange(rowIndex, idCol + 1).setValue(sessionId);
      var statusCol = header.indexOf('status');
      if (statusCol >= 0 && row[statusCol] === '') {
        var statusCell = sheet.getRange(rowIndex, statusCol + 1);
        statusCell.setValue(false);
        statusCell.insertCheckboxes();
      }
      var createdCol = header.indexOf('createdAt');
      if (createdCol >= 0 && row[createdCol] === '') {
        sheet.getRange(rowIndex, createdCol + 1).setValue(new Date());
      }
    }

    var newName = text(row[nameCol]);
    var oldName = e.oldValue === undefined || e.oldValue === null ? '' : text(e.oldValue);
    if (!newName || !sessionId) return;
    var book = openBook();
    adoptSession(book, oldName, newName, sessionId);
    try {
      moveLegacy(book);
    } catch (migrateError) {
      // Sheet kỳ thi đã được tạo. Dòng cũ chuyển ở lần mở sau nếu lần này lỗi.
    }
  } finally {
    lock.releaseLock();
  }
}

function syncExamResultColumns() {
  var book = openBook();
  var list = loadSessions(book, true, true);
  var legacy = sheetByName(book, RESULTS);
  if (legacy) ensureResult(book, RESULTS);
  for (var i = 0; i < list.length; i++) {
    if (!list[i].name) continue;
    var title = resolveSession(book, list[i].name, list[i].id).title;
    if (title) ensureResult(book, title);
  }
  migrateLegacy(book);
}

function createExamSession() {
  var ui = SpreadsheetApp.getUi();
  var response = ui.prompt('Tạo kỳ thi', 'Nhập tên kỳ thi:', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() !== ui.Button.OK) return;
  var name = text(response.getResponseText());
  if (!name) {
    ui.alert('Tên kỳ thi không được để trống.');
    return;
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var sessionId = '';
  var sheetName = '';
  try {
    var book = openBook();
    var list = loadSessions(book, true, true);
    var sheet = book.sessionSheet;
    var header = headerNames(book, sheet);
    var idCol = header.indexOf('id');
    var nameCol = header.indexOf('name');
    if (idCol < 0 || nameCol < 0) throw new Error('Sheet exam_sessions thiếu cột id hoặc name.');

    var ids = [];
    for (var i = 0; i < list.length; i++) ids.push(list[i].id);
    sessionId = nextSessionId(ids);
    var statusCol = header.indexOf('status');
    var createdCol = header.indexOf('createdAt');
    var row = [];
    for (var c = 0; c < header.length; c++) row.push('');
    row[idCol] = sessionId;
    row[nameCol] = name;
    if (statusCol >= 0) row[statusCol] = false;
    if (createdCol >= 0) row[createdCol] = new Date();
    var targetRow = book.sessionHeight + 2;
    sheet.getRange(targetRow, 1, 1, header.length).setValues([row]);
    if (statusCol >= 0) sheet.getRange(targetRow, statusCol + 1).insertCheckboxes();
    try {
      sheet.setActiveRange(sheet.getRange(targetRow, nameCol + 1));
    } catch (focusError) {
      // Bỏ qua khi hàm chạy không gắn với cửa sổ spreadsheet.
    }

    book.sessionList = null;
    book.owners = null;
    var resultSheet = adoptSession(book, '', name, sessionId);
    sheetName = resultSheet ? resultSheet.getName() : '';
  } finally {
    lock.releaseLock();
  }

  ui.alert('Đã tạo kỳ thi "' + name + '" (' + sessionId + ').\nSheet kết quả: ' + sheetName);
}

// ==========================================
// TIỆN ÍCH TẠO SỐ BÁO DANH (SBD)
// ==========================================

function nhapSoQuyetDinh() {
  var ui = SpreadsheetApp.getUi();
  var response = ui.prompt(
    'Tạo Số Báo Danh',
    'Nhập số quyết định (ví dụ: 19):',
    ui.ButtonSet.OK_CANCEL
  );

  if (response.getSelectedButton() !== ui.Button.OK) {
    return null;
  }

  var soQD = text(response.getResponseText());
  if (!soQD) {
    ui.alert('Bạn chưa nhập số quyết định!');
    return null;
  }
  return soQD;
}

function dienSBDChoSheet(sheet, soQD, soBatDau, boQuaNeuThieuCot) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return { nextNum: soBatDau, updated: false };

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var sbdColIndex = headers.findIndex(function(h) {
    return text(h).toUpperCase() === 'SỐ BÁO DANH';
  }) + 1;
  var hoTenColIndex = headers.findIndex(function(h) {
    return text(h).toUpperCase() === 'HỌ TÊN';
  }) + 1;

  if (sbdColIndex === 0) {
    if (boQuaNeuThieuCot) {
      return { nextNum: soBatDau, updated: false };
    }
    throw new Error('Không tìm thấy cột "SỐ BÁO DANH" trên sheet "' + sheet.getName() + '".');
  }

  var checkCol = hoTenColIndex > 0 ? hoTenColIndex : 1;
  var checkValues = sheet.getRange(2, checkCol, lastRow - 1, 1).getValues();

  var currentNum = soBatDau;
  var sbdOutput = [];
  var count = 0;

  for (var i = 0; i < checkValues.length; i++) {
    var hasData = text(checkValues[i][0]) !== '';
    if (hasData) {
      var sttFormatted = String(currentNum).padStart(3, '0');
      sbdOutput.push(['PQQ' + soQD + sttFormatted]);
      currentNum++;
      count++;
    } else {
      sbdOutput.push(['']);
    }
  }

  var targetRange = sheet.getRange(2, sbdColIndex, sbdOutput.length, 1);
  targetRange.setNumberFormat('@');
  targetRange.setValues(sbdOutput);

  return { nextNum: currentNum, updated: count > 0 };
}

function taoSBDChoSheetHienTai() {
  var soQD = nhapSoQuyetDinh();
  if (!soQD) return;

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  try {
    var result = dienSBDChoSheet(sheet, soQD, 1, false);
    SpreadsheetApp.getUi().alert(
      'Đã tạo xong ' + (result.nextNum - 1) + ' số báo danh cho sheet "' + sheet.getName() + '" (từ PQQ' + soQD + '001).'
    );
  } catch (e) {
    SpreadsheetApp.getUi().alert('Lỗi: ' + e.message);
  }
}

function taoSBDChoTatCaSheet() {
  var soQD = nhapSoQuyetDinh();
  if (!soQD) return;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var currentNum = 1;
  var updatedSheets = 0;

  try {
    for (var i = 0; i < sheets.length; i++) {
      var sheet = sheets[i];
      var name = sheet.getName();
      if (name === RESULTS || name === SESSIONS) continue;

      var result = dienSBDChoSheet(sheet, soQD, currentNum, true);
      if (result.updated) {
        currentNum = result.nextNum;
        updatedSheets++;
      }
    }
    SpreadsheetApp.getUi().alert(
      'Đã tạo xong tổng cộng ' + (currentNum - 1) + ' số báo danh liên tục cho ' + updatedSheets + ' sheet.'
    );
  } catch (e) {
    SpreadsheetApp.getUi().alert('Lỗi: ' + e.message);
  }
}
