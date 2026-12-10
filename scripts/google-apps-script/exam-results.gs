/**
 * Gắn cả file này vào Google Spreadsheet, rồi deploy Web App:
 * Execute as: Me. Who has access: Anyone.
 * Dán URL /exec vào NEXT_PUBLIC_EXAM_RESULTS_URL.
 * Sau khi sửa: Deploy > Manage deployments > Edit > New version > Deploy.
 *
 * Phần quy tắc phía dưới khớp scripts/lib/exam-sheet-rules.mjs.
 * Cache danh sách kỳ thi và võ sinh: 4 giờ, mỗi kỳ một chỉ mục.
 * Kết quả thi không được cache.
 */

const ROSTER_COLUMNS = {
  candidateNumber: 'SỐ BÁO DANH',
  fullName: 'HỌ TÊN',
  club: 'CÂU LẠC BỘ',
  address: 'ĐỊA CHỈ',
  birthYear: 'NĂM SINH',
  gender: 'GIỚI TÍNH',
  capDai: 'CẤP ĐAI HIỆN TẠI',
};

const RESULT_SUMMARY_FIELDS = [
  'id',
  'examSessionId',
  'examSessionName',
  'mode',
  'candidateNumber',
  'fullName',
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
];

function text(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function columnIndex(header, name) {
  var wanted = text(name).toUpperCase();
  if (!wanted) return -1;
  for (var i = 0; i < header.length; i++) {
    if (text(header[i]).toUpperCase() === wanted) return i;
  }
  return -1;
}

function splitSbd(value) {
  var match = /^PQQ(.*?)(\d{3})$/.exec(text(value));
  if (!match) return null;
  return { prefix: 'PQQ' + match[1], sequence: Number(match[2]) };
}

function decisionPrefix(decisionNumber) {
  var value = text(decisionNumber);
  if (!value) return '';
  if (value.toUpperCase().indexOf('PQQ') === 0) return 'PQQ' + value.slice(3);
  return 'PQQ' + value;
}

function formatSeq(sequence) {
  return ('000' + sequence).slice(-3);
}

function sharedPrefix(numbers) {
  var prefix = null;
  var max = 0;
  for (var i = 0; i < numbers.length; i++) {
    var parts = splitSbd(numbers[i]);
    if (!parts) continue;
    if (prefix === null) prefix = parts.prefix;
    else if (prefix !== parts.prefix) return null;
    if (parts.sequence > max) max = parts.sequence;
  }
  if (prefix === null) return null;
  return { prefix: prefix, max: max };
}

function emptyImport(total, structureError, needsDecisionNumber) {
  return {
    ready: false,
    structureError: structureError || '',
    needsDecisionNumber: needsDecisionNumber === true,
    records: [],
    errors: [],
    stats: { total: total || 0, added: 0, updated: 0, failed: 0 },
  };
}

function planCandidateImport(input) {
  var header = input.header || [];
  var sourceRows = input.rows || [];
  var sessionId = text(input.sessionId);
  var belts = input.belts || { map: {}, bad: {} };
  var allowGenerate = input.allowGenerate !== false;
  var columns = {};
  var fields = Object.keys(ROSTER_COLUMNS);
  for (var c = 0; c < fields.length; c++) {
    columns[fields[c]] = columnIndex(header, ROSTER_COLUMNS[fields[c]]);
  }
  if (columns.fullName < 0 || columns.capDai < 0) {
    return emptyImport(0, 'Sheet tạm thiếu cột HỌ TÊN hoặc CẤP ĐAI HIỆN TẠI.');
  }

  var parsed = [];
  for (var r = 0; r < sourceRows.length; r++) {
    var source = sourceRows[r] || [];
    var item = { row: r + 2 };
    var any = false;
    for (var f = 0; f < fields.length; f++) {
      var key = fields[f];
      var raw = columns[key] >= 0 ? text(source[columns[key]]) : '';
      item[key] = raw;
      if (raw) any = true;
    }
    if (any) parsed.push(item);
  }

  var counts = {};
  for (var p = 0; p < parsed.length; p++) {
    if (!parsed[p].candidateNumber) continue;
    counts[parsed[p].candidateNumber] = (counts[parsed[p].candidateNumber] || 0) + 1;
  }

  var existing = {};
  var existingNumbers = input.existingNumbers || [];
  for (var e = 0; e < existingNumbers.length; e++) {
    var known = text(existingNumbers[e]);
    if (known) existing[known] = true;
  }

  var errors = [];
  var accepted = [];
  for (var i = 0; i < parsed.length; i++) {
    var row = parsed[i];
    if (row.candidateNumber && counts[row.candidateNumber] > 1) {
      errors.push({ row: row.row, message: 'Số báo danh trùng trong file.' });
      continue;
    }
    if (!row.fullName) {
      errors.push({ row: row.row, message: 'Thiếu họ tên.' });
      continue;
    }
    if (!row.capDai) {
      errors.push({ row: row.row, message: 'Thiếu cấp đai.' });
      continue;
    }
    if (belts.bad && belts.bad[row.capDai]) {
      errors.push({ row: row.row, message: 'Cấp đai đang map tới nhiều rankId.' });
      continue;
    }
    var rankId = belts.map ? text(belts.map[row.capDai]) : '';
    if (!rankId) {
      errors.push({ row: row.row, message: 'Cấp đai chưa có trong belt_rank_map.' });
      continue;
    }
    accepted.push({
      row: row.row,
      candidateNumber: row.candidateNumber,
      fullName: row.fullName,
      club: row.club,
      address: row.address,
      birthYear: row.birthYear,
      gender: row.gender,
      capDai: row.capDai,
      rankId: rankId,
    });
  }

  var needsNumber = [];
  for (var n = 0; n < accepted.length; n++) {
    if (!accepted[n].candidateNumber) needsNumber.push(accepted[n]);
  }

  var explicitNumbers = [];
  for (var a = 0; a < accepted.length; a++) {
    if (accepted[a].candidateNumber) explicitNumbers.push(accepted[a].candidateNumber);
  }
  var existingSeries = sharedPrefix(existingNumbers);
  var series = existingSeries || sharedPrefix(explicitNumbers);
  var prefix = series ? series.prefix : decisionPrefix(input.decisionNumber);
  if (allowGenerate && needsNumber.length && !prefix) {
    return emptyImport(parsed.length, '', true);
  }
  if (!allowGenerate) {
    for (var g = 0; g < needsNumber.length; g++) {
      errors.push({ row: needsNumber[g].row, message: 'Thiếu số báo danh.' });
    }
    accepted = accepted.filter(function (item) {
      return item.candidateNumber;
    });
  }

  var used = {};
  for (var u = 0; u < existingNumbers.length; u++) {
    var have = text(existingNumbers[u]);
    if (have) used[have] = true;
  }
  for (var s = 0; s < accepted.length; s++) {
    if (accepted[s].candidateNumber) used[accepted[s].candidateNumber] = true;
  }
  var next = existingSeries ? existingSeries.max + 1 : 1;
  var records = [];
  if (allowGenerate) {
    for (var m = 0; m < needsNumber.length; m++) {
      while (next <= 999 && used[prefix + formatSeq(next)]) next += 1;
      if (next > 999) {
        errors.push({ row: needsNumber[m].row, message: 'Hết số báo danh trong đầu số này.' });
        continue;
      }
      var generated = prefix + formatSeq(next);
      used[generated] = true;
      next += 1;
      needsNumber[m].candidateNumber = generated;
    }
  }

  var added = 0;
  var updated = 0;
  for (var w = 0; w < accepted.length; w++) {
    var item = accepted[w];
    if (!item.candidateNumber) continue;
    var action = existing[item.candidateNumber] ? 'update' : 'insert';
    if (action === 'update') updated += 1;
    else added += 1;
    records.push({
      row: item.row,
      action: action,
      candidate: {
        examSessionId: sessionId,
        candidateNumber: item.candidateNumber,
        fullName: item.fullName,
        club: item.club,
        address: item.address,
        birthYear: item.birthYear,
        gender: item.gender,
        capDai: item.capDai,
        rankId: item.rankId,
      },
    });
  }

  return {
    ready: true,
    structureError: '',
    needsDecisionNumber: false,
    records: records,
    errors: errors,
    stats: {
      total: parsed.length,
      added: added,
      updated: updated,
      failed: errors.length,
    },
  };
}

function normalizeResultRecord(body) {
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
  var examSessionId = text(body.examSessionId);
  var modeText = text(body.mode);
  var mode = modeText === 'practice' || modeText === 'official' ? modeText : examSessionId ? 'official' : 'practice';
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
    examSessionId: examSessionId,
    examSessionName: text(body.examSessionName),
    mode: mode,
    attemptData: text(body.attemptData),
  };
}

var CACHE_KEY_BYTES = 90000;

function normalizeSbd(value) {
  return text(value).toUpperCase();
}

function candidateShardTail(number) {
  var value = normalizeSbd(number);
  if (value.length >= 2) return value.slice(-2);
  return value || '_';
}

function buildCandidateShards(rows) {
  var shards = {};
  var counts = {};
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var sessionId = text(row.examSessionId);
    var number = normalizeSbd(row.candidateNumber);
    if (!sessionId || !number) continue;
    counts[sessionId] = (counts[sessionId] || 0) + 1;
    if (!shards[sessionId]) shards[sessionId] = {};
    var tail = candidateShardTail(number);
    if (!shards[sessionId][tail]) shards[sessionId][tail] = { rows: {}, dups: {} };
    var shard = shards[sessionId][tail];
    if (shard.rows[number]) {
      shard.dups[number] = true;
      continue;
    }
    shard.rows[number] = [
      text(row.fullName),
      text(row.club),
      text(row.address),
      text(row.birthYear),
      text(row.gender),
      text(row.capDai),
      text(row.rankId),
    ];
  }
  return { counts: counts, shards: shards };
}

function lookupCandidateShard(built, sessionId, number) {
  var session = built.shards[text(sessionId)] || {};
  var key = normalizeSbd(number);
  var shard = session[candidateShardTail(key)];
  if (!shard || !shard.rows[key]) return null;
  if (shard.dups[key]) return { duplicate: true };
  var packed = shard.rows[key];
  return {
    duplicate: false,
    candidateNumber: key,
    fullName: packed[0],
    club: packed[1],
    address: packed[2],
    birthYear: packed[3],
    gender: packed[4],
    capDai: packed[5],
    rankId: packed[6],
  };
}

function planSessionCache(sessionShards, maxBytes) {
  var limit = maxBytes || CACHE_KEY_BYTES;
  var tails = {};
  var pieces = [];
  var names = Object.keys(sessionShards || {});
  for (var i = 0; i < names.length; i++) {
    var tail = names[i];
    var body = sessionShards[tail];
    var raw = JSON.stringify(body);
    if (raw.length <= limit) {
      tails[tail] = 'shard';
      pieces.push({ name: tail, body: body, bytes: raw.length, tooBig: false });
      continue;
    }
    tails[tail] = 'one';
    var numbers = Object.keys(body.rows || {});
    for (var n = 0; n < numbers.length; n++) {
      var number = numbers[n];
      var one = { rows: {}, dups: {} };
      one.rows[number] = body.rows[number];
      if (body.dups && body.dups[number]) one.dups[number] = true;
      var oneRaw = JSON.stringify(one);
      pieces.push({
        name: '1:' + number,
        body: one,
        bytes: oneRaw.length,
        tooBig: oneRaw.length > limit,
      });
    }
  }
  return { tails: tails, pieces: pieces };
}

function filterResultRows(rows, query) {
  var sessionId = text(query && query.examSessionId);
  var candidateNumber = text(query && query.candidateNumber);
  var from = text(query && query.from);
  var to = text(query && query.to);
  var out = [];
  var seen = {};
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var id = text(row.id);
    if (!id || seen[id]) continue;
    if (sessionId && text(row.examSessionId) !== sessionId) continue;
    if (candidateNumber && text(row.candidateNumber) !== candidateNumber) continue;
    var submittedAt = text(row.submittedAt);
    if (from && submittedAt < from) continue;
    if (to && submittedAt >= to) continue;
    seen[id] = true;
    out.push(row);
  }
  return out;
}

function toResultSummary(row) {
  var examSessionId = text(row.examSessionId);
  var modeText = text(row.mode);
  var mode = modeText === 'practice' || modeText === 'official' ? modeText : examSessionId ? 'official' : 'practice';
  var summary = { mode: mode };
  for (var i = 0; i < RESULT_SUMMARY_FIELDS.length; i++) {
    var key = RESULT_SUMMARY_FIELDS[i];
    if (key === 'mode') continue;
    summary[key] = row[key] === undefined || row[key] === null ? '' : row[key];
  }
  summary.outcome = summary.outcome === 'exited' ? 'exited' : 'submitted';
  return summary;
}

function mergeRows(existing, incoming, keyOf) {
  var seen = {};
  var rows = [];
  for (var i = 0; i < existing.length; i++) {
    var key = text(keyOf(existing[i]));
    if (!key || seen[key]) continue;
    seen[key] = true;
    rows.push(existing[i]);
  }
  var added = 0;
  var skipped = 0;
  for (var n = 0; n < incoming.length; n++) {
    var incomingKey = text(keyOf(incoming[n]));
    if (!incomingKey || seen[incomingKey]) {
      skipped += 1;
      continue;
    }
    seen[incomingKey] = true;
    rows.push(incoming[n]);
    added += 1;
  }
  return { rows: rows, added: added, skipped: skipped };
}

function hasStoredAttempt(ids, id) {
  var key = text(id);
  return !!(key && ids && ids[key]);
}

function resultIdentity(row) {
  return text(row.id);
}

function candidateIdentity(row) {
  return text(row.examSessionId) + '\0' + text(row.candidateNumber);
}
/**
 * Gắn file này cùng phần quy tắc phía trên vào Google Spreadsheet, rồi deploy Web App:
 * Execute as: Me
 * Who has access: Anyone
 * Dán URL /exec vào NEXT_PUBLIC_EXAM_RESULTS_URL.
 * Sau khi sửa: Deploy > Manage deployments > Edit > New version > Deploy.
 *
 * Bảng chuẩn:
 * - exam_sessions: id, name, status, createdAt. Cột rosterSheet cũ được giữ nếu đã có.
 * - candidates: mọi thí sinh, khóa examSessionId + candidateNumber.
 * - results: mọi bài thi thật, khóa id. Bài ôn luyện không ghi vào đây.
 *   attemptData nằm cuối và không đi theo listResults.
 * - belt_rank_map: capDai, rankId.
 * Sheet cũ (exam_results và sheet từng kỳ) không bị xóa. Menu Kỳ thi >
 * Chuyển dữ liệu cũ sang bảng chuẩn chỉ sao chép. Chạy lại thì bỏ qua dòng đã có.
 *
 * GET:
 * - getExamSessions: kỳ đang mở.
 * - lookupCandidate: một thí sinh trong đúng kỳ.
 * - hasAttempt: { stored: true | false }.
 * - listResults: tóm tắt, lọc examSessionId, candidateNumber và from/to. from tính vào, to không tính. Không gửi attemptData.
 * - getAttemptData: một ô attemptData.
 * POST lưu một bài vào results. Trùng id thì không ghi thêm.
 * CacheService chỉ nhớ kỳ thi, bảng đai và danh sách thí sinh trong 60 giây.
 * Kết quả không được cache. Ghi dùng LockService.
 */

var RESULTS = 'results';
var LEGACY_RESULTS = 'exam_results';
var SESSIONS = 'exam_sessions';
var CANDIDATES = 'candidates';
var BELT_MAP = 'belt_rank_map';
var IMPORT_REPORT = 'import_report';
var MIGRATION_REPORT = 'migration_report';

var SESSION_HEADERS = ['id', 'name', 'status', 'createdAt'];
var CANDIDATE_HEADERS = [
  'examSessionId',
  'candidateNumber',
  'fullName',
  'club',
  'address',
  'birthYear',
  'gender',
  'capDai',
  'rankId',
];
var RESULT_HEADERS = [
  'id',
  'examSessionId',
  'examSessionName',
  'mode',
  'candidateNumber',
  'fullName',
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
  'attemptData',
];

function respond(payload, e) {
  var callback = '';
  if (e && e.parameter) callback = text(e.parameter.cb) || text(e.parameter.callback);
  var json = JSON.stringify(payload);
  if (callback && /^[A-Za-z_][A-Za-z0-9_]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');').setMimeType(
      ContentService.MimeType.JAVASCRIPT
    );
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function isDate(value) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime());
}

function instant(value) {
  if (isDate(value)) return value.toISOString();
  return text(value);
}

function yearText(value, zone) {
  if (isDate(value)) return Utilities.formatDate(value, zone, 'yyyy');
  if (typeof value === 'number' && isFinite(value)) return String(Math.round(value));
  return text(value);
}

function isChecked(value) {
  return value === true || String(value).toUpperCase() === 'TRUE';
}

function isSystemSheet(name) {
  return (
    name === RESULTS ||
    name === LEGACY_RESULTS ||
    name === SESSIONS ||
    name === CANDIDATES ||
    name === BELT_MAP ||
    name === IMPORT_REPORT ||
    name === MIGRATION_REPORT
  );
}

function openBook() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Hãy gắn script vào một Google Spreadsheet.');
  return {
    ss: ss,
    found: {},
    headers: {},
    zone: ss.getSpreadsheetTimeZone(),
    sessionList: null,
    byId: {},
    byName: {},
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
  var present = {};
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

function ensureTable(book, name, headers) {
  var sheet = sheetByName(book, name);
  var created = false;
  if (!sheet) {
    sheet = book.ss.insertSheet(name);
    book.found[name] = sheet;
    created = true;
  }
  var header = ensureHeader(book, sheet, headers);
  if (created) {
    var textNames = [
      'candidateNumber',
      'birthYear',
      'attemptData',
      'startedAt',
      'submittedAt',
      'exitedAt',
      'dateOfBirth',
    ];
    for (var i = 0; i < textNames.length; i++) {
      var col = header.indexOf(textNames[i]);
      if (col < 0) continue;
      sheet.getRange(2, col + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    }
  }
  return { sheet: sheet, header: header };
}

function readTable(sheet, skipName) {
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var header = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(text);
  if (lastRow < 2) return { header: header, rows: [] };
  var skip = skipName ? header.indexOf(skipName) : -1;
  var height = lastRow - 1;
  if (skip < 0) return { header: header, rows: sheet.getRange(2, 1, height, lastCol).getValues() };

  var left = skip > 0 ? sheet.getRange(2, 1, height, skip).getValues() : null;
  var rightWidth = lastCol - skip - 1;
  var right = rightWidth > 0 ? sheet.getRange(2, skip + 2, height, rightWidth).getValues() : null;
  var rows = [];
  for (var r = 0; r < height; r++) {
    var line = left ? left[r].slice() : [];
    line.push('');
    if (right) {
      var extra = right[r];
      for (var c = 0; c < extra.length; c++) line.push(extra[c]);
    }
    rows.push(line);
  }
  return { header: header, rows: rows };
}

function indexMap(header) {
  var col = {};
  for (var i = 0; i < header.length; i++) {
    if (header[i] && col[header[i]] === undefined) col[header[i]] = i;
  }
  return col;
}

function pick(row, col, name) {
  return col[name] === undefined ? '' : row[col[name]];
}

function scriptCacheGet(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

var CACHE_TTL_SECONDS = 14400;

function cacheKeyLabel(key) {
  var value = text(key);
  var marker = ':1:';
  var at = value.indexOf(marker);
  if (at >= 0) return value.slice(0, at + marker.length) + '*';
  return value;
}

function cacheLog(event, fields) {
  try {
    var line = { cache: event };
    if (fields) {
      for (var key in fields) {
        if (Object.prototype.hasOwnProperty.call(fields, key)) line[key] = fields[key];
      }
    }
    console.log(JSON.stringify(line));
  } catch (error) {}
}

function scriptCachePut(key, value) {
  var raw = '';
  try {
    raw = JSON.stringify(value);
  } catch (error) {
    cacheLog('put-fail', { key: cacheKeyLabel(key), reason: 'stringify' });
    return false;
  }
  if (raw.length > CACHE_KEY_BYTES) {
    cacheLog('over-limit', { key: cacheKeyLabel(key), bytes: raw.length });
    return false;
  }
  try {
    CacheService.getScriptCache().put(key, raw, CACHE_TTL_SECONDS);
    return true;
  } catch (error) {
    cacheLog('put-fail', { key: cacheKeyLabel(key), bytes: raw.length });
    return false;
  }
}

function cacheVersion(name) {
  try {
    return PropertiesService.getScriptProperties().getProperty(name) || '0';
  } catch (error) {
    return '0';
  }
}

function bumpVersion(name) {
  try {
    var next = String(new Date().getTime()) + '-' + Math.floor(Math.random() * 1000);
    PropertiesService.getScriptProperties().setProperty(name, next);
    cacheLog('invalidate', { key: name, version: next });
  } catch (error) {
    cacheLog('invalidate-fail', { key: name });
  }
}

function candidateVersionName(sessionId) {
  return 'candVer:' + text(sessionId);
}

function bumpCandidateSession(sessionId) {
  var id = text(sessionId);
  if (!id) {
    cacheLog('invalidate-unknown', { sheet: CANDIDATES });
    return;
  }
  bumpVersion(candidateVersionName(id));
}

function fillCache(label, readHit, load) {
  var started = Date.now();
  var hit = readHit();
  if (hit !== null && hit !== undefined) {
    cacheLog('hit', { label: label, ms: Date.now() - started });
    return hit;
  }
  var lock = LockService.getScriptLock();
  var held = false;
  try {
    try {
      held = lock.tryLock(1500);
    } catch (error) {
      held = false;
    }
    var again = readHit();
    if (again !== null && again !== undefined) {
      cacheLog('hit', { label: label, ms: Date.now() - started, waited: true });
      return again;
    }
    if (!held) {
      for (var n = 0; n < 5; n++) {
        Utilities.sleep(300);
        var later = readHit();
        if (later !== null && later !== undefined) {
          cacheLog('hit', { label: label, ms: Date.now() - started, waited: true });
          return later;
        }
      }
    }
    var sheetStarted = Date.now();
    var loaded = load();
    cacheLog('miss', {
      label: label,
      ms: Date.now() - started,
      sheetMs: Date.now() - sheetStarted,
      lock: held,
    });
    return loaded;
  } finally {
    if (held) {
      try {
        lock.releaseLock();
      } catch (error) {}
    }
  }
}

function readSessions(book) {
  if (book.sessionList) return book.sessionList;
  var sheet = sheetByName(book, SESSIONS);
  var list = [];
  book.byId = {};
  book.byName = {};
  if (!sheet || sheet.getLastRow() < 2) {
    book.sessionList = list;
    return list;
  }
  var table = readTable(sheet, '');
  var col = indexMap(table.header);
  for (var i = 0; i < table.rows.length; i++) {
    var row = table.rows[i];
    var id = text(pick(row, col, 'id'));
    if (!id) continue;
    var name = text(pick(row, col, 'name'));
    var session = {
      id: id,
      name: name,
      status: isChecked(pick(row, col, 'status')),
      createdAt: instant(pick(row, col, 'createdAt')),
      rosterSheet: text(pick(row, col, 'rosterSheet')),
    };
    list.push(session);
    if (!book.byId[id]) book.byId[id] = session;
    if (name && !book.byName[name]) book.byName[name] = session;
  }
  book.sessionList = list;
  return list;
}

function readSessionSummaries(book) {
  var sheet = sheetByName(book, SESSIONS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var header = headerNames(book, sheet);
  var idCol = header.indexOf('id');
  var nameCol = header.indexOf('name');
  var statusCol = header.indexOf('status');
  if (idCol < 0 || nameCol < 0) return [];
  var lastCol = Math.max(idCol, nameCol, statusCol);
  var height = sheet.getLastRow() - 1;
  var values = sheet.getRange(2, 1, height, lastCol + 1).getValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var id = text(values[i][idCol]);
    if (!id) continue;
    list.push({
      id: id,
      name: text(values[i][nameCol]),
      status: statusCol >= 0 ? isChecked(values[i][statusCol]) : false,
    });
  }
  return list;
}

function readSessionCache() {
  var version = cacheVersion('sessionsVersion');
  var key = 'sessions4:' + version;
  var hit = scriptCacheGet(key);
  if (hit !== null && hit !== undefined) return hit;
  var last = scriptCacheGet('sessions4:last');
  if (last && String(last.version) === String(version) && last.list) {
    scriptCachePut(key, last.list);
    cacheLog('hit-fallback', { label: 'sessions' });
    return last.list;
  }
  return null;
}

function loadSessionCatalog() {
  var version = cacheVersion('sessionsVersion');
  var started = Date.now();
  var list = readSessionSummaries(openBook());
  cacheLog('sheet', { label: 'sessions', ms: Date.now() - started, reads: 2, rows: list.length });
  if (cacheVersion('sessionsVersion') !== version) {
    cacheLog('stale-fill', { label: 'sessions' });
    return list;
  }
  scriptCachePut('sessions4:' + version, list);
  scriptCachePut('sessions4:last', { version: version, list: list });
  return list;
}

function sessionCatalog() {
  var loaded = fillCache('sessions', readSessionCache, loadSessionCatalog);
  return loaded || [];
}

function sessionRosterName(book, sessionId) {
  var sheet = sheetByName(book, SESSIONS);
  if (!sheet || sheet.getLastRow() < 2) return '';
  var header = headerNames(book, sheet);
  var idCol = header.indexOf('id');
  var rosterCol = header.indexOf('rosterSheet');
  if (idCol < 0 || rosterCol < 0) return '';
  var height = sheet.getLastRow() - 1;
  var width = Math.max(idCol, rosterCol) + 1;
  var values = sheet.getRange(2, 1, height, width).getValues();
  for (var i = 0; i < values.length; i++) {
    if (text(values[i][idCol]) === sessionId) return text(values[i][rosterCol]);
  }
  return '';
}

function findSession(sessions, sessionId) {
  for (var i = 0; i < sessions.length; i++) {
    if (sessions[i].id === sessionId) return sessions[i];
  }
  return null;
}

function readBelts(book) {
  var catalog = { map: {}, bad: {} };
  var sheet = sheetByName(book, BELT_MAP);
  if (!sheet || sheet.getLastRow() < 2) return catalog;
  var values = sheet.getDataRange().getValues();
  var header = values[0].map(text);
  var rankCol = columnIndex(header, 'rankId');
  var capCol = columnIndex(header, 'capDai');
  if (rankCol < 0 || capCol < 0) return catalog;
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
  return catalog;
}

function beltCatalog() {
  var version = cacheVersion('beltsVersion');
  var key = 'belts-v2:' + version;
  return fillCache(
    'belts',
    function () {
      return scriptCacheGet(key);
    },
    function () {
      var started = Date.now();
      var catalog = readBelts(openBook());
      cacheLog('sheet', { label: 'belts', ms: Date.now() - started, reads: 1 });
      if (cacheVersion('beltsVersion') === version) scriptCachePut(key, catalog);
      else cacheLog('stale-fill', { label: 'belts' });
      return catalog;
    }
  );
}

function candidateNumbers(book, sessionId) {
  var rows = sessionCandidateRows(book, sessionId);
  var numbers = [];
  var seen = {};
  for (var i = 0; i < rows.length; i++) {
    var number = normalizeSbd(rows[i].candidateNumber);
    if (!number || seen[number]) continue;
    seen[number] = true;
    numbers.push(number);
  }
  return numbers;
}

function rosterCell(value, zone, headerName) {
  if (isDate(value)) {
    var pattern = text(headerName).toUpperCase() === 'NĂM SINH' ? 'yyyy' : 'yyyy-MM-dd';
    return Utilities.formatDate(value, zone, pattern);
  }
  if (typeof value === 'number' && isFinite(value) && Math.abs(value - Math.round(value)) < 1e-9) {
    return String(Math.round(value));
  }
  return text(value);
}

function stagingMatrix(sheet, zone) {
  var values = sheet.getDataRange().getValues();
  if (!values.length) return { header: [], rows: [] };
  var header = values[0].map(text);
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var line = [];
    for (var c = 0; c < header.length; c++) line.push(rosterCell(values[r][c], zone, header[c]));
    rows.push(line);
  }
  return { header: header, rows: rows };
}

function legacyRoster(book, sheetName) {
  var key = 'roster-v2:' + sheetName;
  var cached = scriptCacheGet(key);
  if (cached) return cached;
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
    var number = normalizeSbd(values[i][sbdCol]);
    if (!number) continue;
    if (rows[number]) {
      dups[number] = true;
      continue;
    }
    rows[number] = {
      fullName: text(values[i][nameCol]),
      club: clubCol >= 0 ? text(values[i][clubCol]) : '',
      address: addressCol >= 0 ? text(values[i][addressCol]) : '',
      birthYear: yearText(values[i][yearCol], book.zone),
      gender: genderCol >= 0 ? text(values[i][genderCol]) : '',
      capDai: text(values[i][beltCol]),
    };
  }
  var catalog = { rows: rows, dups: dups };
  scriptCachePut(key, catalog);
  return catalog;
}

function candidateResponse(session, row, belts) {
  var rankId = text(row.rankId);
  var capDai = text(row.capDai);
  if (!rankId) {
    if (belts.bad && belts.bad[capDai]) return { ok: false, error: 'Cấp đai đang map tới nhiều rankId.' };
    rankId = belts.map ? text(belts.map[capDai]) : '';
    if (!rankId) return { ok: false, error: 'Cấp đai chưa có trong belt_rank_map.' };
  }
  return {
    ok: true,
    candidate: {
      examSessionId: session.id,
      examSessionName: session.name,
      candidateNumber: text(row.candidateNumber),
      fullName: text(row.fullName),
      club: text(row.club),
      address: text(row.address),
      birthYear: text(row.birthYear),
      gender: text(row.gender),
      capDai: capDai,
      rankId: rankId,
    },
  };
}

function lookupLegacy(book, session, candidateNumber) {
  if (!session.rosterSheet) return { ok: false, error: 'Kỳ thi chưa có danh sách thí sinh.' };
  var roster = legacyRoster(book, session.rosterSheet);
  var belts = beltCatalog();
  if (!roster || roster.error === 'empty') return { ok: false, error: 'Không tìm thấy danh sách thí sinh của kỳ thi.' };
  if (roster.error === 'columns') {
    return { ok: false, error: 'Danh sách thí sinh thiếu cột số báo danh, họ tên hoặc cấp đai.' };
  }
  if (roster.dups[candidateNumber]) return { ok: false, error: 'Số báo danh bị trùng trong kỳ thi này.' };
  var row = roster.rows[candidateNumber];
  if (!row) return { ok: false, error: 'Không tìm thấy số báo danh trong kỳ thi này.' };
  row.candidateNumber = candidateNumber;
  return candidateResponse(session, row, belts);
}

function sessionCandidateRows(book, sessionId) {
  var sheet = sheetByName(book, CANDIDATES);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var header = headerNames(book, sheet);
  var fields = [
    'examSessionId',
    'candidateNumber',
    'fullName',
    'club',
    'address',
    'birthYear',
    'gender',
    'capDai',
    'rankId',
  ];
  var cols = {};
  var lastCol = 0;
  for (var f = 0; f < fields.length; f++) {
    cols[fields[f]] = header.indexOf(fields[f]);
    if (cols[fields[f]] > lastCol) lastCol = cols[fields[f]];
  }
  if (cols.examSessionId < 0 || cols.candidateNumber < 0) return [];
  var height = sheet.getLastRow() - 1;
  var values = sheet.getRange(2, 1, height, lastCol + 1).getValues();
  var rows = [];
  for (var i = 0; i < values.length; i++) {
    if (text(values[i][cols.examSessionId]) !== sessionId) continue;
    var birth = cols.birthYear >= 0 ? values[i][cols.birthYear] : '';
    rows.push({
      examSessionId: sessionId,
      candidateNumber: text(values[i][cols.candidateNumber]),
      fullName: cols.fullName >= 0 ? text(values[i][cols.fullName]) : '',
      club: cols.club >= 0 ? text(values[i][cols.club]) : '',
      address: cols.address >= 0 ? text(values[i][cols.address]) : '',
      birthYear: yearText(birth, book.zone),
      gender: cols.gender >= 0 ? text(values[i][cols.gender]) : '',
      capDai: cols.capDai >= 0 ? text(values[i][cols.capDai]) : '',
      rankId: cols.rankId >= 0 ? text(values[i][cols.rankId]) : '',
    });
  }
  return rows;
}

function candidatePrefix(sessionId, version) {
  return 'cand4:' + version + ':' + text(sessionId) + ':';
}

function resolveCachedCandidate(prefix, flag, sessionId, number) {
  var norm = normalizeSbd(number);
  var tail = candidateShardTail(norm);
  var mode = flag.tails && flag.tails[tail];
  if (!mode) return { count: flag.count || 0, found: null, evicted: false };
  var shard = scriptCacheGet(prefix + (mode === 'one' ? '1:' + norm : tail));
  if (!shard) return { count: flag.count || 0, found: null, evicted: true };
  var built = { shards: {} };
  built.shards[text(sessionId)] = {};
  built.shards[text(sessionId)][tail] = shard;
  return {
    count: flag.count || 0,
    found: lookupCandidateShard(built, sessionId, norm),
    evicted: false,
  };
}

function writeCandidateCache(sessionId) {
  var versionName = candidateVersionName(sessionId);
  var version = cacheVersion(versionName);
  var started = Date.now();
  var rows = sessionCandidateRows(openBook(), sessionId);
  cacheLog('sheet', {
    label: 'candidates:' + sessionId,
    ms: Date.now() - started,
    reads: 2,
    rows: rows.length,
  });
  var built = buildCandidateShards(rows);
  if (cacheVersion(versionName) !== version) {
    cacheLog('stale-fill', { label: 'candidates:' + sessionId });
    return { built: built, flag: null };
  }
  var plan = planSessionCache(built.shards[sessionId] || {}, CACHE_KEY_BYTES);
  var prefix = candidatePrefix(sessionId, version);
  var stored = true;
  var bytes = 0;
  for (var i = 0; i < plan.pieces.length; i++) {
    var piece = plan.pieces[i];
    bytes += piece.bytes;
    if (piece.tooBig || !scriptCachePut(prefix + piece.name, piece.body)) stored = false;
  }
  var flag = { ok: true, count: built.counts[sessionId] || 0, tails: plan.tails };
  if (stored && !scriptCachePut(prefix + 'ok', flag)) stored = false;
  if (!stored) {
    cacheLog('put-fail', { label: 'candidates:' + sessionId, bytes: bytes, keys: plan.pieces.length });
    return { built: built, flag: null };
  }
  cacheLog('put', { label: 'candidates:' + sessionId, bytes: bytes, keys: plan.pieces.length + 1 });
  return { built: built, flag: flag };
}

function readCandidateCache(sessionId, number) {
  var prefix = candidatePrefix(sessionId, cacheVersion(candidateVersionName(sessionId)));
  var flag = scriptCacheGet(prefix + 'ok');
  if (!flag || !flag.ok) return null;
  var resolved = resolveCachedCandidate(prefix, flag, sessionId, number);
  if (resolved.evicted) return null;
  return { fromCache: true, resolved: resolved };
}

function resolveLiveCandidate(sessionId, number) {
  var loaded = fillCache(
    'candidates:' + sessionId,
    function () {
      return readCandidateCache(sessionId, number);
    },
    function () {
      return writeCandidateCache(sessionId);
    }
  );
  if (loaded && loaded.fromCache) return loaded.resolved;
  if (loaded && loaded.built) {
    return {
      count: loaded.built.counts[sessionId] || 0,
      found: lookupCandidateShard(loaded.built, sessionId, number),
    };
  }
  return { count: 0, found: null };
}

function lookupCandidate(sessionId, candidateNumber) {
  if (!sessionId) return { ok: false, error: 'Thiếu kỳ thi.' };
  var number = normalizeSbd(candidateNumber);
  if (!number) return { ok: false, error: 'Thiếu số báo danh.' };
  var sessions = sessionCatalog();
  var session = findSession(sessions, sessionId);
  if (!session) return { ok: false, error: 'Không tìm thấy kỳ thi.' };
  if (!session.status) return { ok: false, error: 'Kỳ thi chưa mở.' };
  var resolved = resolveLiveCandidate(sessionId, number);
  if (resolved.count > 0) {
    if (resolved.found && resolved.found.duplicate) {
      return { ok: false, error: 'Số báo danh bị trùng trong kỳ thi này.' };
    }
    if (!resolved.found) return { ok: false, error: 'Không tìm thấy số báo danh trong kỳ thi này.' };
    return candidateResponse(session, resolved.found, beltCatalog());
  }
  var book = openBook();
  session.rosterSheet = sessionRosterName(book, sessionId);
  return lookupLegacy(book, session, number);
}

function resultSheet(book) {
  return ensureTable(book, RESULTS, RESULT_HEADERS);
}

function resultObjects(book) {
  var sheet = sheetByName(book, RESULTS);
  if (!sheet) return [];
  var table = readTable(sheet, 'attemptData');
  var col = indexMap(table.header);
  var out = [];
  for (var i = 0; i < table.rows.length; i++) {
    var row = table.rows[i];
    var dateOfBirth = pick(row, col, 'dateOfBirth');
    out.push({
      id: text(pick(row, col, 'id')),
      examSessionId: text(pick(row, col, 'examSessionId')),
      examSessionName: text(pick(row, col, 'examSessionName')),
      mode: text(pick(row, col, 'mode')),
      candidateNumber: text(pick(row, col, 'candidateNumber')),
      fullName: text(pick(row, col, 'fullName')),
      rankId: text(pick(row, col, 'rankId')),
      paperName: text(pick(row, col, 'paperName')),
      score: Number(pick(row, col, 'score')),
      correctCount: Number(pick(row, col, 'correctCount')),
      totalQuestions: Number(pick(row, col, 'totalQuestions')),
      startedAt: instant(pick(row, col, 'startedAt')),
      submittedAt: instant(pick(row, col, 'submittedAt')),
      durationMs: Number(pick(row, col, 'durationMs')),
      club: text(pick(row, col, 'club')),
      dojo: text(pick(row, col, 'dojo')),
      dateOfBirth: isDate(dateOfBirth)
        ? Utilities.formatDate(dateOfBirth, book.zone, 'yyyy-MM-dd')
        : text(dateOfBirth),
      coach: text(pick(row, col, 'coach')),
      outcome: text(pick(row, col, 'outcome')),
      exitedAt: instant(pick(row, col, 'exitedAt')),
    });
  }
  return out;
}

function getExamSessions() {
  var list = sessionCatalog();
  var open = [];
  for (var i = 0; i < list.length; i++) {
    if (!list[i].status || !list[i].id) continue;
    open.push({
      id: list[i].id,
      name: list[i].name,
      status: true,
    });
  }
  return { ok: true, examSessions: open };
}

function findResultRow(sheet, id) {
  var wanted = text(id);
  var lastRow = sheet.getLastRow();
  if (!wanted || lastRow < 2) return 0;
  var match = sheet
    .getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(wanted)
    .matchEntireCell(true)
    .matchCase(true)
    .findNext();
  return match ? match.getRow() : 0;
}

function listResults(sessionId, from, to, candidateNumber) {
  var rows = filterResultRows(resultObjects(openBook()), {
    examSessionId: sessionId,
    candidateNumber: candidateNumber,
    from: from,
    to: to,
  });
  var results = [];
  for (var i = 0; i < rows.length; i++) {
    var summary = toResultSummary(rows[i]);
    if (summary.mode === 'practice') continue;
    results.push(summary);
  }
  return { ok: true, results: results };
}

function hasAttempt(id) {
  if (!text(id)) return { ok: false, error: 'Thiếu id bài thi.' };
  var book = openBook();
  var sheet = sheetByName(book, RESULTS);
  if (!sheet) return { ok: true, stored: false };
  return { ok: true, stored: findResultRow(sheet, id) > 0 };
}

function getAttemptDataResponse(id) {
  if (!text(id)) return { ok: false, error: 'Thiếu id bài thi.' };
  var book = openBook();
  var sheet = sheetByName(book, RESULTS);
  if (!sheet) return { ok: false, error: 'Không tìm thấy bài thi.' };
  var header = headerNames(book, sheet);
  var dataCol = header.indexOf('attemptData');
  if (dataCol < 0) return { ok: false, error: 'Sheet results thiếu cột attemptData.' };
  var row = findResultRow(sheet, id);
  if (!row) return { ok: false, error: 'Không tìm thấy bài thi.' };
  return { ok: true, attemptData: text(sheet.getRange(row, dataCol + 1).getValue()) };
}

function recordsToMatrix(header, records) {
  var rows = [];
  for (var r = 0; r < records.length; r++) {
    var line = [];
    for (var c = 0; c < header.length; c++) line.push('');
    var record = records[r];
    for (var key in record) {
      if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
      var col = header.indexOf(key);
      if (col < 0) continue;
      var value = record[key];
      line[col] = value === undefined || value === null ? '' : value;
    }
    rows.push(line);
  }
  return rows;
}

function appendMatrix(sheet, rows) {
  var size = 200;
  for (var start = 0; start < rows.length; start += size) {
    var part = rows.slice(start, start + size);
    if (!part.length) continue;
    sheet.getRange(sheet.getLastRow() + 1, 1, part.length, part[0].length).setValues(part);
  }
}

function doGet(e) {
  var started = Date.now();
  var action = '';
  try {
    var params = e && e.parameter ? e.parameter : {};
    action = text(params.action) || 'listResults';
    var payload;
    if (action === 'getExamSessions') payload = getExamSessions();
    else if (action === 'lookupCandidate') {
      payload = lookupCandidate(text(params.examSessionId), text(params.candidateNumber));
    } else if (action === 'hasAttempt') payload = hasAttempt(text(params.id));
    else if (action === 'getAttemptData') payload = getAttemptDataResponse(text(params.id));
    else if (action === 'listResults') {
      payload = listResults(
        text(params.examSessionId),
        text(params.from),
        text(params.to),
        text(params.candidateNumber)
      );
    } else payload = { ok: false, error: 'Action không hỗ trợ.' };
    cacheLog('api', { action: action, ms: Date.now() - started, ok: payload.ok !== false });
    return respond(payload, e);
  } catch (error) {
    cacheLog('api', { action: action, ms: Date.now() - started, ok: false });
    return respond({ ok: false, error: String(error) }, e);
  }
}

function doPost(e) {
  try {
    var body = null;
    if (e && e.parameter && e.parameter.payload) body = JSON.parse(e.parameter.payload);
    else if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
    var record = normalizeResultRecord(body);
    if (!record) return respond({ ok: false, error: 'Dữ liệu không hợp lệ.' });
    if (record.mode === 'practice') return respond({ ok: true, skipped: true });
    var lock = LockService.getScriptLock();
    var held = false;
    try {
      lock.waitLock(30000);
      held = true;
      var book = openBook();
      var pack = resultSheet(book);
      if (findResultRow(pack.sheet, record.id)) return respond({ ok: true, duplicate: true });
      appendMatrix(pack.sheet, recordsToMatrix(pack.header, [record]));
      return respond({ ok: true, duplicate: false });
    } finally {
      if (held) lock.releaseLock();
    }
  } catch (error) {
    return respond({ ok: false, error: String(error) });
  }
}

function overlayCandidate(line, header, candidate) {
  for (var i = 0; i < CANDIDATE_HEADERS.length; i++) {
    var key = CANDIDATE_HEADERS[i];
    var col = header.indexOf(key);
    if (col < 0) continue;
    while (line.length <= col) line.push('');
    line[col] = candidate[key];
  }
  return line;
}

function applyCandidateRecords(book, records) {
  if (!records.length) return;
  var pack = ensureTable(book, CANDIDATES, CANDIDATE_HEADERS);
  var sheet = pack.sheet;
  var header = pack.header;
  var sessionId = records[0].candidate.examSessionId;
  var sessionCol = header.indexOf('examSessionId');
  var numberCol = header.indexOf('candidateNumber');
  var lastRow = sheet.getLastRow();
  var width = Math.max(sheet.getLastColumn(), header.length, 1);
  var values = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, width).getValues() : [];
  var index = {};
  for (var i = 0; i < values.length; i++) {
    if (sessionCol < 0 || numberCol < 0) break;
    if (text(values[i][sessionCol]) !== sessionId) continue;
    var number = text(values[i][numberCol]);
    if (number && index[number] === undefined) index[number] = i;
  }
  var append = [];
  var dirty = false;
  for (var r = 0; r < records.length; r++) {
    var candidate = records[r].candidate;
    if (records[r].action === 'update' && index[candidate.candidateNumber] !== undefined) {
      overlayCandidate(values[index[candidate.candidateNumber]], header, candidate);
      dirty = true;
    } else {
      var line = [];
      for (var c = 0; c < width; c++) line.push('');
      overlayCandidate(line, header, candidate);
      append.push(line);
    }
  }
  if (dirty && values.length) sheet.getRange(2, 1, values.length, width).setValues(values);
  appendMatrix(sheet, append);
}

function sessionIdFromPrompt(value) {
  var parts = text(value).split(/\s+/);
  return parts.length ? parts[0] : '';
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


function writeReport(name, rows) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  sheet.clearContents();
  if (!rows.length) return;
  var values = [];
  for (var i = 0; i < rows.length; i++) {
    values.push([rows[i][0] === undefined || rows[i][0] === null ? '' : rows[i][0], rows[i].length > 1 ? rows[i][1] : '']);
  }
  sheet.getRange(1, 1, values.length, 2).setValues(values);
}

function importPlan(book, sheet, sessionId, decisionNumber, allowGenerate) {
  var matrix = stagingMatrix(sheet, book.zone);
  return planCandidateImport({
    header: matrix.header,
    rows: matrix.rows,
    sessionId: sessionId,
    belts: readBelts(book),
    existingNumbers: candidateNumbers(book, sessionId),
    decisionNumber: decisionNumber,
    allowGenerate: allowGenerate,
  });
}

function nhapDanhSachThiSinh() {
  ensureRowDeleteTrigger();
  var ui = SpreadsheetApp.getUi();
  var source = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (isSystemSheet(source.getName())) {
    ui.alert('Hãy mở sheet tạm chứa danh sách câu lạc bộ, rồi chạy lại menu này.');
    return;
  }
  if (source.getLastRow() < 2) {
    ui.alert('Sheet tạm chưa có dòng thí sinh.');
    return;
  }
  var book = openBook();
  var sessions = readSessions(book);
  if (!sessions.length) {
    ui.alert('Chưa có kỳ thi. Hãy tạo kỳ thi trước.');
    return;
  }
  var lines = [];
  for (var i = 0; i < sessions.length; i++) {
    lines.push(sessions[i].id + ' — ' + sessions[i].name + (sessions[i].status ? ' (đang mở)' : ''));
  }
  var ask = ui.prompt('Nhập danh sách thí sinh', 'Nhập mã kỳ thi:\n' + lines.join('\n'), ui.ButtonSet.OK_CANCEL);
  if (ask.getSelectedButton() !== ui.Button.OK) return;
  var sessionId = sessionIdFromPrompt(ask.getResponseText());
  if (!findSession(sessions, sessionId)) {
    ui.alert('Không tìm thấy kỳ thi ' + sessionId + '.');
    return;
  }
  var decisionNumber = '';
  var preview = importPlan(book, source, sessionId, '', true);
  if (preview.structureError) {
    ui.alert(preview.structureError);
    return;
  }
  if (preview.needsDecisionNumber) {
    var decision = ui.prompt(
      'Số quyết định',
      'Kỳ này chưa có đầu số báo danh. Nhập số quyết định, ví dụ 19:',
      ui.ButtonSet.OK_CANCEL
    );
    if (decision.getSelectedButton() !== ui.Button.OK) return;
    decisionNumber = text(decision.getResponseText());
  }

  var lock = LockService.getScriptLock();
  var held = false;
  var planned = null;
  try {
    lock.waitLock(30000);
    held = true;
    book = openBook();
    planned = importPlan(book, source, sessionId, decisionNumber, true);
    if (planned.structureError || planned.needsDecisionNumber || !planned.ready) {
      ui.alert(planned.structureError || 'Chưa có đầu số báo danh để tạo số mới.');
      return;
    }
    applyCandidateRecords(book, planned.records);
    if (planned.records.length) bumpCandidateSession(sessionId);
  } catch (error) {
    ui.alert('Không nhập được danh sách: ' + error);
    return;
  } finally {
    if (held) lock.releaseLock();
  }

  var rows = [
    ['Báo cáo nhập thí sinh', sessionId],
    ['Thời điểm', new Date().toISOString()],
    ['Tổng dòng', planned.stats.total],
    ['Thêm mới', planned.stats.added],
    ['Cập nhật', planned.stats.updated],
    ['Thất bại', planned.stats.failed],
    ['', ''],
    ['Dòng', 'Lỗi'],
  ];
  var limit = Math.min(planned.errors.length, 500);
  for (var e = 0; e < limit; e++) rows.push([planned.errors[e].row, planned.errors[e].message]);
  if (planned.errors.length > limit) rows.push(['', 'Còn thêm lỗi chưa ghi hết vào báo cáo.']);
  writeReport(IMPORT_REPORT, rows);
  ui.alert(
    'Đã nhập kỳ ' +
      sessionId +
      '.\nTổng: ' +
      planned.stats.total +
      '\nThêm: ' +
      planned.stats.added +
      '\nCập nhật: ' +
      planned.stats.updated +
      '\nLỗi: ' +
      planned.stats.failed +
      '\nChi tiết nằm ở sheet import_report.'
  );
}


function createExamSession() {
  ensureRowDeleteTrigger();
  var ui = SpreadsheetApp.getUi();
  var response = ui.prompt('Tạo kỳ thi', 'Nhập tên kỳ thi:', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() !== ui.Button.OK) return;
  var name = text(response.getResponseText());
  if (!name) {
    ui.alert('Tên kỳ thi không được để trống.');
    return;
  }
  var lock = LockService.getScriptLock();
  var held = false;
  var sessionId = '';
  try {
    lock.waitLock(30000);
    held = true;
    var book = openBook();
    var pack = ensureTable(book, SESSIONS, SESSION_HEADERS);
    var sheet = pack.sheet;
    var header = pack.header;
    var idCol = header.indexOf('id');
    var nameCol = header.indexOf('name');
    var statusCol = header.indexOf('status');
    var createdCol = header.indexOf('createdAt');
    if (idCol < 0 || nameCol < 0) throw new Error('Sheet exam_sessions thiếu cột id hoặc name.');
    var ids = [];
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      var values = sheet.getRange(2, idCol + 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < values.length; i++) ids.push(values[i][0]);
    }
    sessionId = nextSessionId(ids);
    var row = [];
    for (var c = 0; c < header.length; c++) row.push('');
    row[idCol] = sessionId;
    row[nameCol] = name;
    if (statusCol >= 0) row[statusCol] = false;
    if (createdCol >= 0) row[createdCol] = new Date();
    var targetRow = sheet.getLastRow() + 1;
    sheet.getRange(targetRow, 1, 1, header.length).setValues([row]);
    if (statusCol >= 0) sheet.getRange(targetRow, statusCol + 1).insertCheckboxes();
    bumpVersion('sessionsVersion');
  } catch (error) {
    ui.alert('Không tạo được kỳ thi: ' + error);
    return;
  } finally {
    if (held) lock.releaseLock();
  }
  ui.alert(
    'Đã tạo kỳ thi "' +
      name +
      '" (' +
      sessionId +
      ').\nBật cột status khi mở kỳ. Nhập thí sinh bằng menu Nhập danh sách thí sinh.'
  );
}

function assignNewSessionIds(e) {
  var sheet = e.range.getSheet();
  var width = Math.max(sheet.getLastColumn(), 1);
  var header = sheet.getRange(1, 1, 1, width).getValues()[0].map(text);
  var nameCol = header.indexOf('name');
  var idCol = header.indexOf('id');
  if (nameCol < 0 || idCol < 0) return;
  var startCol = e.range.getColumn();
  var endCol = startCol + e.range.getNumColumns() - 1;
  if (nameCol + 1 < startCol || nameCol + 1 > endCol) return;
  var first = Math.max(e.range.getRow(), 2);
  var last = e.range.getRow() + e.range.getNumRows() - 1;
  if (last < 2) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var height = last - first + 1;
    var block = sheet.getRange(first, 1, height, header.length).getValues();
    var idHeight = Math.max(sheet.getLastRow() - 1, 0);
    var idValues = idHeight > 0 ? sheet.getRange(2, idCol + 1, idHeight, 1).getValues() : [];
    var ids = [];
    for (var i = 0; i < idValues.length; i++) ids.push(idValues[i][0]);
    var statusCol = header.indexOf('status');
    var createdCol = header.indexOf('createdAt');
    var changed = false;
    var statusRows = [];
    for (var r = 0; r < block.length; r++) {
      if (!text(block[r][nameCol]) || text(block[r][idCol])) continue;
      var sessionId = nextSessionId(ids);
      ids.push(sessionId);
      block[r][idCol] = sessionId;
      if (statusCol >= 0 && block[r][statusCol] === '') {
        block[r][statusCol] = false;
        statusRows.push(first + r);
      }
      if (createdCol >= 0 && block[r][createdCol] === '') block[r][createdCol] = new Date();
      changed = true;
    }
    if (!changed) return;
    var idOut = [];
    var statusOut = [];
    var createdOut = [];
    for (var n = 0; n < block.length; n++) {
      idOut.push([block[n][idCol]]);
      if (statusCol >= 0) statusOut.push([block[n][statusCol]]);
      if (createdCol >= 0) createdOut.push([block[n][createdCol]]);
    }
    sheet.getRange(first, idCol + 1, height, 1).setValues(idOut);
    if (statusCol >= 0) sheet.getRange(first, statusCol + 1, height, 1).setValues(statusOut);
    if (createdCol >= 0) sheet.getRange(first, createdCol + 1, height, 1).setValues(createdOut);
    for (var s = 0; s < statusRows.length; s++) sheet.getRange(statusRows[s], statusCol + 1).insertCheckboxes();
    bumpVersion('sessionsVersion');
  } finally {
    lock.releaseLock();
  }
}

function bumpEditedCandidates(e) {
  var sheet = e.range.getSheet();
  var width = Math.max(sheet.getLastColumn(), 1);
  var header = sheet.getRange(1, 1, 1, width).getValues()[0];
  var col = -1;
  for (var i = 0; i < header.length; i++) {
    if (text(header[i]) === 'examSessionId') {
      col = i;
      break;
    }
  }
  if (col < 0) {
    cacheLog('invalidate-unknown', { sheet: CANDIDATES });
    return;
  }
  var start = e.range.getRow();
  var last = start + e.range.getNumRows() - 1;
  var first = Math.max(start, 2);
  if (last < 2) return;
  var values = sheet.getRange(first, col + 1, last - first + 1, 1).getValues();
  var ids = {};
  for (var r = 0; r < values.length; r++) {
    var id = text(values[r][0]);
    if (id) ids[id] = true;
  }
  if (
    e.oldValue &&
    e.range.getNumRows() === 1 &&
    e.range.getNumColumns() === 1 &&
    e.range.getColumn() === col + 1
  ) {
    var previous = text(e.oldValue);
    if (previous) ids[previous] = true;
  }
  var found = false;
  for (var key in ids) {
    if (!Object.prototype.hasOwnProperty.call(ids, key)) continue;
    bumpCandidateSession(key);
    found = true;
  }
  if (!found) cacheLog('invalidate-unknown', { sheet: CANDIDATES });
}

function onEdit(e) {
  if (!e || !e.range) return;
  var name = e.range.getSheet().getName();
  if (name === SESSIONS) {
    bumpVersion('sessionsVersion');
    assignNewSessionIds(e);
    return;
  }
  if (name === CANDIDATES) bumpEditedCandidates(e);
  else if (name === BELT_MAP) bumpVersion('beltsVersion');
}

function ensureRowDeleteTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'onExamSheetChange') return;
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    ScriptApp.newTrigger('onExamSheetChange').forSpreadsheet(ss).onChange().create();
    cacheLog('trigger', { name: 'onExamSheetChange' });
  } catch (error) {
    cacheLog('trigger-fail', { name: 'onExamSheetChange' });
  }
}

function onExamSheetChange(e) {
  if (!e || (e.changeType !== 'REMOVE_ROW' && e.changeType !== 'REMOVE_GRID')) return;
  try {
    var book = openBook();
    var sheet = sheetByName(book, CANDIDATES);
    if (!sheet || sheet.getLastRow() < 2) {
      cacheLog('invalidate-unknown', { sheet: CANDIDATES, change: e.changeType });
      return;
    }
    var header = headerNames(book, sheet);
    var col = header.indexOf('examSessionId');
    if (col < 0) return;
    var values = sheet.getRange(2, col + 1, sheet.getLastRow() - 1, 1).getValues();
    var ids = {};
    for (var i = 0; i < values.length; i++) {
      var id = text(values[i][0]);
      if (id) ids[id] = true;
    }
    for (var key in ids) {
      if (Object.prototype.hasOwnProperty.call(ids, key)) bumpCandidateSession(key);
    }
    cacheLog('invalidate-row-delete', { sessions: Object.keys(ids).length });
  } catch (error) {
    cacheLog('invalidate-fail', { sheet: CANDIDATES });
  }
}

function onOpen() {
  ensureRowDeleteTrigger();
  try {
    SpreadsheetApp.getUi()
      .createMenu('Kỳ thi')
      .addItem('Tạo kỳ thi mới', 'createExamSession')
      .addItem('Nhập danh sách thí sinh', 'nhapDanhSachThiSinh')
      .addToUi();
  } catch (error) {
    // Menu chỉ hiện khi mở spreadsheet.
  }
}
