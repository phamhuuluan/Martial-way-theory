import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExamLoadingOverlay } from '@/components/exam/ExamLoadingOverlay';
import { OfficialExamWrapper } from '@/components/exam/OfficialExamWrapper';
import { examDrawCount, getExamConfig, getExamLevelName } from '@/lib/exam-config';
import { getExamBank, listOfficialCatalog } from '@/lib/exam-bank';

interface Props {
  params: Promise<{ rankId: string }>;
}

export function generateStaticParams() {
  // Gồm 13 đề lần 2/2026 và các cấp từ Hoàng Đai trở lên trong cùng thư mục.
  return listOfficialCatalog().map((entry) => ({ rankId: entry.rankId }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { rankId } = await params;
  return { title: `Thi ${getExamLevelName(rankId)}` };
}

export default async function OfficialRankPage({ params }: Props) {
  const { rankId } = await params;
  const config = getExamConfig(rankId);
  const bank = getExamBank(rankId, 'official');

  if (!config || !bank || bank.questions.length === 0) {
    notFound();
  }

  return (
    <Suspense fallback={<ExamLoadingOverlay message="Đang xác định thí sinh…" />}>
      <OfficialExamWrapper
        rankId={rankId}
        fullName={getExamLevelName(rankId)}
        beltId={config.beltId}
        durationMinutes={config.durationMinutes}
        questionCount={examDrawCount(config.questionCount, bank.questions.length)}
        questions={bank.questions}
      />
    </Suspense>
  );
}
