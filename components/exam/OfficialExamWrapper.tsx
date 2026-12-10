'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { OfficialExamSession } from './OfficialExamSession';
import { ExamLoadingOverlay } from '@/components/exam/ExamLoadingOverlay';
import { Button } from '@/components/ui/Button';
import { readExamDraft } from '@/lib/exam-draft';
import { lookupExamCandidate, recallExamLookup, rosterCandidateSnapshot } from '@/lib/exam-results';
import type { BeltId } from '@/types';
import type { ExamBankQuestion, ExamCandidateSnapshot } from '@/types/exam';

interface OfficialExamWrapperProps {
  rankId: string;
  fullName: string;
  beltId: BeltId;
  durationMinutes: number;
  questionCount: number;
  questions: ExamBankQuestion[];
}

export function OfficialExamWrapper({
  rankId,
  fullName,
  beltId,
  durationMinutes,
  questionCount,
  questions,
}: OfficialExamWrapperProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session')?.trim() ?? '';
  const candidateNumber = searchParams.get('sbd')?.trim().toUpperCase() ?? '';
  const [candidate, setCandidate] = useState<ExamCandidateSnapshot | null>(null);
  const [paperTitle, setPaperTitle] = useState(fullName);
  const [examSessionId, setExamSessionId] = useState('');
  const [examSessionName, setExamSessionName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    setCandidate(null);
    const draft = readExamDraft();
    const draftNumber = draft?.candidate.candidateNumber?.trim().toUpperCase() ?? '';
    if (
      draft &&
      draft.mode === 'official' &&
      draft.rankId === rankId &&
      draftNumber &&
      (!candidateNumber || draftNumber === candidateNumber)
    ) {
      setCandidate(draft.candidate);
      setExamSessionId(draft.examSessionId ?? '');
      setExamSessionName(draft.examSessionName ?? '');
      setLoading(false);
      return () => {
        mounted = false;
      };
    }

    if (!sessionId || !candidateNumber) {
      router.replace('/exam/official');
      return () => {
        mounted = false;
      };
    }

    const remembered = recallExamLookup(sessionId, candidateNumber);
    if (remembered) {
      if (remembered.rankId !== rankId) {
        const params = new URLSearchParams({
          session: remembered.examSessionId,
          sbd: remembered.candidateNumber,
        });
        router.replace(`/exam/official/${remembered.rankId}?${params.toString()}`);
        return () => {
          mounted = false;
        };
      }
      setCandidate(rosterCandidateSnapshot(remembered));
      setPaperTitle(remembered.capDai);
      setExamSessionId(remembered.examSessionId);
      setExamSessionName(remembered.examSessionName);
      setLoading(false);
      return () => {
        mounted = false;
      };
    }

    lookupExamCandidate(sessionId, candidateNumber)
      .then((found) => {
        if (!mounted) return;
        if (found.rankId !== rankId) {
          const params = new URLSearchParams({
            session: found.examSessionId,
            sbd: found.candidateNumber,
          });
          router.replace(`/exam/official/${found.rankId}?${params.toString()}`);
          return;
        }
        setCandidate(rosterCandidateSnapshot(found));
        setPaperTitle(found.capDai);
        setExamSessionId(found.examSessionId);
        setExamSessionName(found.examSessionName);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Không tra được số báo danh.');
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [candidateNumber, rankId, router, sessionId]);

  const numberMatches =
    !!candidate && (candidate.candidateNumber ?? '').toUpperCase() === candidateNumber;
  const sessionMatches = !sessionId || !examSessionId || examSessionId === sessionId;

  if ((loading || !numberMatches || !sessionMatches) && !error) {
    return <ExamLoadingOverlay message="Đang xác định thí sinh…" />;
  }

  if (error || !candidate) {
    return (
      <div className="profile-page flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-border/50 bg-bg-primary p-6">
          <p className="text-sm text-error">{error || 'Không xác định được thí sinh.'}</p>
          <Button variant="secondary" className="mt-4 w-full" onClick={() => router.replace('/exam/official')}>
            Quay lại
          </Button>
        </div>
      </div>
    );
  }

  return (
    <OfficialExamSession
      key={`${examSessionId}:${candidate.candidateNumber ?? ''}`}
      rankId={rankId}
      fullName={paperTitle}
      beltId={beltId}
      durationMinutes={durationMinutes}
      questionCount={questionCount}
      questions={questions}
      examSessionId={examSessionId}
      examSessionName={examSessionName}
      rosterCandidate={candidate}
    />
  );
}
