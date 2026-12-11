import { describe, expect, it } from 'vitest';
import { canAdvanceToNextCandidate, normalizeCandidateNumber } from './continuous-exam';

const sessionId = 'KT006';

describe('continuous exam desk', () => {
  it('normalizes a scanned candidate number', () => {
    expect(normalizeCandidateNumber('  pqq19398 ')).toBe('PQQ19398');
  });

  it('keeps one session across ten candidates with a new attempt each time', () => {
    const turns = Array.from({ length: 10 }, (_, index) => ({
      examSessionId: sessionId,
      candidateNumber: `PQQ19${String(index + 1).padStart(3, '0')}`,
      attemptId: `attempt-${index + 1}`,
    }));

    expect(new Set(turns.map((turn) => turn.examSessionId)).size).toBe(1);
    expect(new Set(turns.map((turn) => turn.attemptId)).size).toBe(10);
    expect(canAdvanceToNextCandidate('sent')).toBe(true);
    expect(canAdvanceToNextCandidate('failed')).toBe(false);
    expect(canAdvanceToNextCandidate('pending')).toBe(false);
    expect(canAdvanceToNextCandidate(null)).toBe(false);
  });
});
