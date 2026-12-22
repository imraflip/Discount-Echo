import { useEffect, useRef, type KeyboardEvent } from 'react';
import { formatMoney, type Evaluation, type Step } from '../../../src/engine';
import { Button, StateBadge } from '../../shared';
import type { DrawerTarget } from './Canvas';

interface DrawerProps {
  target: DrawerTarget;
  evaluation: Evaluation;
  currency: string;
  onOpen: (target: DrawerTarget) => void;
  onClose: () => void;
}

function Steps({ steps }: { steps: Step[] }) {
  const last = steps[steps.length - 1]!;
  return (
    <>
      <ol className="steps">
        {steps.slice(0, -1).map((step, index) => (
          <li key={index}>
            <span className="step-words">{step.words}</span>
            <span className="de-money">{step.numbers}</span>
          </li>
        ))}
      </ol>
      <p className="steps-total">{last.words}: <span className="de-money">{last.numbers}</span></p>
    </>
  );
}

/** Shows how one amount was worked out. Focus stays inside until it closes. */
export function Drawer({ target, evaluation, currency, onOpen, onClose }: DrawerProps) {
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const targetKey = target.kind === 'total' ? 'total' : target.id;

  useEffect(() => heading.current?.focus(), [targetKey]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const buttons = [...panel.current!.querySelectorAll<HTMLElement>('button:enabled')];
    const first = buttons[0]!;
    const last = buttons[buttons.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === heading.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const line = target.kind === 'line' ? evaluation.lines.find((item) => item.customerId === target.id) : undefined;
  const obligation = target.kind === 'obligation' ? evaluation.obligations.find((item) => item.promiseId === target.id) : undefined;
  const title = line?.customerName ?? obligation?.customerName ?? 'Total owed';

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label={`How it was worked out: ${title}`} ref={panel} onKeyDown={onKeyDown}>
      <header className="drawer-header">
        <div>
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          {(line || target.kind === 'total') && <StateBadge state="owed" />}
          {obligation && <StateBadge state="obligation" />}
        </div>
        <Button onClick={onClose}>Close</Button>
      </header>
      {line && <Steps steps={line.steps} />}
      {obligation && <Steps steps={obligation.steps} />}
      {target.kind === 'total' && (
        <>
          <p className="de-subtle">Choose a customer to see how its amount was worked out.</p>
          <ul className="sum">
            {evaluation.lines.map((item) => (
              <li key={item.customerId}>
                <button type="button" className="sum-row" onClick={() => onOpen({ kind: 'line', id: item.customerId })}>
                  <span>{item.customerName}</span>
                  <span className="de-money">{formatMoney(item.amountCents, currency)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="steps-total">Total owed: <span className="de-money">{formatMoney(evaluation.totalCents, currency)}</span></p>
        </>
      )}
    </div>
  );
}
