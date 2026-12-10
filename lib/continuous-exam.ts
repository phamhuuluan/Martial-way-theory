export const CONTINUOUS_EXAM_KEY = 'pqq-continuous-exam-v1';

export interface ContinuousExamDesk {
  examSessionId: string;
  examSessionName: string;
  active: boolean;
}

export interface OfficialResultRef {
  examSessionId: string;
  candidateNumber: string;
  submittedAt: string;
  score: number;
  outcome?: string;
  mode?: string;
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

/** Bản ghi chính thức mới nhất của đúng kỳ và đúng số báo danh. */
export function latestOfficialResult(
  rows: OfficialResultRef[],
  examSessionId: string,
  candidateNumber: string
): OfficialResultRef | null {
  const sessionId = examSessionId.trim();
  const number = normalizeCandidateNumber(candidateNumber);
  if (!sessionId || !number) return null;
  let latest: OfficialResultRef | null = null;
  for (const row of rows) {
    if (row.mode && row.mode !== 'official') continue;
    if (row.examSessionId !== sessionId) continue;
    if (normalizeCandidateNumber(row.candidateNumber) !== number) continue;
    if (!latest || row.submittedAt > latest.submittedAt) latest = row;
  }
  return latest;
}

/** Chỉ chuyển thí sinh khi bản ghi của lượt này đã có trên máy chủ. */
export function canAdvanceToNextCandidate(status: string | null | undefined): boolean {
  return status === 'sent';
}
