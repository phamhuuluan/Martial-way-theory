'use client';

import { useEffect, useRef, useState } from 'react';
import {
  deliverExamResult,
  EXAM_RESULT_DELIVERY_EVENT,
  readExamResultDelivery,
  type ExamResultDeliveryStatus,
} from '@/lib/exam-result-delivery';

export function useExamResultDelivery(attemptId: string) {
  const [status, setStatus] = useState<ExamResultDeliveryStatus | null>(null);
  const [toast, setToast] = useState(false);
  const statusRef = useRef<ExamResultDeliveryStatus | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    let initial = true;
    setToast(false);

    const sync = () => {
      const next = readExamResultDelivery(attemptId)?.status ?? null;
      const prev = statusRef.current;
      statusRef.current = next;
      setStatus(next);
      if (initial) {
        initial = false;
        return;
      }
      if (prev !== 'sent' && next === 'sent') setToast(true);
    };

    sync();
    if (readExamResultDelivery(attemptId)) void deliverExamResult(attemptId);
    window.addEventListener(EXAM_RESULT_DELIVERY_EVENT, sync);
    return () => window.removeEventListener(EXAM_RESULT_DELIVERY_EVENT, sync);
  }, [attemptId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(false), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return {
    status,
    toast,
    retry: () => {
      if (attemptId) void deliverExamResult(attemptId);
    },
  };
}
