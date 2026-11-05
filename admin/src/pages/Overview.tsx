import { useState } from 'react';
import { api, useResource } from '../api';
import { useI18n } from '../i18n';
import { Loading, PageHead } from '../ui';

interface Daily { day: string; n: number }

function fillDays(since: string, days: number, rows: Daily[]) {
  const counts = new Map(rows.map((row) => [row.day, row.n]));
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(Date.parse(`${since}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10);
    return { day, n: counts.get(day) ?? 0 };
  });
}

/** One measure per chart, so each keeps its own honest scale. */
function DailyBars({ title, series, lang }: { title: string; series: Daily[]; lang: string }) {
  const { t } = useI18n();
  const max = Math.max(1, ...series.map((point) => point.n));
  const label = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <div className="card">
      <h2>{title}</h2>
      <div className="bars" role="img" aria-label={`${title}: ${series.map((p) => `${label(p.day)} ${p.n}`).join(', ')}`}>
        {series.map((point) => (
          <button key={point.day} className="bar-hit" aria-label={`${label(point.day)}: ${point.n}`}>
            <span className="bar" style={{ height: point.n === 0 ? 0 : `${Math.max(4, (point.n / max) * 100)}%` }} />
            <span className="bar-tip">{label(point.day)}: {point.n}</span>
          </button>
        ))}
      </div>
      <div className="bar-axis"><span>{label(series[0].day)}</span><span>{label(series[series.length - 1].day)}</span></div>
      <details className="data">
        <summary>{t('showData')}</summary>
        <table>
          <thead><tr><th>{t('day')}</th><th>{t('count')}</th></tr></thead>
          <tbody>{series.map((point) => <tr key={point.day}><td>{label(point.day)}</td><td className="num">{point.n}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}

export function Overview({ go }: { go: (page: string, filter?: string) => void }) {
  const { t, lang, pick } = useI18n();
  const { data, error, reload } = useResource('/overview');
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;

  const clearDemo = async () => {
    if (!window.confirm(t('confirmDemo'))) return;
    setBusy(true);
    await api('/demo/clear', 'POST').finally(() => setBusy(false));
    await reload();
  };

  const { since, days } = data.daily;
  return (
    <>
      <PageHead title={t('overview')} />
      {data.hasDemoData && (
        <div className="banner">
          <span>{t('demoWarning')}</span>
          <button className="btn small" disabled={busy} onClick={clearDemo}>{t('removeDemo')}</button>
        </div>
      )}
      {data.paymentIssues > 0 && <div className="banner bad">{t('mismatchWarning', { n: data.paymentIssues })}</div>}
      {data.products.review > 0 && (
        <div className="banner">
          <span>{t('reviewWarning', { n: data.products.review })}</span>
          <button className="btn small" onClick={() => go('products', 'review')}>{t('openReview')}</button>
        </div>
      )}
      <div className="grid tiles">
        <div className="tile"><div className="label">{t('usersTotal')}</div><div className="value">{data.users}</div><div className="sub">{t('thisWeek', { n: data.usersWeek })}</div></div>
        <div className="tile"><div className="label">{t('looksTotal')}</div><div className="value">{data.looks}</div><div className="sub">{t('thisWeek', { n: data.looksWeek })}</div></div>
        <div className="tile"><div className="label">{t('clicksTotal')}</div><div className="value">{data.clicks}</div></div>
        <div className="tile"><div className="label">{t('revenue')}</div><div className="value">${data.revenueUsd.toLocaleString('en-US')}</div><div className="sub">{t('approxUsd', { n: data.payments })}</div></div>
      </div>
      <div className="grid two">
        <DailyBars title={`${t('looksDaily')} · ${t('last14')}`} series={fillDays(since, days, data.daily.looks)} lang={lang} />
        <DailyBars title={`${t('clicksDaily')} · ${t('last14')}`} series={fillDays(since, days, data.daily.clicks)} lang={lang} />
      </div>
      <div className="grid two">
        <div className="card">
          <h2>{t('topOccasions')}</h2>
          {data.topOccasions.length === 0 ? <p className="hint">{t('noData')}</p> : (
            <table><tbody>{data.topOccasions.map((row: any) => <tr key={row.name_en}><td>{pick(row)}</td><td className="num">{row.n}</td></tr>)}</tbody></table>
          )}
        </div>
        <div className="card">
          <h2>{t('catalogHealth')}</h2>
          <table><tbody>
            <tr><td>{t('active')}</td><td className="num">{data.products.active}</td></tr>
            <tr><td>{t('review')}</td><td className="num">{data.products.review}</td></tr>
            <tr><td>{t('hidden')}</td><td className="num">{data.products.hidden}</td></tr>
          </tbody></table>
        </div>
      </div>
    </>
  );
}
