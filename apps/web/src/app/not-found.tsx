import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
      <p className="text-2xs uppercase tracking-widest text-mint-400">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-content">This market or page does not exist</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        The asset may not be tracked on Binance, or the pair is no longer trading. CryptoPulse never fabricates data for
        unknown symbols.
      </p>
      <div className="mt-5 flex gap-2">
        <Link href="/markets">
          <Button>Browse markets</Button>
        </Link>
        <Link href="/">
          <Button variant="secondary">Home</Button>
        </Link>
      </div>
    </div>
  );
}
