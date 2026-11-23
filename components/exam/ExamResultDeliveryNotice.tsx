'use client';

import { Button } from '@/components/ui/Button';
import { useExamResultDelivery } from '@/hooks/use-exam-result-delivery';

export function ExamResultDeliveryNotice({ attemptId }: { attemptId: string }) {
  const { status, toast, retry } = useExamResultDelivery(attemptId);
  if (!status && !toast) return null;

  const sending = status === 'pending' || status === 'sending';

  return (
    <>
      <div className="mt-4" aria-live="polite">
        {sending && (
          <p className="flex items-center gap-2 text-sm text-text-secondary" role="status">
            <span
              className="h-4 w-4 shrink-0 rounded-full border-2 border-[color-mix(in_srgb,var(--color-unlock)_28%,transparent)] border-t-[var(--color-unlock)] motion-safe:animate-spin"
              aria-hidden
            />
            Đang gửi kết quả…
          </p>
        )}
        {status === 'sent' && (
          <p className="text-sm font-medium text-success" role="status">
            Đã gửi kết quả thành công!
          </p>
        )}
        {status === 'failed' && (
          <div role="status">
            <p className="text-sm text-error">Gửi kết quả chưa thành công. Vui lòng thử lại.</p>
            <Button variant="secondary" className="mt-3 w-full sm:w-auto" onClick={retry}>
              Gửi lại
            </Button>
          </div>
        )}
      </div>
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-24 z-[90] mx-auto max-w-sm rounded-[var(--radius-md)] border border-success/40 bg-bg-primary px-4 py-3 text-center text-sm font-medium text-success shadow-subtle lg:bottom-6"
        >
          Đã gửi kết quả thành công!
        </div>
      )}
    </>
  );
}
