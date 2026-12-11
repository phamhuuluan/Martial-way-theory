export const CONTINUOUS_EXAM_KEY = 'pqq-continuous-exam-v1';

export interface ContinuousExamDesk {
  examSessionId: string;
  examSessionName: string;
  active: boolean;
}

export function normalizeCandidateNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function readContinuousExam(): ContinuousExamDesk | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(CONTINUOUS_EXAM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ContinuousExamDesk>;
    const examSessionId = parsed.examSessionId?.trim() ?? '';
    if (!examSessionId) return null;
    return {
      examSessionId,
      examSessionName: parsed.examSessionName?.trim() ?? '',
      active: parsed.active === true,
    };
  } catch {
    return null;
  }
}

export function writeContinuousExam(desk: ContinuousExamDesk): void {
  if (typeof sessionStorage === 'undefined') return;
  const examSessionId = desk.examSessionId.trim();
  if (!examSessionId) return;
  sessionStorage.setItem(
    CONTINUOUS_EXAM_KEY,
    JSON.stringify({
      examSessionId,
      examSessionName: desk.examSessionName.trim(),
      active: desk.active === true,
    })
  );
}

export function pauseContinuousExam(): void {
  const current = readContinuousExam();
  if (!current) return;
  writeContinuousExam({ ...current, active: false });
}

/** Chỉ chuyển thí sinh khi bản ghi của lượt này đã có trên máy chủ. */
export function canAdvanceToNextCandidate(status: string | null | undefined): boolean {
  return status === 'sent';
}
