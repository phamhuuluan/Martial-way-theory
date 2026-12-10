import { describe, expect, it } from 'vitest';
import {
  candidateIdentity,
  buildCandidateShards,
  filterResultRows,
  hasStoredAttempt,
  lookupCandidateShard,
  planSessionCache,
  mergeRows,
  normalizeResultRecord,
  planCandidateImport,
  resultIdentity,
  splitMigrationRecords,
  toResultSummary,
} from './exam-sheet-rules.mjs';

const HEADER = [
  'SỐ BÁO DANH',
  'HỌ TÊN',
  'CÂU LẠC BỘ',
  'ĐỊA CHỈ',
  'NĂM SINH',
  'GIỚI TÍNH',
  'CẤP ĐAI HIỆN TẠI',
];

const BELTS = {
  map: {
    'Cấp 0 - Tự Vệ Nâu Đai': 'nau',
    'Lam đai 1': 'lam-1',
  },
  bad: {},
};

function row(
  number: string,
  name: string,
  belt = 'Cấp 0 - Tự Vệ Nâu Đai',
  club = 'CLB A'
): string[] {
  return [number, name, club, 'Hà Nội', '2015', 'Nam', belt];
}

function plan(
  rows: string[][],
  extra: Record<string, unknown> = {}
) {
  return planCandidateImport({
    header: HEADER,
    rows,
    sessionId: 'KT004',
    belts: BELTS,
    existingNumbers: [],
    ...extra,
  });
}

const RESULT = {
  id: 'attempt-1',
  fullName: 'Đoàn Anh Khoa',
  candidateNumber: 'PQQ19001',
  rankId: 'nau',
  paperName: 'Nâu đai',
  score: 8,
  correctCount: 8,
  totalQuestions: 10,
  startedAt: '2026-01-01T00:00:00.000Z',
  submittedAt: '2026-01-01T00:10:00.000Z',
  durationMs: 600000,
  club: 'CLB A',
  dojo: '',
  dateOfBirth: '2015',
  coach: '',
  outcome: 'submitted',
  exitedAt: '',
  examSessionId: 'KT004',
  examSessionName: 'Kỳ tháng 1',
  attemptData: '{"questions":[1],"answers":{"a":1}}',
};

describe('planCandidateImport', () => {
  it('adds a new candidate and keeps the session on the row', () => {
    const result = plan([row('PQQ19001', 'Đoàn Anh Khoa')]);
    expect(result.ready).toBe(true);
    expect(result.stats).toEqual({ total: 1, added: 1, updated: 0, failed: 0 });
    expect(result.records[0]?.candidate).toMatchObject({
      examSessionId: 'KT004',
      candidateNumber: 'PQQ19001',
      fullName: 'Đoàn Anh Khoa',
      rankId: 'nau',
    });
  });

  it('updates an existing number in the same session and inserts it again as an update', () => {
    const first = plan([row('PQQ19001', 'Đoàn Anh Khoa', 'Cấp 0 - Tự Vệ Nâu Đai', 'CLB cũ')]);
    const second = plan([row('PQQ19001', 'Đoàn Anh Khoa', 'Lam đai 1', 'CLB mới')], {
      existingNumbers: ['PQQ19001'],
    });
    expect(first.stats.added).toBe(1);
    expect(second.stats).toEqual({ total: 1, added: 0, updated: 1, failed: 0 });
    expect(second.records[0]?.action).toBe('update');
    expect(second.records[0]?.candidate.rankId).toBe('lam-1');
    expect(second.records[0]?.candidate.club).toBe('CLB mới');
  });

  it('rejects every row that repeats a candidate number inside the file', () => {
    const result = plan([
      row('PQQ19001', 'Một'),
      row('PQQ19001', 'Hai'),
      row('PQQ19002', 'Ba'),
    ]);
    expect(result.records.map((item) => item.candidate.fullName)).toEqual(['Ba']);
    expect(result.errors).toEqual([
      { row: 2, message: 'Số báo danh trùng trong file.' },
      { row: 3, message: 'Số báo danh trùng trong file.' },
    ]);
    expect(result.stats).toEqual({ total: 3, added: 1, updated: 0, failed: 2 });
  });

  it('skips a row without a name and a row whose belt is not mapped', () => {
    const ambiguous = plan(
      [row('', '', 'Cấp lạ'), row('PQQ19001', 'Đoàn Anh Khoa'), row('PQQ19002', 'Trần B', 'Cấp lạ')],
      { belts: { map: BELTS.map, bad: { 'Cấp đôi': true } } }
    );
    expect(ambiguous.errors.map((error) => error.message)).toEqual([
      'Thiếu họ tên.',
      'Cấp đai chưa có trong belt_rank_map.',
    ]);
    expect(ambiguous.records).toHaveLength(1);
  });

  it('rejects a belt that points at more than one rank', () => {
    const result = plan([row('PQQ19001', 'Đoàn Anh Khoa', 'Cấp đôi')], {
      belts: { map: { 'Cấp đôi': 'nau' }, bad: { 'Cấp đôi': true } },
    });
    expect(result.records).toEqual([]);
    expect(result.errors[0]?.message).toBe('Cấp đai đang map tới nhiều rankId.');
  });

  it('generates the next number inside the session and leaves another session alone', () => {
    const result = plan(
      [row('', 'Đoàn Anh Khoa'), row('', 'Trần B'), row('PQQ19005', 'Đã có số')],
      { existingNumbers: ['PQQ19001', 'PQQ19002'] }
    );
    expect(result.needsDecisionNumber).toBe(false);
    expect(result.records.map((item) => item.candidate.candidateNumber)).toEqual([
      'PQQ19003',
      'PQQ19004',
      'PQQ19005',
    ]);
    expect(result.records.every((item) => item.candidate.examSessionId === 'KT004')).toBe(true);
  });

  it('asks for a decision number before generating the first numbers', () => {
    const blocked = plan([row('', 'Đoàn Anh Khoa')]);
    expect(blocked.ready).toBe(false);
    expect(blocked.needsDecisionNumber).toBe(true);
    expect(blocked.records).toEqual([]);

    const ready = plan([row('', 'Đoàn Anh Khoa'), row('', 'Trần B')], { decisionNumber: '19' });
    expect(ready.records.map((item) => item.candidate.candidateNumber)).toEqual([
      'PQQ19001',
      'PQQ19002',
    ]);
  });

  it('does not invent numbers while copying an old roster', () => {
    const result = plan([row('', 'Đoàn Anh Khoa'), row('PQQ19008', 'Trần B')], {
      allowGenerate: false,
    });
    expect(result.needsDecisionNumber).toBe(false);
    expect(result.records.map((item) => item.candidate.candidateNumber)).toEqual(['PQQ19008']);
    expect(result.errors[0]).toEqual({ row: 2, message: 'Thiếu số báo danh.' });
    expect(splitMigrationRecords(result.records).insert).toHaveLength(1);
    expect(splitMigrationRecords([{ action: 'update' }, { action: 'insert' }]).skipped).toBe(1);
  });

  it('refuses a staging sheet that is missing the required columns', () => {
    const result = planCandidateImport({
      header: ['SỐ BÁO DANH', 'HỌ TÊN'],
      rows: [['PQQ19001', 'Đoàn Anh Khoa']],
      sessionId: 'KT004',
      belts: BELTS,
      existingNumbers: [],
    });
    expect(result.ready).toBe(false);
    expect(result.structureError).toContain('CẤP ĐAI');
    expect(result.records).toEqual([]);
  });

  it('plans a few thousand rows in one pass', () => {
    const rows = Array.from({ length: 4000 }, (_, index) =>
      row(`HV-${index + 1}`, `Thí sinh ${index}`, 'Lam đai 1')
    );
    const started = Date.now();
    const result = plan(rows);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(result.stats).toEqual({ total: 4000, added: 4000, updated: 0, failed: 0 });
    expect(result.records[3999]?.candidate.candidateNumber).toBe('HV-4000');
  });
});

describe('result records', () => {
  it('keeps the stored attempt payload and infers mode from the session', () => {
    const stored = normalizeResultRecord({ ...RESULT, mode: '' });
    expect(stored?.attemptData).toBe(RESULT.attemptData);
    expect(stored?.mode).toBe('official');
    expect(normalizeResultRecord({ ...RESULT, examSessionId: '', examSessionName: '', mode: '' })?.mode).toBe(
      'practice'
    );
    expect(normalizeResultRecord({ ...RESULT, id: '' })).toBeNull();
  });

  it('reports whether an id is already stored without reading the attempt', () => {
    expect(hasStoredAttempt({ 'attempt-1': true }, 'attempt-1')).toBe(true);
    expect(hasStoredAttempt({ 'attempt-1': true }, 'attempt-2')).toBe(false);
    expect(hasStoredAttempt({}, '')).toBe(false);
  });

  it('filters one session or a time window and omits attempt data from the summary', () => {
    const practice = {
      ...RESULT,
      id: 'practice-1',
      examSessionId: '',
      examSessionName: '',
      mode: 'practice',
      submittedAt: '2026-02-01T00:10:00.000Z',
      attemptData: '{"secret":true}',
    };
    const other = {
      ...RESULT,
      id: 'attempt-9',
      examSessionId: 'KT009',
      submittedAt: '2026-01-01T00:20:00.000Z',
    };
    const rows = [RESULT, practice, other, { ...RESULT, id: 'attempt-1' }];
    const byNumber = filterResultRows(rows, {
      examSessionId: 'KT004',
      candidateNumber: RESULT.candidateNumber,
    }).map(toResultSummary);
    expect(byNumber.map((row) => row.id)).toEqual(['attempt-1']);
    const bySession = filterResultRows(rows, { examSessionId: 'KT004' }).map(toResultSummary);
    expect(bySession.map((row) => row.id)).toEqual(['attempt-1']);
    expect(bySession[0]).not.toHaveProperty('attemptData');
    expect(bySession[0]?.mode).toBe('official');

    const byTime = filterResultRows(rows, {
      from: '2026-02-01T00:00:00.000Z',
      to: '2026-02-02T00:00:00.000Z',
    }).map(toResultSummary);
    expect(byTime.map((row) => row.id)).toEqual(['practice-1']);
    expect(byTime[0]?.mode).toBe('practice');
    expect(toResultSummary(RESULT).attemptData).toBeUndefined();
  });

  it('copies missing rows once and does not replace a result already stored', () => {
    const existing = [{ ...RESULT, attemptData: '{"kept":true}' }];
    const incoming = [
      { ...RESULT, attemptData: '{"changed":true}', score: 1 },
      { ...RESULT, id: 'attempt-2', examSessionId: 'KT005', attemptData: '{"new":true}' },
    ];
    const merged = mergeRows(existing, incoming, resultIdentity);
    expect(merged.added).toBe(1);
    expect(merged.skipped).toBe(1);
    expect(merged.rows[0]?.attemptData).toBe('{"kept":true}');
    expect(merged.rows[1]?.id).toBe('attempt-2');

    const again = mergeRows(merged.rows, incoming, resultIdentity);
    expect(again.added).toBe(0);
    expect(again.rows).toHaveLength(2);

    const people = mergeRows(
      [{ examSessionId: 'KT004', candidateNumber: 'PQQ19001', fullName: 'Cũ' }],
      [
        { examSessionId: 'KT004', candidateNumber: 'PQQ19001', fullName: 'Mới' },
        { examSessionId: 'KT005', candidateNumber: 'PQQ19001', fullName: 'Kỳ khác' },
      ],
      candidateIdentity
    );
    expect(people.rows.map((row) => row.fullName)).toEqual(['Cũ', 'Kỳ khác']);
  });

  it('filters a few thousand summaries without their attempt payloads', () => {
    const rows = Array.from({ length: 5000 }, (_, index) => ({
      ...RESULT,
      id: `id-${index}`,
      examSessionId: index % 2 === 0 ? 'KT004' : 'KT005',
      attemptData: 'x'.repeat(2000),
    }));
    const started = Date.now();
    const summaries = filterResultRows(rows, { examSessionId: 'KT004' }).map(toResultSummary);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(summaries).toHaveLength(2500);
    expect(summaries.every((row) => !Object.prototype.hasOwnProperty.call(row, 'attemptData'))).toBe(true);
  });

  it('finds PQQ19398 in the right session without mixing another period', () => {
    const rows = Array.from({ length: 400 }, (_, index) => ({
      examSessionId: 'KT006',
      candidateNumber: `PQQ19${String(index + 1).padStart(3, '0')}`,
      fullName: index + 1 === 398 ? 'Hoàng Văn Du' : `Thí sinh ${index + 1}`,
      club: 'CLB Thuần Minh',
      address: 'Ninh Bình',
      birthYear: '1995',
      gender: 'Nam',
      capDai: 'Cấp 14 - Hoàng Đai Nhị Cấp',
      rankId: 'hoang-2',
    }));
    rows.push({
      examSessionId: 'KT005',
      candidateNumber: 'PQQ19398',
      fullName: 'Người kỳ khác',
      club: 'CLB Phong Minh',
      address: 'Gia Lai',
      birthYear: '2001',
      gender: 'Nữ',
      capDai: 'Cấp 1 - Lam Đai Nhất Cấp',
      rankId: 'lam-1',
    });
    const started = Date.now();
    const built = buildCandidateShards(rows);
    const found = lookupCandidateShard(built, 'KT006', 'PQQ19398');
    const other = lookupCandidateShard(built, 'KT005', 'PQQ19398');
    expect(Date.now() - started).toBeLessThan(50);
    expect(found).toMatchObject({ fullName: 'Hoàng Văn Du', rankId: 'hoang-2', duplicate: false });
    expect(lookupCandidateShard(built, 'KT006', 'pqq19398')).toMatchObject({ fullName: 'Hoàng Văn Du' });
    expect(other).toMatchObject({ fullName: 'Người kỳ khác', rankId: 'lam-1' });
    expect(lookupCandidateShard(built, 'KT004', 'PQQ19398')).toBeNull();
    const shard = built.shards.KT006['98'];
    expect(JSON.stringify(shard).length).toBeLessThan(90000);
    expect(planSessionCache(built.shards.KT006, 90000).tails['98']).toBe('shard');
  });

  it('splits a shard that exceeds one cache key and still finds that candidate', () => {
    const rows = Array.from({ length: 20 }, (_, index) => ({
      examSessionId: 'KT006',
      candidateNumber: `PQQ${19000 + index * 100 + 98}`,
      fullName: index === 3 ? 'Hoàng Văn Du' : `Thí sinh ${index}`,
      club: 'CLB Thuần Minh',
      address: 'Ninh Bình',
      birthYear: '1995',
      gender: 'Nam',
      capDai: 'Cấp 14 - Hoàng Đai Nhị Cấp',
      rankId: 'hoang-2',
    }));
    const built = buildCandidateShards(rows);
    const plan = planSessionCache(built.shards.KT006, 180);
    expect(plan.tails['98']).toBe('one');
    const piece = plan.pieces.find((item) => item.name === '1:PQQ19398');
    expect(piece).toBeTruthy();
    expect(piece && piece.bytes).toBeLessThan(90000);
    const rebuilt = { shards: { KT006: { '98': piece?.body } } };
    expect(lookupCandidateShard(rebuilt, 'KT006', 'pqq19398')).toMatchObject({
      fullName: 'Hoàng Văn Du',
      rankId: 'hoang-2',
    });
    expect(plan.pieces.some((item) => item.name === '98')).toBe(false);
  });
});
