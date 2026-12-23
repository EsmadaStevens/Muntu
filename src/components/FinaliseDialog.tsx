'use client';

import { copy } from '@/lib/copy';

export interface FinaliseDialogProps {
  busy: boolean;
  /** A plain sentence: the figures changed, or the save failed. */
  message: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks, in plain words, before a pay run is frozen. While it saves, Confirm is disabled and says "Saving...". */
export function FinaliseDialog({ busy, message, onConfirm, onCancel }: FinaliseDialogProps) {
  return (
    <section className="notice" role="dialog" aria-modal="false" aria-labelledby="finalise-heading">
      <h2 id="finalise-heading">{copy.finalise.heading}</h2>
      <p>{copy.finalise.body}</p>
      {message ? (
        <p role="alert">
          <strong>{message}</strong>
        </p>
      ) : null}
      <div className="row">
        <button type="button" disabled={busy} onClick={onConfirm}>
          {busy ? copy.finalise.saving : copy.finalise.confirm}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
          {copy.finalise.cancel}
        </button>
      </div>
    </section>
  );
}