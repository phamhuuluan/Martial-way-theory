import { getExamLevelName } from '@/lib/exam-config';
import type { ExamAttempt, ExamCandidateSnapshot } from '@/types/exam';

export const ADMIN_EXAM_CANDIDATE: ExamCandidateSnapshot = {
  fullName: 'admin',
  dateOfBirth: '',
  club: '',
  dojo: '',
  coach: '',
  candidateNumber: 'admin',
};

export interface ExamResultQuery {
  /** ISO inclusive lower bound on submittedAt. */
  from?: string;
  /** ISO exclusive upper bound on submittedAt. */
  to?: string;
  action?: string;
  id?: string;
  examSessionId?: string;
  candidateNumber?: string;
}

export interface ExamLookup {
  examSessionId: string;
  examSessionName: string;
  candidateNumber: string;
  fullName: string;
  club: string;
  address: string;
  birthYear: string;
  gender: string;
  capDai: string;
  rankId: string;
}

export interface ExamSession {
  id: string;
  name: string;
  status: boolean;
  createdAt: string;
}

export interface ExamResultRecord {
  id: string;
  fullName: string;
  candidateNumber: string;
  rankId: string;
  paperName: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  startedAt: string;
  submittedAt: string;
  durationMs: number;
  /** Lượt nộp trước khi sheet có cột tương ứng để trống. */
  club: string;
  dojo: string;
  dateOfBirth: string;
  coach: string;
  /** Bài cũ trên sheet không có cột này được coi là đã nộp. */
  outcome: 'submitted' | 'exited';
  exitedAt: string;
  examSessionId: string;
  examSessionName: string;
  /** Bài cũ không có cột này: có kỳ thi là official, không có kỳ là practice. */
  mode: 'practice' | 'official';
  attemptData?: string;
}

const CONFIG_ERROR = 'Chưa cấu hình địa chỉ lưu kết quả.';
const LOAD_ERROR = 'Không tải được danh sách kết quả.';
const SAVE_ERROR = 'Không lưu được kết quả. Hãy thử lại.';
const INVALID_ERROR = 'Dữ liệu kết quả không hợp lệ.';

export function examResultsUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_EXAM_RESULTS_URL?.trim();
  return url ? url : null;
}

export function toExamResultRecord(attempt: ExamAttempt): ExamResultRecord {
  return {
    id: attempt.id,
    fullName: attempt.candidate.fullName.trim(),
    candidateNumber: attempt.candidate.candidateNumber?.trim() ?? '',
    rankId: attempt.rankId,
    paperName: getExamLevelName(attempt.rankId),
    score: attempt.score,
    correctCount: attempt.correctCount,
    totalQuestions: attempt.totalQuestions,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    durationMs: attempt.durationMs,
    club: attempt.candidate.club.trim(),
    dojo: attempt.candidate.dojo.trim(),
    dateOfBirth: attempt.candidate.dateOfBirth.trim(),
    coach: attempt.candidate.coach?.trim() ?? '',
    outcome: attempt.outcome === 'exited' ? 'exited' : 'submitted',
    exitedAt: attempt.exitedAt?.trim() ?? '',
    examSessionId: attempt.examSessionId?.trim() ?? '',
    examSessionName: attempt.examSessionName?.trim() ?? '',
    mode: attempt.mode,
    attemptData: JSON.stringify(attempt),
  };
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function text(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function parseRecord(value: unknown): ExamResultRecord | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id)?.trim() ?? '';
  const fullName = text(row.fullName)?.trim() ?? '';
  const candidateNumber = text(row.candidateNumber)?.trim() ?? null;
  const rankId = text(row.rankId)?.trim() ?? '';
  const paperName = text(row.paperName)?.trim() ?? '';
  const startedAt = text(row.startedAt)?.trim() ?? '';
  const submittedAt = text(row.submittedAt)?.trim() ?? '';
  const club = text(row.club)?.trim() ?? '';
  const dojo = text(row.dojo)?.trim() ?? '';
  const dateOfBirth = text(row.dateOfBirth)?.trim() ?? '';
  const coach = text(row.coach)?.trim() ?? '';
  const outcomeText = text(row.outcome)?.trim() ?? '';
  const exitedAt = text(row.exitedAt)?.trim() ?? '';
  const examSessionId = text(row.examSessionId)?.trim() ?? '';
  const examSessionName = text(row.examSessionName)?.trim() ?? '';
  const modeText = text(row.mode)?.trim() ?? '';
  const mode =
    modeText === 'practice' || modeText === 'official'
      ? modeText
      : examSessionId
        ? 'official'
        : 'practice';
  const score = finiteNumber(row.score);
  const correctCount = finiteNumber(row.correctCount);
  const totalQuestions = finiteNumber(row.totalQuestions);
  const durationMs = finiteNumber(row.durationMs);

  if (
    !id ||
    !fullName ||
    candidateNumber === null ||
    !rankId ||
    !paperName ||
    !startedAt ||
    !submittedAt ||
    score === null ||
    correctCount === null ||
    totalQuestions === null ||
    durationMs === null
  ) {
    return null;
  }

  return {
    id,
    fullName,
    candidateNumber,
    rankId,
    paperName,
    score,
    correctCount,
    totalQuestions,
    startedAt,
    submittedAt,
    durationMs,
    club,
    dojo,
    dateOfBirth,
    coach,
    outcome: outcomeText === 'exited' ? 'exited' : 'submitted',
    exitedAt,
    examSessionId,
    examSessionName,
    mode,
  };
}

export function parseExamResults(payload: unknown): ExamResultRecord[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === 'object' &&
        Array.isArray((payload as { results?: unknown }).results)
      ? (payload as { results: unknown[] }).results
      : null;

  if (!rows) throw new Error(INVALID_ERROR);

  const records = rows
    .map(parseRecord)
    .filter((row): row is ExamResultRecord => row !== null);

  if (rows.length > 0 && records.length === 0) throw new Error(INVALID_ERROR);

  return records.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

function requireUrl(): string {
  const url = examResultsUrl();
  if (!url) throw new Error(CONFIG_ERROR);
  return url;
}

export function examResultsCallbackUrl(
  url: string,
  callbackName: string,
  query?: ExamResultQuery
): string {
  const endpoint = new URL(url);
  endpoint.searchParams.set('callback', callbackName);
  if (query?.action) endpoint.searchParams.set('action', query.action);
  if (query?.id) endpoint.searchParams.set('id', query.id);
  if (query?.examSessionId) endpoint.searchParams.set('examSessionId', query.examSessionId);
  if (query?.candidateNumber) endpoint.searchParams.set('candidateNumber', query.candidateNumber);
  if (query?.from) endpoint.searchParams.set('from', query.from);
  if (query?.to) endpoint.searchParams.set('to', query.to);
  return endpoint.toString();
}

function loadExamResultsOnce(url: string, query: ExamResultQuery | undefined, timeoutMs: number): Promise<unknown> {
  const callbackName = `pqqExamResults_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(LOAD_ERROR));
    }, Math.max(1, timeoutMs));

    const callbacks = window as unknown as Record<string, unknown>;
    const cleanup = () => {
      window.clearTimeout(timer);
      delete callbacks[callbackName];
      script.remove();
    };

    callbacks[callbackName] = (payload: unknown) => {
      cleanup();
      resolve(payload);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error(LOAD_ERROR));
    };
    script.src = examResultsCallbackUrl(url, callbackName, query);
    document.head.appendChild(script);
  });
}

function loadExamResults(url: string, query?: ExamResultQuery, timeoutMs = 20_000): Promise<unknown> {
  return loadExamResultsOnce(url, query, timeoutMs).catch(() => loadExamResultsOnce(url, query, timeoutMs));
}

export async function fetchExamResults(
  query?: ExamResultQuery,
  timeoutMs?: number
): Promise<ExamResultRecord[]> {
  const payload = await loadExamResults(
    requireUrl(),
    { ...query, action: 'listResults' },
    timeoutMs
  );
  if (
    payload &&
    typeof payload === 'object' &&
    'ok' in payload &&
    (payload as { ok?: unknown }).ok === false
  ) {
    throw new Error(LOAD_ERROR);
  }

  try {
    return parseExamResults(payload).filter((row) => row.mode === 'official');
  } catch (error) {
    if (error instanceof Error && error.message === INVALID_ERROR) throw error;
    throw new Error(LOAD_ERROR);
  }
}

export function parseExamLookup(payload: unknown): ExamLookup | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as { ok?: unknown; candidate?: unknown };
  if (body.ok !== true || !body.candidate || typeof body.candidate !== 'object') return null;
  const row = body.candidate as Record<string, unknown>;
  const examSessionId = text(row.examSessionId)?.trim() ?? '';
  const examSessionName = text(row.examSessionName)?.trim() ?? '';
  const candidateNumber = text(row.candidateNumber)?.trim() ?? '';
  const fullName = text(row.fullName)?.trim() ?? '';
  const capDai = text(row.capDai)?.trim() ?? '';
  const rankId = text(row.rankId)?.trim() ?? '';
  if (!examSessionId || !candidateNumber || !fullName || !capDai || !rankId) return null;
  return {
    examSessionId,
    examSessionName,
    candidateNumber,
    fullName,
    club: text(row.club)?.trim() ?? '',
    address: text(row.address)?.trim() ?? '',
    birthYear: text(row.birthYear)?.trim() ?? '',
    gender: text(row.gender)?.trim() ?? '',
    capDai,
    rankId,
  };
}

export function rosterCandidateSnapshot(found: ExamLookup): ExamCandidateSnapshot {
  return {
    fullName: found.fullName,
    dateOfBirth: found.birthYear,
    club: found.club,
    dojo: '',
    coach: '',
    candidateNumber: found.candidateNumber,
  };
}

export async function lookupExamCandidate(
  examSessionId: string,
  candidateNumber: string
): Promise<ExamLookup> {
  const payload = await loadExamResults(requireUrl(), {
    action: 'lookupCandidate',
    examSessionId,
    candidateNumber,
  });
  if (payload && typeof payload === 'object' && (payload as { ok?: unknown }).ok === false) {
    const message = text((payload as { error?: unknown }).error)?.trim();
    throw new Error(message || LOAD_ERROR);
  }
  const found = parseExamLookup(payload);
  if (!found) throw new Error(INVALID_ERROR);
  return found;
}

const SESSION_LOAD_ERROR = 'Không tải được danh sách kỳ thi.';
const LOOKUP_MEMORY_KEY = 'pqq-official-lookup';

export function rememberExamLookup(found: ExamLookup): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(LOOKUP_MEMORY_KEY, JSON.stringify(found));
}

export function recallExamLookup(examSessionId: string, candidateNumber: string): ExamLookup | null {
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem(LOOKUP_MEMORY_KEY);
  if (!raw) return null;
  try {
    const found = parseExamLookup({ ok: true, candidate: JSON.parse(raw) });
    if (!found) return null;
    if (found.examSessionId !== examSessionId || found.candidateNumber !== candidateNumber) return null;
    return found;
  } catch {
    return null;
  }
}

async function fetchExamSessionsOnce(timeoutMs: number): Promise<ExamSession[]> {
  const payload = await loadExamResults(requireUrl(), { action: 'getExamSessions' }, timeoutMs);
  if (payload && typeof payload === 'object' && (payload as { ok?: unknown }).ok === false) {
    const message = text((payload as { error?: unknown }).error)?.trim();
    throw new Error(message || SESSION_LOAD_ERROR);
  }

  const payloadObj = payload as { examSessions?: unknown[] };
  if (!payloadObj || !Array.isArray(payloadObj.examSessions)) {
    throw new Error(SESSION_LOAD_ERROR);
  }

  return payloadObj.examSessions.map((row: any) => ({
    id: text(row.id)?.trim() ?? '',
    name: text(row.name)?.trim() ?? '',
    status: row.status === true || String(row.status).toLowerCase() === 'true',
    createdAt: text(row.createdAt)?.trim() ?? '',
  }));
}

export async function fetchExamSessions(): Promise<ExamSession[]> {
  return fetchExamSessionsOnce(12_000);
}

export async function fetchExamAttemptData(id: string, timeoutMs?: number): Promise<ExamAttempt | null> {
  const url = requireUrl();
  const endpoint = new URL(url);
  endpoint.searchParams.set('action', 'getAttemptData');
  endpoint.searchParams.set('id', id);
  const payload = await loadExamResults(endpoint.toString(), undefined, timeoutMs);
  if (
    payload &&
    typeof payload === 'object' &&
    'ok' in payload &&
    (payload as { ok?: unknown }).ok === true
  ) {
    const attemptData = (payload as { attemptData?: string }).attemptData;
    if (attemptData) {
      try {
        return JSON.parse(attemptData) as ExamAttempt;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function postExamResultForm(url: string, record: ExamResultRecord): Promise<void> {
  return new Promise((resolve) => {
    const frameName = `pqq-exam-post-${record.id}`;
    const iframe = document.createElement('iframe');
    iframe.name = frameName;
    iframe.hidden = true;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = url;
    form.target = frameName;
    form.acceptCharset = 'UTF-8';
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'payload';
    input.value = JSON.stringify(record);
    form.append(input);
    document.body.append(iframe, form);
    form.submit();
    window.setTimeout(() => {
      form.remove();
      iframe.remove();
      resolve();
    }, 2500);
  });
}

export function postExamResultBeacon(record: ExamResultRecord): boolean {
  const url = examResultsUrl();
  if (!url || typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return false;
  const body = new Blob([JSON.stringify(record)], { type: 'text/plain;charset=UTF-8' });
  return navigator.sendBeacon(url, body);
}

/** Chờ bản ghi xuất hiện. API chậm trong khoảng này vẫn tính là gửi được. */
export const EXAM_RESULT_CONFIRM_MS = 35_000;

export async function pollExamResult(
  lookup: () => Promise<boolean>,
  options?: {
    budgetMs?: number;
    gapMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  }
): Promise<boolean> {
  const budgetMs = options?.budgetMs ?? EXAM_RESULT_CONFIRM_MS;
  const gapMs = options?.gapMs ?? 1_500;
  const now = options?.now ?? Date.now;
  const sleep =
    options?.sleep ??
    ((ms: number) => new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    }));
  const deadline = now() + budgetMs;

  while (now() < deadline) {
    try {
      if (await lookup()) return true;
    } catch {
      // Mất mạng hoặc script quá hạn: còn thời gian thì hỏi lại.
    }
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await sleep(Math.min(gapMs, remaining));
  }

  return false;
}

export function parseStoredAttempt(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') throw new Error(LOAD_ERROR);
  const body = payload as { ok?: unknown; stored?: unknown; error?: unknown };
  if (body.ok === false) {
    const message = text(body.error)?.trim();
    throw new Error(message || LOAD_ERROR);
  }
  if (body.stored === true) return true;
  if (body.stored === false) return false;
  throw new Error(LOAD_ERROR);
}

export async function fetchAttemptStored(id: string, timeoutMs?: number): Promise<boolean> {
  const payload = await loadExamResults(requireUrl(), { action: 'hasAttempt', id }, timeoutMs);
  return parseStoredAttempt(payload);
}

export async function findStoredExamResult(
  record: ExamResultRecord,
  timeoutMs = 15_000
): Promise<boolean> {
  try {
    return await fetchAttemptStored(record.id, timeoutMs);
  } catch {
    return false;
  }
}

export async function postExamResult(record: ExamResultRecord): Promise<void> {
  const url = requireUrl();
  await postExamResultForm(url, record);

  const deadline = Date.now() + EXAM_RESULT_CONFIRM_MS;
  const found = await pollExamResult(
    async () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return false;
      return fetchAttemptStored(record.id, remaining);
    },
    { budgetMs: EXAM_RESULT_CONFIRM_MS }
  );
  if (!found) throw new Error(SAVE_ERROR);
}
