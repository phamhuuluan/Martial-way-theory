import { describe, expect, it } from 'vitest';
import {
  ADMIN_EXAM_CANDIDATE,
  examResultsCallbackUrl,
  parseExamLookup,
  parseExamResults,
  parseStoredAttempt,
  pollExamResult,
  rosterCandidateSnapshot,
  toExamResultRecord,
} from '@/lib/exam-results';
import type { ExamAttempt } from '@/types/exam';

function attempt(partial: Partial<ExamAttempt> = {}): ExamAttempt {
  return {
    id: 'attempt-1',
    mode: 'practice',
    candidate: {
      fullName: 'Nguyễn Văn An',
      dateOfBirth: '2010-05-02',
      club: 'CLB Phật Quang',
      dojo: 'Võ đường Phật Quang',
      coach: 'Nguyễn Văn HLV',
    },
    rankId: 'lam-1',
    beltId: 'blue',
    startedAt: '2026-01-01T00:00:00.000Z',
    submittedAt: '2026-01-01T00:10:00.000Z',
    durationMs: 600000,
    timeLimitMs: 1200000,
    autoSubmitted: false,
    totalQuestions: 10,
    correctCount: 8,
    incorrectCount: 2,
    unansweredCount: 0,
    score: 8,
    questions: [],
    ...partial,
  };
}

describe('exam results', () => {
  it('maps a practice attempt and leaves a missing student code blank', () => {
    expect(toExamResultRecord(attempt())).toMatchObject({
      id: 'attempt-1',
      fullName: 'Nguyễn Văn An',
      candidateNumber: '',
      rankId: 'lam-1',
      correctCount: 8,
      totalQuestions: 10,
      score: 8,
      durationMs: 600000,
    });
    expect(toExamResultRecord(attempt()).paperName.length).toBeGreaterThan(0);
    expect(toExamResultRecord(attempt()).club).toBe('CLB Phật Quang');
    expect(toExamResultRecord(attempt()).dojo).toBe('Võ đường Phật Quang');
    expect(toExamResultRecord(attempt()).dateOfBirth).toBe('2010-05-02');
    expect(toExamResultRecord(attempt()).coach).toBe('Nguyễn Văn HLV');
    expect(toExamResultRecord(attempt()).outcome).toBe('submitted');
    expect(toExamResultRecord(attempt()).exitedAt).toBe('');
    expect(toExamResultRecord(attempt()).mode).toBe('practice');
    expect(toExamResultRecord(attempt()).examSessionId).toBe('');
  });

  it('records an exited official attempt with the exit time', () => {
    const record = toExamResultRecord(
      attempt({
        mode: 'official',
        outcome: 'exited',
        exitedAt: '2026-01-01T00:04:00.000Z',
        submittedAt: '2026-01-01T00:04:00.000Z',
      })
    );
    expect(record.outcome).toBe('exited');
    expect(record.exitedAt).toBe('2026-01-01T00:04:00.000Z');
    expect(record.mode).toBe('official');
  });

  it('keeps a student code when the attempt has one', () => {
    const record = toExamResultRecord(
      attempt({
        candidate: {
          fullName: 'Nguyễn Văn An',
          dateOfBirth: '2010-05-02',
          club: 'CLB Phật Quang',
          dojo: 'Võ đường Phật Quang',
          coach: 'Nguyễn Văn HLV',
          candidateNumber: 'HV-01',
        },
      })
    );
    expect(record.candidateNumber).toBe('HV-01');
  });

  it('sends an admin practice attempt as admin', () => {
    const record = toExamResultRecord(
      attempt({
        candidate: ADMIN_EXAM_CANDIDATE,
      })
    );
    expect(record.fullName).toBe('admin');
    expect(record.candidateNumber).toBe('admin');
    expect(record.club).toBe('');
    expect(record.dojo).toBe('');
    expect(record.dateOfBirth).toBe('');
    expect(record.coach).toBe('');
  });

  it('parses a results payload and sorts newest first', () => {
    const rows = parseExamResults({
      results: [
        {
          id: 'a',
          fullName: 'An',
          candidateNumber: '',
          rankId: 'lam-1',
          paperName: 'Lam đai 1',
          score: '8',
          correctCount: 8,
          totalQuestions: 10,
          startedAt: '2026-01-01T00:00:00.000Z',
          submittedAt: '2026-01-01T00:10:00.000Z',
          durationMs: 600000,
        },
        {
          id: 'b',
          fullName: 'Bình',
          candidateNumber: 'HV-02',
          rankId: 'lam-1',
          paperName: 'Lam đai 1',
          score: 9,
          correctCount: 9,
          totalQuestions: 10,
          startedAt: '2026-02-01T00:00:00.000Z',
          submittedAt: '2026-02-01T00:10:00.000Z',
          durationMs: 500000,
          dateOfBirth: '2012-03-04',
          coach: 'HLV Bình',
        },
      ],
    });

    expect(rows.map((row) => row.id)).toEqual(['b', 'a']);
    expect(rows[1]?.score).toBe(8);
    expect(rows[0]?.candidateNumber).toBe('HV-02');
    expect(rows[0]?.club).toBe('');
    expect(rows[0]?.dojo).toBe('');
    expect(rows[0]?.dateOfBirth).toBe('2012-03-04');
    expect(rows[0]?.coach).toBe('HLV Bình');
    expect(rows[1]?.dateOfBirth).toBe('');
    expect(rows[1]?.coach).toBe('');
    expect(rows[0]?.outcome).toBe('submitted');
    expect(rows[0]?.exitedAt).toBe('');
    expect(rows[1]?.outcome).toBe('submitted');
    expect(rows[0]?.mode).toBe('practice');
    expect(rows[0]).not.toHaveProperty('attemptData');
  });

  it('adds a jsonp callback without dropping the web app path', () => {
    expect(
      examResultsCallbackUrl(
        'https://script.google.com/macros/s/abc/exec',
        'pqqExamResults_1'
      )
    ).toBe('https://script.google.com/macros/s/abc/exec?callback=pqqExamResults_1');
    expect(
      examResultsCallbackUrl('https://script.google.com/macros/s/abc/exec', 'pqqExamResults_1', {
        from: '2026-09-30T17:00:00.000Z',
        to: '2026-10-01T17:00:00.000Z',
      })
    ).toBe(
      'https://script.google.com/macros/s/abc/exec?callback=pqqExamResults_1&from=2026-09-30T17%3A00%3A00.000Z&to=2026-10-01T17%3A00%3A00.000Z'
    );
  });

  it('accepts an empty list and rejects a payload that is not a list', () => {
    expect(parseExamResults({ results: [] })).toEqual([]);
    expect(() => parseExamResults({ ok: true })).toThrow('Dữ liệu kết quả không hợp lệ.');
    expect(() => parseExamResults({ results: [{ id: 'x' }] })).toThrow(
      'Dữ liệu kết quả không hợp lệ.'
    );
  });

  it('accepts a lookup that succeeds inside the wait, including after errors', async () => {
    let now = 0;
    let calls = 0;
    const found = await pollExamResult(
      async () => {
        calls += 1;
        if (calls === 1) throw new Error('offline');
        return calls >= 3;
      },
      {
        budgetMs: 10_000,
        gapMs: 1_000,
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      }
    );
    expect(found).toBe(true);
    expect(calls).toBe(3);
    expect(now).toBe(2_000);
  });

  it('stops when the lookup never succeeds before the budget', async () => {
    let now = 0;
    let calls = 0;
    const found = await pollExamResult(
      async () => {
        calls += 1;
        now += 12_000;
        return false;
      },
      {
        budgetMs: 30_000,
        gapMs: 1_000,
        now: () => now,
        sleep: async () => {},
      }
    );
    expect(found).toBe(false);
    expect(calls).toBe(3);
  });

  it('builds a candidate lookup url inside one exam session', () => {
    expect(
      examResultsCallbackUrl('https://script.google.com/macros/s/abc/exec', 'pqqExamResults_1', {
        action: 'lookupCandidate',
        examSessionId: 'KT004',
        candidateNumber: 'PQQ19001',
      })
    ).toBe(
      'https://script.google.com/macros/s/abc/exec?callback=pqqExamResults_1&action=lookupCandidate&examSessionId=KT004&candidateNumber=PQQ19001'
    );
  });

  it('reads a roster lookup and keeps the sheet birth year', () => {
    const found = parseExamLookup({
      ok: true,
      candidate: {
        examSessionId: 'KT004',
        examSessionName: 'Kỳ thi sơ đẳng, trung đẳng - CLB Vũ Minh',
        candidateNumber: 'PQQ19001',
        fullName: 'Đoàn Anh Khoa',
        club: 'CLB Trung Minh',
        address: 'Hà Nội',
        birthYear: '2015',
        gender: 'Nam',
        capDai: 'Cấp 0 - Tự Vệ Nâu Đai',
        rankId: 'nau',
      },
    });
    expect(found?.rankId).toBe('nau');
    expect(rosterCandidateSnapshot(found!)).toMatchObject({
      fullName: 'Đoàn Anh Khoa',
      dateOfBirth: '2015',
      club: 'CLB Trung Minh',
      dojo: '',
      coach: '',
      candidateNumber: 'PQQ19001',
    });
    expect(parseExamLookup({ ok: false, error: 'Không tìm thấy số báo danh trong kỳ thi này.' })).toBeNull();
  });

  it('infers official mode from the exam session when the summary omits mode', () => {
    const rows = parseExamResults({
      results: [
        {
          id: 'official-1',
          fullName: 'An',
          candidateNumber: 'PQQ19001',
          rankId: 'nau',
          paperName: 'Nâu đai',
          score: 8,
          correctCount: 8,
          totalQuestions: 10,
          startedAt: '2026-03-01T00:00:00.000Z',
          submittedAt: '2026-03-01T00:10:00.000Z',
          durationMs: 600000,
          examSessionId: 'KT004',
          examSessionName: 'Kỳ tháng 3',
          attemptData: '{"questions":[1]}',
        },
      ],
    });
    expect(rows[0]?.mode).toBe('official');
    expect(rows[0]).not.toHaveProperty('attemptData');
  });

  it('builds the summary and stored-attempt urls', () => {
    expect(
      examResultsCallbackUrl('https://script.google.com/macros/s/abc/exec', 'pqqExamResults_1', {
        action: 'listResults',
        examSessionId: 'KT004',
        from: '2026-01-01T00:00:00.000Z',
        to: '2026-02-01T00:00:00.000Z',
      })
    ).toBe(
      'https://script.google.com/macros/s/abc/exec?callback=pqqExamResults_1&action=listResults&examSessionId=KT004&from=2026-01-01T00%3A00%3A00.000Z&to=2026-02-01T00%3A00%3A00.000Z'
    );
    expect(
      examResultsCallbackUrl('https://script.google.com/macros/s/abc/exec', 'pqqExamResults_1', {
        action: 'hasAttempt',
        id: 'attempt-1',
      })
    ).toBe(
      'https://script.google.com/macros/s/abc/exec?callback=pqqExamResults_1&action=hasAttempt&id=attempt-1'
    );
  });

  it('reads only the stored flag from hasAttempt', () => {
    expect(parseStoredAttempt({ ok: true, stored: true })).toBe(true);
    expect(parseStoredAttempt({ ok: true, stored: false })).toBe(false);
    expect(() => parseStoredAttempt({ ok: false, error: 'Thiếu id bài thi.' })).toThrow(
      'Thiếu id bài thi.'
    );
    expect(() => parseStoredAttempt({ ok: true, attemptData: '{"questions":[1]}' })).toThrow(
      'Không tải được danh sách kết quả.'
    );
  });
});
