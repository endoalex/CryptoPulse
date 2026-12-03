import Link from 'next/link';

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md py-8">
      <div className="panel p-6 shadow-card">
        <Link href="/" className="text-2xs uppercase tracking-wider text-mint-400">
          CryptoPulse
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-content">{title}</h1>
        {subtitle && <p className="mt-1 text-xs leading-relaxed text-muted">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </div>
      {footer && <div className="mt-4 text-center text-xs text-muted">{footer}</div>}
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-2xs text-danger">{message}</p>;
}
