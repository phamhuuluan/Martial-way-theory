'use client';

import { useSearchParams } from 'next/navigation';
import { isCandidateProfileComplete } from '@/lib/candidate-profile';
import { useAdminStore } from '@/store/admin-store';
import { useProgressStore } from '@/store/progress-store';

export function PracticeProfileNotice() {
  const searchParams = useSearchParams();
  const profile = useProgressStore((s) => s.progress.profile);
  const isAdmin = useAdminStore((s) => s.isAdmin);

  const notice = searchParams.get('notice');
  const fromExam = notice === 'exam';

  if (
    isAdmin ||
    (notice !== 'practice' && !fromExam) ||
    isCandidateProfileComplete(profile)
  ) {
    return null;
  }

  return (
    <p className="rounded-[var(--radius-md)] border border-unlock/30 bg-unlock/5 px-4 py-3 text-sm leading-relaxed text-text-secondary">
      {fromExam
        ? 'Bạn chưa được vào bài thi vì hồ sơ còn thiếu. Hãy bổ sung họ và tên, ngày sinh, CLB, võ đường và HLV hướng dẫn, rồi quay lại mục Thi.'
        : 'Bổ sung họ và tên, ngày sinh, CLB, võ đường và HLV hướng dẫn trước khi bắt đầu.'}
    </p>
  );
}
