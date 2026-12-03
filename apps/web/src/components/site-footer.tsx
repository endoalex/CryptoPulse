import Link from 'next/link';

const LINKS = {
  Product: [
    { href: '/markets', label: 'Markets' },
    { href: '/exchanges', label: 'Exchanges' },
    { href: '/pricing', label: 'API pricing' },
    { href: '/developers', label: 'Documentation' },
  ],
  Developers: [
    { href: '/developers#quickstart', label: 'Quickstart' },
    { href: '/developers#endpoints', label: 'Endpoints' },
    { href: '/developers#errors', label: 'Error reference' },
    { href: '/api/docs', label: 'OpenAPI / Swagger' },
  ],
  Account: [
    { href: '/login', label: 'Sign in' },
    { href: '/register', label: 'Create account' },
    { href: '/dashboard', label: 'Dashboard' },
  ],
};

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-edge bg-[rgb(var(--panel))]">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div>
          <p className="text-sm font-semibold text-content">
            Crypto<span className="text-mint-400">Pulse</span>
          </p>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted">
            Cryptocurrency market data and a commercial market-data API. Initial market data provider: Binance Spot
            public endpoints. All prices are exchange-specific and not a global valuation.
          </p>
        </div>
        {Object.entries(LINKS).map(([group, items]) => (
          <div key={group}>
            <p className="text-2xs font-semibold uppercase tracking-wider text-muted">{group}</p>
            <ul className="mt-3 space-y-2">
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-xs text-muted transition-colors hover:text-content">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-edge px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 text-2xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} CryptoPulse. Market data © Binance, provided for informational purposes only.</p>
          <p>
            Not investment advice. CryptoPulse is a data platform, not a trading venue or broker.
          </p>
        </div>
      </div>
    </footer>
  );
}
