'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { ExamLoadingOverlay } from '@/components/exam/ExamLoadingOverlay';
import {
  normalizeCandidateNumber,
  readContinuousExam,
  writeContinuousExam,
} from '@/lib/continuous-exam';
import {
  fetchExamSessions,
  lookupExamCandidate,
  peekExamSessions,
  rememberExamLookup,
  type ExamLookup,
  type ExamSession,
} from '@/lib/exam-results';

export interface OfficialPaperSize {
  rankId: string;
  issuedCount: number;
  configuredCount: number;
  bankCount: number;
}

interface OfficialExamEntryProps {
  papers: OfficialPaperSize[];
}

let keptOpenSessions: ExamSession[] | null = null;

export function OfficialExamEntry({ papers }: OfficialExamEntryProps) {
  const paperRankIds = papers.map((paper) => paper.rankId);
  const router = useRouter();
  const rememberedSessions = (keptOpenSessions ?? peekExamSessions() ?? []).filter(
    (session) => session.status && session.id && session.name
  );
  const [sessions, setSessions] = useState<ExamSession[]>(rememberedSessions);
  const [loading, setLoading] = useState(rememberedSessions.length === 0);
  const [lookingUp, setLookingUp] = useState(false);
  const lookupRequest = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<HTMLSelectElement>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(
    () => readContinuousExam()?.examSessionId || rememberedSessions[0]?.id || ''
  );
  const [deskActive, setDeskActive] = useState(() => readContinuousExam()?.active === true);
  const [deskName, setDeskName] = useState(() => readContinuousExam()?.examSessionName ?? '');
  const [candidateNumber, setCandidateNumber] = useState('');
  const [found, setFound] = useState<ExamLookup | null>(null);

  const selected = sessions.find((session) => session.id === selectedId) ?? null;

  useEffect(() => {
    const desk = readContinuousExam();
    const open = keptOpenSessions ?? [];
    if (desk?.active && desk.examSessionId && open.length > 0 && !open.some((session) => session.id === desk.examSessionId)) {
      setDeskActive(false);
      setSelectedId(open[0]?.id || '');
      setError('Kỳ thi đang chọn đã đóng. Hãy chọn kỳ khác.');
      return;
    }
    if (desk?.examSessionId) setSelectedId(desk.examSessionId);
    if (desk?.examSessionName) setDeskName(desk.examSessionName);
    setDeskActive(desk?.active === true);
  }, []);

  useEffect(() => {
    if (keptOpenSessions) return;
    let mounted = true;
    fetchExamSessions()
      .then((data) => {
        if (!mounted) return;
        const open = data.filter((session) => session.status && session.id && session.name);
        keptOpenSessions = open;
        setSessions(open);
        setSelectedId((current) => {
          const desk = readContinuousExam();
          const preferred = current || desk?.examSessionId || '';
          if (preferred && open.some((session) => session.id === preferred)) return preferred;
          return open[0]?.id || '';
        });
        const desk = readContinuousExam();
        if (desk?.active && desk.examSessionId && !open.some((session) => session.id === desk.examSessionId)) {
          setDeskActive(false);
          setError('Kỳ thi đang chọn đã đóng. Hãy chọn kỳ khác.');
        }
      })
      .catch(() => {
        if (!mounted) return;
        if ((keptOpenSessions ?? peekExamSessions() ?? []).length === 0) {
          setError('Không tải được danh sách kỳ thi.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (loading || found || lookingUp) return;
    const node = deskActive ? inputRef.current : sessionRef.current;
    node?.focus();
  }, [deskActive, found, loading, lookingUp]);

  const resetLookup = () => {
    lookupRequest.current += 1;
    setFound(null);
    setLookingUp(false);
  };

  const rememberDesk = (active: boolean) => {
    const examSessionId = selected?.id || selectedId;
    const examSessionName = selected?.name || deskName;
    if (!examSessionId) return;
    setDeskName(examSessionName);
    writeContinuousExam({ examSessionId, examSessionName, active });
    setDeskActive(active);
  };

  const lookup = async () => {
    const number = normalizeCandidateNumber(candidateNumber);
    if (!selectedId || !number) {
      setError('Chọn kỳ thi và nhập số báo danh.');
      setFound(null);
      return;
    }
    const requestId = ++lookupRequest.current;
    setCandidateNumber(number);
    setLookingUp(true);
    setError('');
    setFound(null);
    try {
      const candidate = await lookupExamCandidate(selectedId, number);
      if (requestId !== lookupRequest.current) return;
      if (!paperRankIds.includes(candidate.rankId)) {
        setError(`Chưa có bộ đề cho ${candidate.capDai}.`);
        return;
      }
      setFound(candidate);
    } catch (err: unknown) {
      if (requestId !== lookupRequest.current) return;
      setError(err instanceof Error ? err.message : 'Không tra được số báo danh.');
    } finally {
      if (requestId === lookupRequest.current) setLookingUp(false);
    }
  };

  const foundPaper = found ? papers.find((item) => item.rankId === found.rankId) : undefined;

  const start = () => {
    if (!found) return;
    rememberExamLookup(found);
    rememberDesk(true);
    const params = new URLSearchParams({
      session: found.examSessionId,
      sbd: found.candidateNumber,
    });
    router.push(`/exam/official/${found.rankId}?${params.toString()}`);
  };

  return (
    <div className="mx-auto w-full max-w-md">
      {(loading || lookingUp) && (
        <ExamLoadingOverlay message={lookingUp ? 'Đang tra số báo danh…' : 'Đang tải danh sách kỳ thi…'} />
      )}
      <div className="rounded-2xl border border-border/50 bg-bg-primary p-6">
        <h2 className="mb-6 font-display text-xl font-semibold leading-relaxed">
          {deskActive ? 'Nhập số báo danh tiếp theo.' : 'Chọn kỳ thi và nhập số báo danh.'}
        </h2>

        {loading ? (
          <p className="text-sm text-text-secondary">Đang tải danh sách kỳ thi…</p>
        ) : sessions.length === 0 && !error ? (
          <div className="rounded-lg bg-warning/10 p-4 text-sm text-warning-foreground">
            Hiện tại không có kỳ thi nào đang mở.
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void lookup();
            }}
          >
            {deskActive && (selected || deskName) ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <p>
                  <span className="text-text-secondary">Kỳ thi: </span>
                  {selected?.name || deskName}
                </p>
                <button
                  type="button"
                  className="shrink-0 font-medium text-unlock"
                  onClick={() => {
                    resetLookup();
                    rememberDesk(false);
                  }}
                >
                  Đổi kỳ thi
                </button>
              </div>
            ) : (
              <label className="block space-y-2 text-sm font-medium" htmlFor="session-select">
                Kỳ thi
                <select
                  id="session-select"
                  ref={sessionRef}
                  className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm font-normal focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  value={selectedId}
                  onChange={(event) => {
                    resetLookup();
                    setSelectedId(event.target.value);
                    setError('');
                    const next = sessions.find((session) => session.id === event.target.value);
                    if (next) {
                      setDeskName(next.name);
                      writeContinuousExam({
                        examSessionId: next.id,
                        examSessionName: next.name,
                        active: false,
                      });
                    }
                  }}
                >
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block space-y-2 text-sm font-medium" htmlFor="candidate-number">
              Số báo danh
              <input
                id="candidate-number"
                ref={inputRef}
                value={candidateNumber}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="w-full rounded-lg border border-border bg-bg-primary px-3 py-3 font-display text-2xl font-semibold tracking-wide focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                onChange={(event) => {
                  resetLookup();
                  setCandidateNumber(event.target.value);
                  if (error) setError('');
                }}
              />
            </label>

            {error && <p className="text-sm text-error">{error}</p>}

            <Button type="submit" variant="secondary" className="w-full" disabled={!selectedId || lookingUp}>
              Tra cứu
            </Button>
          </form>
        )}

        {found && (
          <div className="mt-6 space-y-3 border-t border-border/60 pt-6 text-sm">
            <p className="font-display text-3xl font-bold tracking-wide">{found.candidateNumber}</p>
            <p>
              <span className="text-text-secondary">Họ tên: </span>
              {found.fullName}
            </p>
            <p>
              <span className="text-text-secondary">Câu lạc bộ: </span>
              {found.club || '—'}
            </p>
            <p>
              <span className="text-text-secondary">Cấp đai: </span>
              {found.capDai}
            </p>
            {foundPaper ? (
              <p>
                <span className="text-text-secondary">Số câu: </span>
                {foundPaper.issuedCount} câu
              </p>
            ) : null}
            {foundPaper && foundPaper.bankCount < foundPaper.configuredCount ? (
              <p className="text-text-secondary">
                Ngân hàng cấp này có {foundPaper.bankCount} câu, cần bổ sung để đủ {foundPaper.configuredCount} câu theo cấu hình.
              </p>
            ) : null}
            <p>
              <span className="text-text-secondary">Kỳ thi: </span>
              {found.examSessionName}
            </p>

            <Button variant="primary" className="w-full" onClick={start}>
              Bắt đầu thi
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
