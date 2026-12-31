import type { CSSProperties, ReactNode } from 'react';
import { ApiError } from '../api/client';
import { Icon, type IconName } from './icons';

export function PageHeader({ title, subtitle, eyebrow, actions }: {
  title: string;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ children, className = '', delay = 0, title, aside }: {
  children: ReactNode;
  className?: string;
  delay?: number;
  title?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className={`card enter ${className}`} style={{ animationDelay: `${delay}ms` } as CSSProperties}>
      {(title || aside) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

const TONE: Record<string, string> = {
  success: 'good',
  ok: 'good',
  live: 'good',
  ready: 'good',
  postgres: 'good',
  's3-object-lock': 'good',
  failure: 'bad',
  denied: 'warn',
  memory: 'info',
  unavailable: 'bad',
};

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const tone = TONE[status] ?? 'neutral';
  return (
    <span className={`pill pill-${tone}`} data-status={status}>
      <span className="pill-dot" aria-hidden="true" />
      {label ?? status.replace(/_/g, ' ')}
    </span>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton" role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton-line" style={{ width: `${95 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, text, icon = 'knowledge' }: { title: string; text?: string; icon?: IconName }) {
  return (
    <div className="empty-state">
      <div className="empty-orb" aria-hidden="true">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
    </div>
  );
}

/** Shows an API failure with its code, so a 403 reads as a role problem rather than a crash. */
export function ErrorBox({ error }: { error: unknown }) {
  if (error === null || error === undefined) return null;
  const message = error instanceof ApiError
    ? `${error.code} (HTTP ${error.status}): ${error.message}`
    : error instanceof Error ? error.message : 'Unexpected error';
  return (
    <div className="banner banner-bad" role="alert">
      <span className="banner-text">{message}</span>
    </div>
  );
}
