import type { ExamAttempt } from '@/types/exam';
import {
  findStoredExamResult,
  postExamResult,
  postExamResultBeacon,
  toExamResultRecord,
  type ExamResultRecord,
} from '@/lib/exam-results';

export const EXAM_RESULT_DELIVERY_KEY = 'pqq-theory-exam-delivery-v1';
export const EXAM_RESULT_DELIVERY_EVENT = 'pqq-exam-delivery-changed';

export type ExamResultDeliveryStatus = 'pending' | 'sending' | 'sent' | 'failed';

export interface ExamResultDelivery {
  record: ExamResultRecord;
  status: ExamResultDeliveryStatus;
  beaconed: boolean;
  owner?: string;
  updatedAt: string;
}

export interface ExamResultDeliveryPorts {
  send?: (record: ExamResultRecord) => Promise<void>;
  confirm?: (record: ExamResultRecord) => Promise<boolean>;
}

const pageOwner = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const inflight = new Map<string, Promise<ExamResultDeliveryStatus>>();
let memory: Record<string, ExamResultDelivery> | null = null;

function isStatus(value: unknown): value is ExamResultDeliveryStatus {
  return value === 'pending' || value === 'sending' || value === 'sent' || value === 'failed';
}

function sanitize(raw: unknown): Record<string, ExamResultDelivery> {
  if (!raw || typeof raw !== 'object') return {};
  const items = (raw as { items?: unknown }).items;
  if (!items || typeof items !== 'object') return {};

  const out: Record<string, ExamResultDelivery> = {};
  for (const [id, value] of Object.entries(items)) {
    if (!value || typeof value !== 'object') continue;
    const row = value as Partial<ExamResultDelivery>;
    if (!row.record || row.record.id !== id || !isStatus(row.status)) continue;
    out[id] = {
      record: row.record,
      status: row.status,
      beaconed: row.beaconed === true,
      owner: typeof row.owner === 'string' ? row.owner : undefined,
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : '',
    };
  }
  return out;
}

function readMap(): Record<string, ExamResultDelivery> {
  if (typeof window === 'undefined') return memory ?? {};

  try {
    const raw = window.localStorage.getItem(EXAM_RESULT_DELIVERY_KEY);
    if (!raw) {
      memory = {};
      return memory;
    }
    memory = sanitize(JSON.parse(raw));
    return memory;
  } catch {
    return memory ?? {};
  }
}

function writeMap(items: Record<string, ExamResultDelivery>): void {
  memory = items;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        EXAM_RESULT_DELIVERY_KEY,
        JSON.stringify({ version: 1, items })
      );
    } catch {
      // Giữ bản trong bộ nhớ khi trình duyệt chặn localStorage.
    }
    window.dispatchEvent(new Event(EXAM_RESULT_DELIVERY_EVENT));
  }
}

export function readExamResultDelivery(id: string): ExamResultDelivery | null {
  return readMap()[id] ?? null;
}

function updateEntry(id: string, patch: Partial<ExamResultDelivery>): ExamResultDelivery | null {
  const items = readMap();
  const current = items[id];
  if (!current) return null;
  if (current.status === 'sent' && patch.status && patch.status !== 'sent') return current;

  const next: ExamResultDelivery = {
    ...current,
    ...patch,
    record: current.record,
    updatedAt: new Date().toISOString(),
  };
  writeMap({ ...items, [id]: next });
  return next;
}

function dropResult(id: string): void {
  const items = readMap();
  if (!items[id]) return;
  delete items[id];
  writeMap(items);
}

/** Giữ nguyên bản ghi đã tạo. Gửi lại không tính điểm lần nữa và không đổi id. Bài ôn luyện chỉ ở trên máy. */
export function queueExamResult(attempt: ExamAttempt): ExamResultDelivery | null {
  if (attempt.mode !== 'official') return null;
  const items = readMap();
  const existing = items[attempt.id];
  if (existing) return existing;

  const next: ExamResultDelivery = {
    record: toExamResultRecord(attempt),
    status: 'pending',
    beaconed: false,
    updatedAt: new Date().toISOString(),
  };
  writeMap({ ...items, [attempt.id]: next });
  return next;
}

function resolvePorts(ports?: ExamResultDeliveryPorts): {
  send: (record: ExamResultRecord) => Promise<void>;
  confirm: (record: ExamResultRecord) => Promise<boolean>;
} {
  return {
    send: ports?.send ?? postExamResult,
    confirm: ports?.confirm ?? ((record) => findStoredExamResult(record)),
  };
}

async function run(
  id: string,
  ports: {
    send: (record: ExamResultRecord) => Promise<void>;
    confirm: (record: ExamResultRecord) => Promise<boolean>;
  }
): Promise<ExamResultDeliveryStatus> {
  const entry = readExamResultDelivery(id);
  if (!entry) return 'failed';
  if (entry.record.mode !== 'official') {
    dropResult(id);
    return 'sent';
  }
  if (entry.status === 'sent') return 'sent';

  updateEntry(id, { status: 'sending', owner: pageOwner });

  try {
    if (entry.beaconed) {
      let stored = false;
      try {
        stored = await ports.confirm(entry.record);
      } catch {
        stored = false;
      }
      if (stored) {
        updateEntry(id, { status: 'sent', owner: pageOwner });
        return 'sent';
      }
    }

    await ports.send(entry.record);
    updateEntry(id, { status: 'sent', owner: pageOwner });
    return 'sent';
  } catch {
    if (readExamResultDelivery(id)?.status === 'sent') return 'sent';
    updateEntry(id, { status: 'failed', owner: pageOwner });
    return 'failed';
  }
}

export function deliverExamResult(
  id: string,
  ports?: ExamResultDeliveryPorts
): Promise<ExamResultDeliveryStatus> {
  const current = inflight.get(id);
  if (current) return current;

  const job = run(id, resolvePorts(ports)).finally(() => {
    inflight.delete(id);
  });
  inflight.set(id, job);
  return job;
}

export function resumeExamResultDeliveries(
  ports?: ExamResultDeliveryPorts
): Promise<ExamResultDeliveryStatus[]> {
  const jobs: Promise<ExamResultDeliveryStatus>[] = [];
  for (const id of Object.keys(readMap())) {
    const entry = readExamResultDelivery(id);
    if (!entry || entry.status === 'sent') continue;
    jobs.push(deliverExamResult(id, ports));
  }
  return Promise.all(jobs);
}

/** Gửi nốt bản đã chấm khi trang bị đóng. Cùng id nên máy chủ không tạo thêm dòng. */
export function beaconPendingExamResults(): void {
  for (const id of Object.keys(readMap())) {
    const entry = readExamResultDelivery(id);
    if (!entry || entry.status === 'sent') continue;
    if (entry.record.mode !== 'official') {
      dropResult(id);
      continue;
    }
    const queued = postExamResultBeacon(entry.record);
    const latest = readExamResultDelivery(id);
    if (!latest || latest.status === 'sent') continue;
    updateEntry(id, {
      beaconed: latest.beaconed || queued,
      status: queued ? 'pending' : latest.status,
    });
  }
}
