import { describe, expect, it } from 'vitest';
import {
  canAdvanceToNextCandidate,
  latestOfficialResult,
  normalizeCandidateNumber,
  type OfficialResultRef,
} from './continuous-exam';

const sessionId = 'KT006';

function result(
  candidateNumber: string,
  submittedAt: string,
  score: number,
  extra: Partial<OfficialResultRef> = {}
): OfficialResultRef {
  return {
    examSessionId: sessionId,
    candidateNumber,
    submittedAt,
    score,
    mode: 'official',
    outcome: 'submitted',
    ...extra,
  };
}

describe('continuous exam desk', () => {
  it('normalizes a scanned candidate number', () => {
    expect(normalizeCandidateNumber('  pqq19398 ')).toBe('PQQ19398');
  });

  it('keeps one session across ten candidates and blocks a repeat', () => {
    const turns = Array.from({ length: 10 }, (_, index) => ({
      examSessionId: sessionId,
      candidateNumber: `PQQ19${String(index + 1).padStart(3, '0')}`,
      attemptId: `attempt-${index + 1}`,
    }));
    const stored = turns.map((turn) =>
      result(turn.candidateNumber, `2026-12-10T08:${String(indexOf(turn)).padStart(2, '0')}:00.000Z`, 7)
    );

    expect(new Set(turns.map((turn) => turn.examSessionId)).size).toBe(1);
    expect(new Set(turns.map((turn) => turn.attemptId)).size).toBe(10);
    expect(latestOfficialResult(stored, sessionId, 'pqq19001')?.candidateNumber).toBe('PQQ19001');
    expect(latestOfficialResult(stored, 'KT004', 'PQQ19001')).toBeNull();
    expect(canAdvanceToNextCandidate('sent')).toBe(true);
    expect(canAdvanceToNextCandidate('failed')).toBe(false);
    expect(canAdvanceToNextCandidate('pending')).toBe(false);
    expect(canAdvanceToNextCandidate(null)).toBe(false);
  });

  it('uses the newest official result and ignores another session', () => {
    const rows = [
      result('PQQ19398', '2026-12-10T08:00:00.000Z', 4),
      result('PQQ19398', '2026-12-10T09:00:00.000Z', 8),
      result('PQQ19398', '2026-12-10T10:00:00.000Z', 1, {
        examSessionId: 'KT005',
      }),
      result('PQQ19398', '2026-12-10T11:00:00.000Z', 10, { mode: 'practice' }),
    ];
    expect(latestOfficialResult(rows, sessionId, 'PQQ19398')).toMatchObject({
      score: 8,
      submittedAt: '2026-12-10T09:00:00.000Z',
    });
  });
});

function indexOf(turn: { candidateNumber: string }): number {
  return Number(turn.candidateNumber.slice(-2));
}
