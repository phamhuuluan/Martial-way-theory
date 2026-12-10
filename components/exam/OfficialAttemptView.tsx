'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { AttemptReviewList } from '@/components/exam/AttemptReviewList';
import { ExamResultDeliveryNotice } from '@/components/exam/ExamResultDeliveryNotice';
import { getExamAttempt } from '@/lib/exam-attempts';
import { clearExamDraft } from '@/lib/exam-draft';
import { forgetExamLookup, fetchExamAttemptData } from '@/lib/exam-results';
import {
  canAdvanceToNextCandidate,
  pauseContinuousExam,
  writeContinuousExam,
} from '@/lib/continuous-exam';
import { useExamResultDelivery } from '@/hooks/use-exam-result-delivery';
import { clearOfficialExamExitRedirect } from '@/lib/official-exam';
import {
  formatBirthDate,
  formatDuration,
  formatExamTimestamp,
} from '@/lib/exam-paper';
import { getExamLevelName } from '@/lib/exam-config';
import { cn } from '@/lib/utils';
import type { ExamAttempt } from '@/types/exam';

function DeskHandoff({ attempt }: { attempt: ExamAttempt }) {
  const router = useRouter();
  const nextRef = useRef<HTMLButtonElement>(null);
  const { status, retry } = useExamResultDelivery(attempt.id);
  const saved = canAdvanceToNextCandidate(status);
  const sending = status === 'pending' || status === 'sending';

  useEffect(() => {
    if (saved) nextRef.current?.focus();
  }, [saved]);

  const goNext = () => {
    if (!saved || !attempt.examSessionId) return;
    writeContinuousExam({
      examSessionId: attempt.examSessionId,
      examSessionName: attempt.examSessionName ?? '',
      active: true,
    });
    clearExamDraft();
    forgetExamLookup();
    router.push('/exam/official');
  };

  const goManage = () => {
    pauseContinuousExam();
    clearExamDraft();
    forgetExamLookup();
    router.push('/exam/official');
  };

  return (
    <div className="mt-8 space-y-4">
      <div aria-live="polite">
        {sending && <p className="text-sm text-text-secondary">Đang lưu kết quả…</p>}
        {saved && <p className="text-sm font-medium text-success">Đã lưu kết quả.</p>}
        {status === 'failed' && (
          <div>
            <p className="text-sm text-error">Chưa lưu được kết quả. Hãy gửi lại trước khi chuyển thí sinh.</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={retry}>
              Gửi lại
            </Button>
          </div>
        )}
      </div>
      <Button
        ref={nextRef}
        variant="primary"
        size="lg"
        className="w-full"
        disabled={!saved}
        onClick={goNext}
      >
        Thí sinh tiếp theo
      </Button>
      <Button variant="secondary" className="w-full" onClick={goManage}>
        Quay về quản lý
      </Button>
    </div>
  );
}

export function OfficialAttemptView() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const attemptId = searchParams.get('id') ?? '';
  const isAdmin = pathname.includes('/pqq-management');
  const [attempt, setAttempt] = useState<ExamAttempt | null | undefined>(undefined);

  useEffect(() => {
    if (!isAdmin) {
      clearOfficialExamExitRedirect();
    }
    if (!attemptId) {
      setAttempt(null);
      return;
    }
    if (isAdmin) {
      void fetchExamAttemptData(attemptId).then((data) => setAttempt(data));
    } else {
      setAttempt(getExamAttempt(attemptId));
    }
  }, [attemptId, isAdmin]);

  if (attempt === undefined) {
    return (
      <div className="profile-page px-4 py-16 text-center text-sm text-text-secondary">
        Đang mở bài làm…
      </div>
    );
  }

  if (!attempt) {
    return (
      <div className="profile-page px-4 py-16 text-center">
        <p className="text-text-secondary">Không tìm thấy bài thi.</p>
        <Link href="/exam/official" className="mt-4 inline-block text-sm text-unlock">
          Về mục thi
        </Link>
      </div>
    );
  }

  const rankName = getExamLevelName(attempt.rankId);
  const exited = attempt.outcome === 'exited';
  const exitedAt = attempt.exitedAt ?? attempt.submittedAt;

  return (
    <div className="profile-page relative min-h-screen px-4 py-8 lg:px-10 lg:py-10">
      <div className="mx-auto max-w-3xl">
        <p className="mb-2 text-sm text-text-muted">
          <Link href={isAdmin ? "/pqq-management" : "/exam/official"} className="hover:text-text-primary">
            {isAdmin ? "Quản lý" : "Kỳ thi"}
          </Link>
        </p>
        <h1 className="font-display text-3xl font-bold">Kết quả thi</h1>
        <div
          className={cn(
            'mt-4 rounded-[var(--radius-md)] border px-4 py-4',
            exited ? 'border-warning/50 bg-warning/10' : 'border-success/40 bg-success/10'
          )}
          role="status"
        >
          <p className="font-display text-xl font-semibold">
            {exited ? 'Bài thi đã kết thúc vì rời trang' : 'Đã chốt bài thi'}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-text-secondary">
            {exited
              ? 'Phần đã làm được ghi lại. Bạn không làm tiếp bài này nữa.'
              : attempt.autoSubmitted
                ? 'Hết giờ. Bài đã được chốt và điểm được tính ngay. Đáp án không sửa được nữa.'
                : 'Điểm được tính ngay. Đáp án không sửa được nữa.'}
          </p>
        </div>
        <p className="mt-4 text-text-secondary">
          {rankName} {attempt.examSessionName ? `· ${attempt.examSessionName}` : ''}
        </p>
        {attempt.candidate.candidateNumber && (
          <p className="mt-3 font-display text-4xl font-bold tracking-wide">
            {attempt.candidate.candidateNumber}
          </p>
        )}
        <p className="mt-2 text-lg font-semibold">{attempt.candidate.fullName}</p>
        <p className="mt-1 text-sm text-text-muted">
          {[
            formatBirthDate(attempt.candidate.dateOfBirth),
            attempt.candidate.club,
            attempt.candidate.dojo,
            attempt.candidate.coach,
          ]
            .map((part) => part?.trim())
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="mt-1 text-sm text-text-muted">
          {exited
            ? `Thoát bài lúc ${formatExamTimestamp(exitedAt)}`
            : `Nộp lúc ${formatExamTimestamp(attempt.submittedAt)}${
                attempt.autoSubmitted ? ' · Hết giờ, hệ thống tự nộp' : ''
              }`}
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="profile-card">
            <p className="profile-stat-label">Điểm</p>
            <p className="profile-stat-sub">{attempt.score.toFixed(1)} / 10</p>
          </div>
          <div className="profile-card">
            <p className="profile-stat-label">Thời gian làm</p>
            <p className="profile-stat-sub">{formatDuration(attempt.durationMs)}</p>
          </div>
          <div className="profile-card">
            <p className="profile-stat-label">Đúng</p>
            <p className="profile-stat-sub">{attempt.correctCount} câu</p>
          </div>
          <div className="profile-card">
            <p className="profile-stat-label">Sai</p>
            <p className="profile-stat-sub">{attempt.incorrectCount} câu</p>
          </div>
          <div className="profile-card sm:col-span-2">
            <p className="text-sm text-text-secondary">
              Tổng {attempt.totalQuestions} câu
              {attempt.unansweredCount > 0 ? ` · ${attempt.unansweredCount} chưa trả lời` : ''}
            </p>
          </div>
        </div>

        {!isAdmin && attempt.examSessionId ? (
          <DeskHandoff attempt={attempt} />
        ) : (
          <>
            {!isAdmin && <ExamResultDeliveryNotice attemptId={attempt.id} />}
            <div className="mt-8">
              <Link href={isAdmin ? '/pqq-management' : '/exam/official'}>
                <Button variant="secondary" className="w-full sm:w-auto">
                  {isAdmin ? 'Về trang quản lý' : 'Về mục thi'}
                </Button>
              </Link>
            </div>
          </>
        )}

        <AttemptReviewList attempt={attempt} title="Chi tiết bài làm" />
      </div>
    </div>
  );
}
