import type { Metadata } from 'next';
import { ExamSection } from '@/components/exam/ExamSection';
import { OfficialExamEntry } from '@/components/exam/OfficialExamEntry';
import { listOfficialCatalog } from '@/lib/exam-bank';

export const metadata: Metadata = {
  title: 'Thi lý thuyết võ đạo',
  description: 'Chọn kỳ thi và nhập số báo danh để làm bài',
};

export default function ExamOfficialPage() {
  const catalog = listOfficialCatalog();

  return (
    <ExamSection tab="official">
      <OfficialExamEntry
        papers={catalog.map((entry) => ({
          rankId: entry.rankId,
          issuedCount: entry.drawCount,
          configuredCount: entry.questionCount,
          bankCount: entry.bankCount,
        }))}
      />
    </ExamSection>
  );
}
