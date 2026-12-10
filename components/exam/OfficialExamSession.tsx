'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ExamLoadingOverlay } from '@/components/exam/ExamLoadingOverlay';
import { ExamQuestion } from '@/components/exam/ExamQuestion';
import { ExamQuestionNav } from '@/components/exam/ExamQuestionNav';
import { ExamTimer } from '@/components/exam/ExamTimer';
import { useExamPointerGuard } from '@/hooks/use-exam-pointer-guard';
import { useFinePointer } from '@/hooks/use-coarse-pointer';
import { useExamSession } from '@/hooks/use-exam-session';
import { clearExamDraft } from '@/lib/exam-draft';
import { isExamAnswerProvided } from '@/lib/exam-paper';
import { exitOfficialExam, officialAttemptPath } from '@/lib/official-exam';
import type { BeltId } from '@/types';
import type { ExamBankQuestion, ExamCandidateSnapshot } from '@/types/exam';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';

interface OfficialExamSessionProps {
  rankId: string;
  fullName: string;
  beltId: BeltId;
  durationMinutes: number;
  questionCount: number;
  questions: ExamBankQuestion[];
  examSessionId?: string;
  examSessionName?: string;
  rosterCandidate?: ExamCandidateSnapshot;
}

export function OfficialExamSession({
  rankId,
  fullName,
  beltId,
  durationMinutes,
  questionCount,
  questions,
  examSessionId,
  examSessionName,
  rosterCandidate,
}: OfficialExamSessionProps) {
  const router = useRouter();
  const finePointer = useFinePointer();

  const {
    draft,
    ready,
    index,
    setIndex,
    submitError,
    submitDraft,
    updateAnswer,
    submitFailedRef,
  } = useExamSession({
    mode: 'official',
    rankId,
    beltId,
    questions,
    questionCount,
    durationMinutes,
    examSessionId,
    examSessionName,
    rosterCandidate,
  });

  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const [pointerWarning, setPointerWarning] = useState(0);
  const [warningCountdown, setWarningCountdown] = useState(10);
  const [pendingLeave, setPendingLeave] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [ending, setEnding] = useState(false);
  const discardingRef = useRef(false);
  const [zone, setZone] = useState<HTMLDivElement | null>(null);
  const chipListRef = useRef<HTMLDivElement>(null);

  const finishLeftExam = () => {
    if (discardingRef.current || endingRef.current) return;
    const attempt = exitOfficialExam();
    if (!attempt) return;
    setEnding(true);
    router.replace(officialAttemptPath(attempt.id));
  };
  const discardTurn = () => {
    discardingRef.current = true;
    endingRef.current = true;
    setEnding(true);
    setConfirmingDiscard(false);
    clearExamDraft();
    router.replace('/exam/official');
  };
  const finishLeftExamRef = useRef(finishLeftExam);
  finishLeftExamRef.current = finishLeftExam;
  const endingRef = useRef(false);
  endingRef.current = ending;

  useExamPointerGuard(
    zone,
    finePointer &&
      pointerWarning === 0 &&
      !confirmingSubmit &&
      !confirmingDiscard &&
      !pendingLeave &&
      !ending &&
      !!draft,
    (strike) => setPointerWarning(strike),
    finishLeftExam
  );

  useEffect(() => {
    if (pointerWarning <= 0) return;
    setWarningCountdown(10);
    const timer = window.setInterval(() => {
      setWarningCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.setTimeout(() => finishLeftExamRef.current(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pointerWarning]);

  useEffect(() => {
    const current = chipListRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [index, draft?.id]);

  useEffect(() => {
    if (!draft) return;
    const markerKey = `pqq-official-history:${draft.id}`;
    let alreadyMarked = false;
    try {
      alreadyMarked = window.sessionStorage.getItem(markerKey) === '1';
      if (!alreadyMarked) window.sessionStorage.setItem(markerKey, '1');
    } catch {
      alreadyMarked = false;
    }
    if (!alreadyMarked) {
      try {
        window.history.pushState({ officialExam: draft.id }, '');
      } catch {
        // Trình duyệt không cho ghi lịch sử thì nút quay lại vẫn bị chặn ở lần sau.
      }
    }

    const blocked = () => endingRef.current;

    const onPop = () => {
      if (blocked()) return;
      setPendingLeave(true);
      try {
        window.history.pushState({ officialExam: draft.id }, '');
      } catch {
        // Không giữ được trang thì vẫn hỏi trước khi kết thúc.
      }
    };
    const onClick = (event: MouseEvent) => {
      if (blocked() || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a');
      if (!anchor || (anchor.target && anchor.target !== '_self')) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingLeave(true);
    };

    const onVisibilityChange = () => {
      if (document.hidden) finishLeftExamRef.current();
    };

    window.addEventListener('popstate', onPop);
    document.addEventListener('click', onClick, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [draft]);

  if (ending || !ready || !draft) {
    return <ExamLoadingOverlay message={ending ? 'Đang kết thúc bài thi…' : 'Đang mở đề thi…'} />;
  }

  const current = draft.questions[index];
  const unansweredIndexes = draft.questions.flatMap((question, questionIndex) =>
    isExamAnswerProvided(question, draft.answers[question.id]) ? [] : [questionIndex]
  );
  const answeredCount = draft.questions.length - unansweredIndexes.length;
  const onLast = index >= draft.questions.length - 1;

  const continueUnanswered = () => {
    const next = unansweredIndexes[0];
    setConfirmingSubmit(false);
    if (next !== undefined) setIndex(next);
  };

  return (
    <div ref={setZone} className="profile-page relative min-h-dvh px-4 py-6 lg:px-10">
      <div className="mx-auto max-w-lg">
        <div className="sticky top-0 z-10 -mx-4 mb-6 border-b border-border/70 bg-bg-primary/95 px-4 py-3 backdrop-blur-md">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 truncate pt-1 text-sm font-medium">{fullName}</p>
            <ExamTimer
              startedAt={draft.startedAt}
              timeLimitMs={draft.timeLimitMs}
              onExpire={() => {
                if (!submitFailedRef.current) submitDraft(draft, true);
              }}
            />
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            Câu {index + 1}/{draft.questions.length} · Đã trả lời {answeredCount}
          </p>
          <div ref={chipListRef} className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {draft.questions.map((question, questionIndex) => {
              const answered = isExamAnswerProvided(question, draft.answers[question.id]);
              const active = questionIndex === index;
              return (
                <button
                  key={question.id}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  aria-label={`Câu ${questionIndex + 1}, ${answered ? 'đã trả lời' : 'chưa trả lời'}${active ? ', đang làm' : ''}`}
                  className={cn(
                    'h-11 w-11 shrink-0 rounded-full border text-sm font-semibold',
                    active
                      ? 'border-unlock bg-unlock text-bg-primary'
                      : answered
                        ? 'border-success/70 bg-success/15 text-text-primary'
                        : 'border-dashed border-border text-text-muted'
                  )}
                  onClick={() => setIndex(questionIndex)}
                >
                  {questionIndex + 1}
                </button>
              );
            })}
          </div>
        </div>

        <h2 className="mb-6 whitespace-pre-line font-display text-xl font-semibold leading-relaxed">
          {current.question}
        </h2>
        <ExamQuestion
          question={current}
          answer={draft.answers[current.id]}
          onChange={updateAnswer}
        />

        <div className="mt-8">
          <ExamQuestionNav
            index={index}
            total={draft.questions.length}
            onIndex={setIndex}
            emphasizeNext
          />
        </div>
        <div className="mt-10 border-t border-border pt-8">
          {submitError && <p className="mb-3 text-sm text-error">{submitError}</p>}
          <Button
            variant={onLast ? 'primary' : 'secondary'}
            className="w-full"
            onClick={() => setConfirmingSubmit(true)}
          >
            Nộp bài
          </Button>
          <Button
            variant="ghost"
            className="mt-3 w-full"
            onClick={() => setConfirmingDiscard(true)}
          >
            Hủy lượt
          </Button>
        </div>

        <Modal open={pointerWarning > 0} onClose={() => setPointerWarning(0)} title="Cảnh báo">
          <p className="mb-4 text-sm leading-relaxed text-text-secondary">
            Chuột đã rời khỏi trang. Đây là cảnh báo lần {pointerWarning}. Lần thứ 3 bài thi sẽ kết thúc ngay.
          </p>
          <p className="mb-4 text-sm font-medium text-error">
            Còn {warningCountdown} giây để bấm tiếp tục.
          </p>
          <Button variant="primary" className="w-full" onClick={() => setPointerWarning(0)}>
            Tiếp tục làm bài
          </Button>
        </Modal>

        <Modal
          open={pendingLeave}
          onClose={() => setPendingLeave(false)}
          title="Rời trang sẽ kết thúc bài thi"
        >
          <p className="mb-4 text-sm leading-relaxed text-text-secondary">
            Nếu rời khỏi đây, bài thi kết thúc ngay và không làm tiếp được. Phần đã chọn vẫn được ghi lại.
          </p>
          <div className="flex flex-col gap-3">
            <Button variant="primary" className="w-full" onClick={() => setPendingLeave(false)}>
              Ở lại làm bài
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => finishLeftExamRef.current()}>
              Kết thúc bài thi
            </Button>
          </div>
        </Modal>

        <Modal
          open={confirmingDiscard}
          onClose={() => setConfirmingDiscard(false)}
          title="Hủy lượt thi này?"
        >
          <p className="mb-4 text-sm leading-relaxed text-text-secondary">
            Bài đang làm sẽ không được lưu. Kỳ thi vẫn giữ nguyên để nhập số báo danh khác.
          </p>
          <div className="flex flex-col gap-3">
            <Button variant="primary" className="w-full" onClick={() => setConfirmingDiscard(false)}>
              Ở lại làm bài
            </Button>
            <Button variant="secondary" className="w-full" onClick={discardTurn}>
              Hủy lượt
            </Button>
          </div>
        </Modal>

        <Modal
          open={confirmingSubmit}
          onClose={() => setConfirmingSubmit(false)}
          title="Nộp bài"
        >
          <p className="mb-4 text-sm text-text-secondary">
            Bạn đã trả lời {answeredCount}/{draft.questions.length} câu. Sau khi nộp không sửa được đáp án.
          </p>
          {submitError && <p className="mb-4 text-sm text-error">{submitError}</p>}
          <div className="flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={unansweredIndexes.length > 0 ? continueUnanswered : () => setConfirmingSubmit(false)}
            >
              Làm tiếp
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => submitDraft(draft, false)}>
              Nộp bài
            </Button>
          </div>
        </Modal>
      </div>
    </div>
  );
}
