import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useI18n } from './i18n';

export function PageHead({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      {label}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Drawer({ title, onClose, footer, children }: { title: string; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="btn small" onClick={onClose} aria-label={t('close')}><X size={16} aria-hidden /></button>
        </header>
        <div className="body">{children}</div>
        <footer>{footer}</footer>
      </aside>
    </>
  );
}

export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (page: number) => void }) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  return (
    <div className="pager">
      <button className="btn small" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('previous')}</button>
      <span>{t('pageOf', { p: page, n: pages })}</span>
      <button className="btn small" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('next')}</button>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const map: Record<string, [string, Parameters<typeof t>[0]]> = {
    active: ['good', 'active'], review: ['warn', 'review'], hidden: ['', 'hidden'],
    paid: ['good', 'paid'], pending: ['', 'pending'], failed: ['bad', 'failed'], mismatch: ['bad', 'mismatch'], refunded: ['warn', 'refunded'],
  };
  const [tone, key] = map[status] ?? ['', 'none'];
  return <span className={`badge ${tone}`}>{t(key)}</span>;
}

export function Loading({ error }: { error?: string | null }) {
  const { t, errorText } = useI18n();
  return <div className="empty">{error ? errorText(error) : t('loading')}</div>;
}

export const formatDate = (iso: string | null, lang: string) =>
  iso ? new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
