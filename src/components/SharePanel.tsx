'use client';

import { useCallback, useRef, useState } from 'react';
import type { ShareRow } from '@/lib/api';
import { copy } from '@/lib/copy';
import { newToken, hashToken, shareStatus } from '@/lib/shareToken';
import { shareMessage } from '@/lib/whatsapp';
import { LoadState } from './LoadState';
import { useApi, useClock } from './Providers';
import { useLoad } from './useLoad';
import { WhatsAppButton } from './WhatsAppButton';

const MAX_ACTIVE = 5;
const day = (iso: string) => iso.slice(0, 10);

export interface SharePanelProps {
  /** A final pay run. A draft never gets a share panel. */
  payRunId: string;
  workerName: string;
  /** `YYYY-MM-01`. */
  month: string;
}

interface Shown {
  link: string;
  expiresOn: string;
}

/**
 * Share links for one final payslip. The token is made in the browser and only its SHA-256 hash is stored, so the link is
 * shown once, here, and cannot be read back later.
 */
export function SharePanel({ payRunId, workerName, month }: SharePanelProps) {
  const api = useApi();
  const clock = useClock();
  const load = useCallback(() => api.shares.list(payRunId), [api, payRunId]);
  const { result, reload } = useLoad(load);
  const [changed, setChanged] = useState<Record<string, ShareRow>>({});
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState<string | null>(null);
  const inFlight = useRef(false);

  const rows = result.state === 'ready' ? result.data.map((r) => changed[r.id] ?? r) : [];
  const activeCount = rows.filter((r) => shareStatus(r, clock.nowMs()) === 'active').length;

  async function share() {
    if (inFlight.current) return;
    setError(null);
    setCopied(null);
    if (activeCount >= MAX_ACTIVE) {
      setError(copy.share.limit);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      const token = newToken();
      const hash = await hashToken(token);
      const made = await api.shares.create(payRunId, hash);
      if (!made.ok) {
        setError(made.message);
        return;
      }
      setShown({ link: `${window.location.origin}/payslip/${token}`, expiresOn: day(made.data.expiresAt) });
      reload();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function turnOff(id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setTurningOff(id);
    setError(null);
    try {
      const done = await api.shares.revoke(id);
      if (!done.ok) setError(done.message);
      else setChanged((c) => ({ ...c, [id]: done.data }));
    } finally {
      inFlight.current = false;
      setTurningOff(null);
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(copy.share.copied);
    } catch {
      setCopied(copy.share.copyFailed);
    }
  }

  return (
    <section className="share-panel">
      <h2>{copy.share.heading}</h2>
      <p>
        <button type="button" disabled={busy} onClick={() => void share()}>
          {busy ? copy.share.making : copy.share.button}
        </button>
      </p>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {shown ? (
        <div className="card">
          <h3>{copy.share.linkHeading}</h3>
          <p className="muted">{copy.share.onceNote}</p>
          <p>
            <input readOnly aria-label={copy.share.linkHeading} value={shown.link} onFocus={(e) => e.currentTarget.select()} style={{ width: '100%' }} />
          </p>
          <div className="row">
            <button type="button" className="secondary" onClick={() => void copyLink(shown.link)}>
              {copy.share.copy}
            </button>
            <WhatsAppButton label={copy.share.whatsapp} message={shareMessage({ workerName, month, link: shown.link, expiresOn: shown.expiresOn })} />
          </div>
          {copied ? <p role="status">{copied}</p> : null}
          <p>
            <button type="button" className="secondary" onClick={() => setShown(null)}>
              {copy.share.hide}
            </button>
          </p>
        </div>
      ) : null}

      <h3>{copy.share.listHeading}</h3>
      <LoadState state={result.state} message={result.state === 'error' ? result.message : undefined} onRetry={reload}>
        {rows.length === 0 ? (
          <p>{copy.share.empty}</p>
        ) : (
          <ul>
            {rows.map((r) => {
              const status = shareStatus(r, clock.nowMs());
              return (
                <li key={r.id}>
                  {copy.share.item(day(r.createdAt), day(r.expiresAt), status)}{' '}
                  {status === 'active' ? (
                    <button type="button" className="secondary" disabled={turningOff === r.id} onClick={() => void turnOff(r.id)}>
                      {copy.share.turnOff}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </LoadState>
    </section>
  );
}