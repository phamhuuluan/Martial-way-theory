/**
 * Quy tắc thuần cho danh sách thí sinh và kết quả.
 * Google Apps Script lặp lại các hàm này trong exam-results.gs vì script không import được module.
 */

export const ROSTER_COLUMNS = {
  candidateNumber: 'SỐ BÁO DANH',
  fullName: 'HỌ TÊN',
  club: 'CÂU LẠC BỘ',
  address: 'ĐỊA CHỈ',
  birthYear: 'NĂM SINH',
  gender: 'GIỚI TÍNH',
  capDai: 'CẤP ĐAI HIỆN TẠI',
};

export const RESULT_SUMMARY_FIELDS = [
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

export function text(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

export function columnIndex(header, name) {
  var wanted = text(name).toUpperCase();
  if (!wanted) return -1;
  for (var i = 0; i < header.length; i++) {
    if (text(header[i]).toUpperCase() === wanted) return i;
  }
  return -1;
}

export function splitSbd(value) {
  var match = /^PQQ(.*?)(\d{3})$/.exec(text(value));
  if (!match) return null;
  return { prefix: 'PQQ' + match[1], sequence: Number(match[2]) };
}

export function decisionPrefix(decisionNumber) {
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

export function planCandidateImport(input) {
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

export function splitMigrationRecords(records) {
  var insert = [];
  var skipped = 0;
  for (var i = 0; i < records.length; i++) {
    if (records[i].action === 'insert') insert.push(records[i]);
    else skipped += 1;
  }
  return { insert: insert, skipped: skipped };
}

export function normalizeResultRecord(body) {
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

export var CACHE_KEY_BYTES = 90000;

export function normalizeSbd(value) {
  return text(value).toUpperCase();
}

export function candidateShardTail(number) {
  var value = normalizeSbd(number);
  if (value.length >= 2) return value.slice(-2);
  return value || '_';
}

export function buildCandidateShards(rows) {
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

export function lookupCandidateShard(built, sessionId, number) {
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

/** Chia chỉ mục một kỳ thành mảnh nhỏ hơn 100 KB. Khóa mảnh tính được từ SBD. */
export function planSessionCache(sessionShards, maxBytes) {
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

export function filterResultRows(rows, query) {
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

export function toResultSummary(row) {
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

export function mergeRows(existing, incoming, keyOf) {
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

export function hasStoredAttempt(ids, id) {
  var key = text(id);
  return !!(key && ids && ids[key]);
}

export function resultIdentity(row) {
  return text(row.id);
}

export function candidateIdentity(row) {
  return text(row.examSessionId) + '\0' + text(row.candidateNumber);
}
