'use client';

import { Search, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/client';
import { formatPrice } from '@/lib/format';
import { Change } from './change';
import { CoinLogo } from './coin-logo';

interface Hit {
  symbol: string;
  name: string;
  slug: string;
  price: string;
  change24h: string | null;
  pair: string;
}

export function SearchCommand() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    if (!open || query.trim().length < 1) {
      setHits([]);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ data: Hit[] }>(`/web/search?q=${encodeURIComponent(query)}`);
        setHits(res.data);
      } catch {
        setHits([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex h-9 w-full items-center gap-2 rounded-lg border border-edge bg-white/[0.03] px-3 text-left text-xs text-muted hover:bg-white/[0.06] focus-ring sm:w-64"
        aria-label="Search assets"
      >
        <Search size={14} />
        <span className="flex-1">Search assets…</span>
        <kbd className="hidden rounded border border-edge px-1 py-0.5 text-2xs sm:block">⌘K</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-[95] flex items-start justify-center p-4 pt-24">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setOpen(false)} aria-hidden />
          <div className="relative w-full max-w-xl animate-fade-up panel overflow-hidden shadow-card">
            <div className="flex items-center gap-2 border-b border-edge px-4">
              <Search size={16} className="text-muted" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by symbol or name (e.g. BTC, ethereum)"
                className="h-12 flex-1 bg-transparent text-sm text-content placeholder:text-muted focus:outline-none"
              />
              <button onClick={() => setOpen(false)} className="rounded p-1 text-muted hover:text-content" aria-label="Close search">
                <X size={16} />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {loading && <p className="px-3 py-4 text-xs text-muted">Searching Binance markets…</p>}
              {!loading && query && hits.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-muted">No tracked Binance market matches “{query}”.</p>
              )}
              {!query && (
                <p className="px-3 py-6 text-center text-xs text-muted">
                  Search the {`Binance`} pairs tracked by CryptoPulse.
                </p>
              )}
              {hits.map((hit) => (
                <Link
                  key={hit.pair}
                  href={`/coins/${hit.slug}`}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/[0.05]"
                >
                  <CoinLogo symbol={hit.symbol} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-content">{hit.name}</p>
                    <p className="text-2xs text-muted">{hit.pair}</p>
                  </div>
                  <div className="text-right">
                    <p className="tnum text-sm text-content">{formatPrice(hit.price)}</p>
                    <Change value={hit.change24h} className="text-2xs" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
