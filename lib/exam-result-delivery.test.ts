import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExamAttempt } from '@/types/exam';
import {
  beaconPendingExamResults,
  deliverExamResult,
  EXAM_RESULT_DELIVERY_KEY,
  queueExamResult,
  readExamResultDelivery,
  resumeExamResultDeliveries,
} from '@/lib/exam-result-delivery';
import type { ExamResultRecord } from '@/lib/exam-results';

function attempt(id: string, score = 8): ExamAttempt {
  return {
    id,
    mode: 'official',
    candidate: {
      fullName: 'Nguyễn Văn An',
      dateOfBirth: '2010-05-02',
      club: 'CLB Phật Quang',
      dojo: 'Võ đường Phật Quang',
      coach: 'Nguyễn Văn HLV',
    },
    rankId: 'nau',
    beltId: 'brown',
    startedAt: '2026-01-01T00:00:00.000Z',
    submittedAt: '2026-01-01T00:10:00.000Z',
    durationMs: 600000,
    timeLimitMs: 1200000,
    autoSubmitted: false,
    totalQuestions: 10,
    correctCount: score,
    incorrectCount: 10 - score,
    unansweredCount: 0,
    score,
    questions: [],
    outcome: 'submitted',
    examSessionId: 'KT006',
    examSessionName: 'Kỳ thi sơ đẳng, trung đẳng - VĐ Thắng Quang',
  };
}

function storage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('window', {
    localStorage: storage(),
    dispatchEvent: () => true,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_EXAM_RESULTS_URL;
});

describe('exam result delivery', () => {
  it('does not queue an official result that has no exam session', () => {
    expect(queueExamResult({ ...attempt('no-session'), examSessionId: '' })).toBeNull();
    expect(readExamResultDelivery('no-session')).toBeNull();
  });

  it('keeps the first scored record and sends that same payload', async () => {
    queueExamResult(attempt('score-lock', 8));
    queueExamResult(attempt('score-lock', 1));
    const send = vi.fn(async (record: ExamResultRecord) => {
      expect(record.score).toBe(8);
      expect(record.correctCount).toBe(8);
      expect(record.id).toBe('score-lock');
    });

    await expect(deliverExamResult('score-lock', { send })).resolves.toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
    expect(readExamResultDelivery('score-lock')?.status).toBe('sent');
    expect(readExamResultDelivery('score-lock')?.record.score).toBe(8);
  });

  it('sends once when submit is triggered repeatedly', async () => {
    queueExamResult(attempt('rapid'));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const send = async () => {
      calls += 1;
      await gate;
    };

    const first = deliverExamResult('rapid', { send });
    const second = deliverExamResult('rapid', { send });
    expect(calls).toBe(1);
    expect(readExamResultDelivery('rapid')?.status).toBe('sending');
    release();
    await Promise.all([first, second]);
    expect(calls).toBe(1);
    expect(readExamResultDelivery('rapid')?.status).toBe('sent');
  });

  it('keeps the score when sending fails and retries the same record', async () => {
    queueExamResult(attempt('retry', 6));
    const payloads: ExamResultRecord[] = [];
    const send = vi.fn(async (record: ExamResultRecord) => {
      payloads.push(record);
      if (payloads.length === 1) throw new Error('timeout');
    });

    await expect(deliverExamResult('retry', { send })).resolves.toBe('failed');
    expect(readExamResultDelivery('retry')).toMatchObject({
      status: 'failed',
      record: { id: 'retry', score: 6, correctCount: 6 },
    });

    await expect(deliverExamResult('retry', { send })).resolves.toBe('sent');
    expect(send).toHaveBeenCalledTimes(2);
    expect(payloads[1]).toEqual(payloads[0]);
    expect(readExamResultDelivery('retry')?.status).toBe('sent');
  });

  it('does not send a result that was already stored after the page closed', async () => {
    queueExamResult(attempt('beacon'));
    process.env.NEXT_PUBLIC_EXAM_RESULTS_URL = 'https://script.google.com/macros/s/abc/exec';
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal('navigator', { sendBeacon });

    beaconPendingExamResults();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(readExamResultDelivery('beacon')).toMatchObject({ status: 'pending', beaconed: true });

    const send = vi.fn();
    await expect(
      deliverExamResult('beacon', { send, confirm: async () => true })
    ).resolves.toBe('sent');
    expect(send).not.toHaveBeenCalled();
  });

  it('posts again after a beacon when the server does not have the result yet', async () => {
    queueExamResult(attempt('beacon-miss', 4));
    process.env.NEXT_PUBLIC_EXAM_RESULTS_URL = 'https://script.google.com/macros/s/abc/exec';
    vi.stubGlobal('navigator', { sendBeacon: () => true });
    beaconPendingExamResults();

    const send = vi.fn(async (record: ExamResultRecord) => {
      expect(record.score).toBe(4);
    });
    await expect(
      deliverExamResult('beacon-miss', { send, confirm: async () => false })
    ).resolves.toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('resumes a stored result after reload and ignores one already sent', async () => {
    queueExamResult(attempt('reload', 9));
    queueExamResult(attempt('done', 10));
    await deliverExamResult('done', { send: async () => {} });

    const raw = window.localStorage.getItem(EXAM_RESULT_DELIVERY_KEY);
    expect(raw).toContain('reload');
    const send = vi.fn(async (record: ExamResultRecord) => {
      expect(record.id).toBe('reload');
      expect(record.score).toBe(9);
    });

    await resumeExamResultDeliveries({ send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(readExamResultDelivery('reload')?.status).toBe('sent');
    expect(readExamResultDelivery('done')?.status).toBe('sent');
  });
});
