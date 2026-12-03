'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { cn } from '@/lib/cn';

type ToastTone = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

const ToastContext = createContext<{
  push: (t: { title: string; description?: string; tone?: ToastTone }) => void;
}>({ push: () => undefined });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((t: { title: string; description?: string; tone?: ToastTone }) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, title: t.title, description: t.description, tone: t.tone ?? 'info' }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 5000);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              'pointer-events-auto animate-fade-up rounded-xl border p-3 text-sm shadow-card backdrop-blur',
              t.tone === 'success' && 'border-mint-500/30 bg-mint-500/10',
              t.tone === 'error' && 'border-danger/30 bg-danger/10',
              t.tone === 'info' && 'border-edge bg-ink-800/90',
            )}
          >
            <p className="font-medium text-content">{t.title}</p>
            {t.description && <p className="mt-0.5 text-xs text-muted">{t.description}</p>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
