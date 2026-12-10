'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { ExamLoadingOverlay } from '@/components/exam/ExamLoadingOverlay';
import { formatBirthDate } from '@/lib/exam-paper';
import { fetchExamSessions, type ExamSession } from '@/lib/exam-results';
import { useAdminStore } from '@/store/admin-store';
import { useProgressStore } from '@/store/progress-store';

interface Props {
  rankName: string;
  questionCount: number;
  durationMinutes: number;
  onSelectSession: (session: ExamSession) => void;
}

export function OfficialExamGate({
  rankName,
  questionCount,
  durationMinutes,
  onSelectSession,
}: Props) {
  const hydrated = useProgressStore((state) => state.hydrated);
  const profile = useProgressStore((state) => state.progress.profile);
  const isAdmin = useAdminStore((state) => state.isAdmin);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [startLoading, setStartLoading] = useState(false);

  const loadSessions = useCallback(() => {
    setLoading(true);
    setError('');
    fetchExamSessions()
      .then((data) => {
        const activeSessions = data.filter((session) => session.status === true);
        setSessions(activeSessions);
        setSelectedId(activeSessions[0]?.id ?? '');
      })
      .catch((err: unknown) => {
        setSessions([]);
        setSelectedId('');
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách kỳ thi.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    fetchExamSessions()
      .then((data) => {
        if (!mounted) return;
        const activeSessions = data.filter((session) => session.status === true);
        setSessions(activeSessions);
        setSelectedId(activeSessions[0]?.id ?? '');
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách kỳ thi.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const selected = sessions.find((session) => session.id === selectedId);
  const candidateName = isAdmin ? '' : profile.name?.trim() ?? '';

  const handleStart = () => {
    if (!selected) return;
    setStartLoading(true);
    window.setTimeout(() => onSelectSession(selected), 10);
  };

  return (
    <div className="profile-page min-h-screen px-4 py-8">
      {(loading || startLoading) && (
        <ExamLoadingOverlay
          message={startLoading ? 'Đang mở đề thi…' : 'Đang tải danh sách kỳ thi…'}
        />
      )}
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border/50 bg-bg-primary p-6 shadow-sm">
        <p className="text-sm font-medium text-text-muted">Thi chính thức</p>
        <h1 className="mt-1 font-display text-2xl font-semibold leading-snug">{rankName}</h1>
        <p className="mt-2 text-sm text-text-secondary">
          {questionCount} câu · {durationMinutes} phút
        </p>
        <p className="mt-4 text-sm leading-relaxed text-text-secondary">
          Đồng hồ chạy ngay khi bắt đầu. Rời màn hình, tải lại trang hoặc chuyển ứng dụng sẽ kết thúc bài. Trên máy tính, chuột rời trang có 10 giây để quay lại; lần thứ 3 kết thúc ngay.
        </p>

        {hydrated && candidateName ? (
          <div className="mt-4 rounded-[var(--radius-md)] border border-border bg-bg-secondary px-4 py-3 text-sm">
            <p className="font-medium text-text-primary">{candidateName}</p>
            <p className="mt-1 text-text-secondary">
              {[
                profile.dateOfBirth ? formatBirthDate(profile.dateOfBirth) : '',
                profile.club,
                profile.dojo,
                profile.coach,
              ]
                .map((part) => part?.trim())
                .filter(Boolean)
                .join(' · ')}
            </p>
            <Link href="/profile" className="mt-2 inline-block text-sm font-medium text-unlock">
              Không đúng thông tin? Sửa hồ sơ
            </Link>
          </div>
        ) : null}

        {loading ? (
          <p className="mt-6 text-sm text-text-secondary">Đang tải danh sách kỳ thi…</p>
        ) : error ? (
          <div className="mt-6 rounded-lg border border-error/30 bg-error/10 p-4 text-sm text-error">
            <p className="font-medium">Chưa tải được danh sách kỳ thi</p>
            <p className="mt-1">{error}</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={loadSessions}>
              Thử lại
            </Button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="mt-6 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm leading-relaxed text-text-primary">
            <p className="font-medium text-warning">Chưa được phép thi</p>
            <p className="mt-1 text-text-secondary">
              Hiện không có kỳ thi nào đang mở. Bạn chưa thể bắt đầu. Hãy liên hệ ban tổ chức.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <label htmlFor="session-select" className="text-sm font-medium">
                Chọn kỳ thi đang mở
              </label>
              <select
                id="session-select"
                className="min-h-12 w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-base focus:border-unlock focus:outline-none focus:ring-1 focus:ring-unlock"
                value={selectedId}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name}
                  </option>
                ))}
              </select>
            </div>

            <Button
              variant="primary"
              className="w-full"
              disabled={!selectedId || startLoading}
              onClick={handleStart}
            >
              {startLoading ? 'Đang chuẩn bị...' : 'Bắt đầu thi'}
            </Button>
          </div>
        )}

        <Link href="/exam/official" className="mt-4 inline-flex min-h-11 items-center text-sm text-text-secondary">
          Quay lại danh sách đai
        </Link>
      </div>
    </div>
  );
}
