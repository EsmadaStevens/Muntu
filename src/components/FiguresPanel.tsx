import { copy } from '@/lib/copy';
import { formatKwacha } from '@/lib/kwacha';
import type { CheckView } from '@/lib/minimumWageCheck';
import type { PreviewState } from './PayRunPreview';
import { takenFromPay } from './ResultLines';

const F = copy.payRunPage.figures;
const money = (n: number | null) => (n === null ? copy.payResult.notCalculated : formatKwacha(n));

function wageWords(view: CheckView): string {
  if (view.kind === 'pass') return F.wagePass;
  if (view.kind === 'shortfall') return F.wageShort(view.total.shortfall > 0 ? view.total.shortfall : view.components.reduce((s, c) => s + c.shortfall, 0));
  if (view.kind === 'notVerified') return copy.payResult.rateNotVerified;
  return F.wageEmpty;
}

/** The side panel on a wide screen: the figures that matter while the form is filled. The same numbers as the preview. */
export function FiguresPanel({ preview, wage }: { preview: PreviewState; wage: CheckView }) {
  const r = preview.kind === 'ready' ? preview.built.result : null;
  return (
    <section className="figures card" aria-label={F.heading}>
      <h2>{F.heading}</h2>
      {r ? (
        <dl className="lines">
          <div className="line line-total">
            <dt>{copy.payResult.net}</dt>
            <dd className="figure-big">{money(r.netPay)}</dd>
          </div>
          <div className="line">
            <dt>{F.deductions}</dt>
            <dd>{money(takenFromPay(r))}</dd>
          </div>
          <div className="line">
            <dt>{copy.payResult.employerTotalCost}</dt>
            <dd>{money(r.employerTotalCost)}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted">{F.waiting}</p>
      )}
      <p className={`figure-wage figure-wage-${wage.kind}`}>
        <span className="tile-label">{F.wageLabel}</span> {wageWords(wage)}
      </p>
    </section>
  );
}
