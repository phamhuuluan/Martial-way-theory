'use client';

import { Button } from '@/components/ui/Button';

export function ExamQuestionNav({
  index,
  total,
  onIndex,
  emphasizeNext = false,
}: {
  index: number;
  total: number;
  onIndex: (next: number) => void;
  /** Khi còn câu phía sau, nút chuyển câu là hành động chính. */
  emphasizeNext?: boolean;
}) {
  const onLast = index >= total - 1;

  return (
    <div className="flex gap-3">
      <Button
        variant="secondary"
        className="flex-1"
        disabled={index === 0}
        onClick={() => onIndex(Math.max(0, index - 1))}
      >
        Câu trước
      </Button>
      <Button
        variant={emphasizeNext && !onLast ? 'primary' : 'secondary'}
        className="flex-1"
        disabled={onLast}
        onClick={() => onIndex(Math.min(total - 1, index + 1))}
      >
        Câu sau
      </Button>
    </div>
  );
}
