'use client';

import { useEffect, useRef, useState } from 'react';
import { formatClock } from '@/lib/exam-paper';
import { cn } from '@/lib/utils';

export function ExamTimer({
  startedAt,
  timeLimitMs,
  onExpire,
}: {
  startedAt: string;
  timeLimitMs: number;
  onExpire: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    const expireAt = new Date(startedAt).getTime() + timeLimitMs;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= expireAt) onExpireRef.current();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt, timeLimitMs]);

  const remainingMs = Math.max(0, new Date(startedAt).getTime() + timeLimitMs - now);
  const clock = formatClock(remainingMs);
  const urgent = remainingMs <= 60_000;
  const warning = !urgent && remainingMs <= 5 * 60_000;

  return (
    <p
      className={cn(
        'shrink-0 text-right font-display text-lg tabular-nums leading-tight',
        urgent ? 'text-error' : warning ? 'text-warning' : 'text-text-primary'
      )}
      aria-live="polite"
      aria-label={`Còn lại ${clock}`}
    >
      <span className="mb-0.5 block text-[11px] font-medium uppercase tracking-wide text-text-muted">
        {urgent ? 'Sắp hết giờ' : 'Còn lại'}
      </span>
      {clock}
    </p>
  );
}
