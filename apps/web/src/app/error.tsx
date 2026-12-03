'use client';

import { Button } from '@/components/ui/button';

export default function ErrorState({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
      <p className="text-2xs uppercase tracking-widest text-danger">Error</p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight text-content">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        The page could not be rendered. This is usually a temporary provider or database issue.
      </p>
      <Button className="mt-5" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
