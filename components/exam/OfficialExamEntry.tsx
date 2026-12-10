'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { ExamLoadingOverlay } from '@/components/exam/ExamLoadingOverlay';
import {
  fetchExamSessions,
  lookupExamCandidate,
  rememberExamLookup,
  type ExamLookup,
  type ExamSession,
} from '@/lib/exam-results';

interface OfficialExamEntryProps {
  paperRankIds: string[];
}

export function OfficialExamEntry({ paperRankIds }: OfficialExamEntryProps) {
  const router = useRouter();
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [candidateNumber, setCandidateNumber] = useState('');
  const [found, setFound] = useState<ExamLookup | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchExamSessions()
      .then((data) => {
        if (!mounted) return;
        const open = data.filter((session) => session.status && session.id && session.name);
        setSessions(open);
        if (open.length > 0) setSelectedId(open[0].id);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Không tải được danh sách kỳ thi.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const lookup = async () => {
    const number = candidateNumber.trim();
    if (!selectedId || !number) {
      setError('Chọn kỳ thi và nhập số báo danh.');
      setFound(null);
      return;
    }
    setLookingUp(true);
    setError('');
    setFound(null);
    try {
      const candidate = await lookupExamCandidate(selectedId, number);
      if (!paperRankIds.includes(candidate.rankId)) {
        setError(`Chưa có bộ đề cho ${candidate.capDai}.`);
        return;
      }
      rememberExamLookup(candidate);
      setFound(candidate);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không tra được số báo danh.');
    } finally {
      setLookingUp(false);
    }
  };

  const start = () => {
    if (!found) return;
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
          Chọn kỳ thi và nhập số báo danh.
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
            <label className="block space-y-2 text-sm font-medium" htmlFor="session-select">
              Kỳ thi
              <select
                id="session-select"
                className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm font-normal focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                value={selectedId}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  setFound(null);
                  setError('');
                }}
              >
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-2 text-sm font-medium" htmlFor="candidate-number">
              Số báo danh
              <input
                id="candidate-number"
                value={candidateNumber}
                autoComplete="off"
                className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm font-normal focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                onChange={(event) => {
                  setCandidateNumber(event.target.value);
                  setFound(null);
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
            <p>
              <span className="text-text-secondary">Họ tên: </span>
              {found.fullName}
            </p>
            <p>
              <span className="text-text-secondary">Số báo danh: </span>
              {found.candidateNumber}
            </p>
            <p>
              <span className="text-text-secondary">Câu lạc bộ: </span>
              {found.club || '—'}
            </p>
            <p>
              <span className="text-text-secondary">Năm sinh: </span>
              {found.birthYear || '—'}
            </p>
            <p>
              <span className="text-text-secondary">Cấp đai: </span>
              {found.capDai}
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
