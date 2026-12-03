import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

export const metadata: Metadata = {
  title: {
    default: 'CryptoPulse — Binance market data and a commercial crypto API',
    template: '%s · CryptoPulse',
  },
  description:
    'CryptoPulse tracks Binance Spot markets with normalized, validated, timestamped data, and exposes it through a commercial market-data API with plans, API keys and usage quotas.',
  applicationName: 'CryptoPulse',
  keywords: ['cryptocurrency', 'market data', 'API', 'Binance', 'prices', 'OHLCV'],
  openGraph: {
    title: 'CryptoPulse',
    description: 'Binance Spot market data, normalized and delivered through a commercial API.',
    type: 'website',
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#05070d' },
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <Providers>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-mint-500 focus:px-4 focus:py-2 focus:text-ink-950"
          >
            Skip to content
          </a>
          <SiteHeader />
          <main id="main" className="mx-auto w-full max-w-7xl px-4 pb-10 pt-8 sm:px-6">
            {children}
          </main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
