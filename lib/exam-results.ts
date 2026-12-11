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
  endpoint.searchParams.set('cb', callbackName);
  if (query?.action) endpoint.searchParams.set('action', query.action);
  if (query?.id) endpoint.searchParams.set('id', query.id);
  if (query?.examSessionId) endpoint.searchParams.set('examSessionId', query.examSessionId);
  if (query?.candidateNumber) endpoint.searchParams.set('candidateNumber', query.candidateNumber);
  if (query?.from) endpoint.searchParams.set('from', query.from);
  if (query?.to) endpoint.searchParams.set('to', query.to);
  return endpoint.toString();
}

function loadExamResults(url: string, query?: ExamResultQuery, timeoutMs = 15_000): Promise<unknown> {
  const callbackName = `pqqExamResults_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(() => {
      cleanup();
      reject(Object.assign(new Error(LOAD_ERROR), { timeout: true }));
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

export async function fetchExamResults(
  query?: ExamResultQuery,
  timeoutMs?: number
): Promise<ExamResultRecord[]> {
  const payload = await loadExamResults(requireUrl(), query, timeoutMs);
  if (
    payload &&
    typeof payload === 'object' &&
    'ok' in payload &&
    (payload as { ok?: unknown }).ok === false
  ) {
    throw new Error(LOAD_ERROR);
  }

  try {
    return parseExamResults(payload);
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

const LOOKUP_CONNECTION_ERROR = 'Không kết nối được để tra cứu số báo danh. Hãy thử lại.';
const LOOKUP_TIMEOUT_ERROR = 'Tra cứu số báo danh mất quá lâu. Hãy thử lại.';
const lookupFlights = new Map<string, Promise<ExamLookup>>();

async function lookupExamCandidateOnce(
  examSessionId: string,
  candidateNumber: string
): Promise<ExamLookup> {
  let payload: unknown;
  try {
    payload = await loadExamResults(requireUrl(), {
      action: 'lookupCandidate',
      examSessionId,
      candidateNumber,
    });
  } catch (error) {
    if (error && typeof error === 'object' && (error as { timeout?: boolean }).timeout) {
      throw new Error(LOOKUP_TIMEOUT_ERROR);
    }
    throw new Error(LOOKUP_CONNECTION_ERROR);
  }
  if (payload && typeof payload === 'object' && (payload as { ok?: unknown }).ok === false) {
    const message = text((payload as { error?: unknown }).error)?.trim();
    throw new Error(message || LOOKUP_CONNECTION_ERROR);
  }
  const found = parseExamLookup(payload);
  if (!found) throw new Error(INVALID_ERROR);
  return found;
}

export function lookupExamCandidate(
  examSessionId: string,
  candidateNumber: string
): Promise<ExamLookup> {
  const number = candidateNumber.trim().toUpperCase();
  const key = `${examSessionId}\0${number}`;
  const current = lookupFlights.get(key);
  if (current) return current;
  const flight = lookupExamCandidateOnce(examSessionId, number).finally(() => {
    lookupFlights.delete(key);
  });
  lookupFlights.set(key, flight);
  return flight;
}

const SESSION_LOAD_ERROR = 'Không tải được danh sách kỳ thi.';
const LOOKUP_MEMORY_KEY = 'pqq-official-lookup';

export function rememberExamLookup(found: ExamLookup): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(LOOKUP_MEMORY_KEY, JSON.stringify(found));
}

export function forgetExamLookup(): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(LOOKUP_MEMORY_KEY);
}

export function recallExamLookup(examSessionId: string, candidateNumber: string): ExamLookup | null {
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem(LOOKUP_MEMORY_KEY);
  if (!raw) return null;
  try {
    const found = parseExamLookup({ ok: true, candidate: JSON.parse(raw) });
    if (!found) return null;
    if (
      found.examSessionId !== examSessionId ||
      found.candidateNumber.toUpperCase() !== candidateNumber.trim().toUpperCase()
    ) {
      return null;
    }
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

const SESSION_FRESH_MS = 60_000;
const SESSION_CACHE_KEY = 'pqq-exam-sessions-v1';

interface SessionCacheEntry {
  savedAt: number;
  sessions: ExamSession[];
}

let sessionMemory: SessionCacheEntry | null = null;
let sessionFlight: Promise<ExamSession[]> | null = null;

function readSessionCache(): SessionCacheEntry | null {
  if (sessionMemory) return sessionMemory;
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionCacheEntry;
    if (!parsed || !Array.isArray(parsed.sessions) || typeof parsed.savedAt !== 'number') return null;
    sessionMemory = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function writeSessionCache(sessions: ExamSession[]): void {
  sessionMemory = { savedAt: Date.now(), sessions };
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(sessionMemory));
  } catch {
    // Bộ nhớ trình duyệt đầy thì vẫn giữ bản trong bộ nhớ phiên.
  }
}

export function peekExamSessions(): ExamSession[] | null {
  return readSessionCache()?.sessions ?? null;
}

export function resetExamQueryCache(): void {
  sessionMemory = null;
  sessionFlight = null;
  lookupFlights.clear();
  if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_CACHE_KEY);
}

export function isCandidateNumberQuery(value: string): boolean {
  return /^[A-Za-z]{2,}[A-Za-z0-9-]*\d{3}$/.test(value.trim());
}

export function fetchExamSessions(options?: { refresh?: boolean }): Promise<ExamSession[]> {
  const cached = readSessionCache();
  const fresh = cached !== null && Date.now() - cached.savedAt < SESSION_FRESH_MS;
  if (!options?.refresh && fresh && cached) return Promise.resolve(cached.sessions);
  if (!sessionFlight) {
    sessionFlight = fetchExamSessionsOnce(15_000)
      .then((sessions) => {
        writeSessionCache(sessions);
        return sessions;
      })
      .finally(() => {
        sessionFlight = null;
      });
  }
  return sessionFlight;
}

export async function fetchExamAttemptData(id: string, timeoutMs?: number): Promise<ExamAttempt | null> {
  const payload = await loadExamResults(requireUrl(), { action: 'getAttemptData', id }, timeoutMs);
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

function resultWindow(submittedAt: string): ExamResultQuery | undefined {
  const submitted = Date.parse(submittedAt);
  if (!Number.isFinite(submitted)) return undefined;
  return {
    from: new Date(submitted - 60_000).toISOString(),
    to: new Date(submitted + 24 * 60 * 60 * 1000).toISOString(),
  };
}

export async function findStoredExamResult(
  record: ExamResultRecord,
  timeoutMs = 15_000
): Promise<boolean> {
  try {
    if (await fetchExamAttemptData(record.id, timeoutMs)) return true;
  } catch {
    return false;
  }

  try {
    const results = await fetchExamResults(resultWindow(record.submittedAt), timeoutMs);
    return results.some((row) => row.id === record.id);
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
      const saved = await fetchExamAttemptData(record.id, remaining);
      return saved !== null;
    },
    { budgetMs: EXAM_RESULT_CONFIRM_MS }
  );
  if (found) return;

  const results = await fetchExamResults(resultWindow(record.submittedAt), 8_000);
  if (!results.some((row) => row.id === record.id)) {
    throw new Error(SAVE_ERROR);
  }
}
