import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { formatMoney, type Evaluation } from '../../../src/engine';
import { Icon } from '../../shared';

export type DrawerTarget = { kind: 'total' } | { kind: 'line' | 'obligation'; id: string };

interface CanvasProps {
  dealName: string;
  evaluation: Evaluation;
  currency: string;
  onOpen: (target: DrawerTarget) => void;
}

const MOST_LINES = 6;
const NODE_HEIGHT = 48;
const GAP = 8;
const DEAL_HEIGHT = 68;
const PAD = 12;

/** Shortens a name to what fits. The full name stays in the accessible label and tooltip. */
function fit(text: string, width: number): string {
  const most = Math.max(4, Math.floor(width / 7.2));
  return text.length <= most ? text : `${text.slice(0, most - 1).trimEnd()}…`;
}

const customers = (count: number): string => `${count} ${count === 1 ? 'customer' : 'customers'}`;

export function headline(evaluation: Evaluation, currency: string): string {
  const { lines, obligations, totalCents } = evaluation;
  if (lines.length > 0) return `Owed back: ${formatMoney(totalCents, currency)} to ${customers(lines.length)}`;
  if (obligations.length > 0) return `No money owed, ${obligations.length === 1 ? '1 obligation' : `${obligations.length} obligations`}`;
  return 'Nothing owed at these terms';
}

export function Canvas({ dealName, evaluation, currency, onOpen }: CanvasProps) {
  const titleId = useId();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(376);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setWidth(Math.max(280, Math.floor(element.clientWidth))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { lines, obligations } = evaluation;
  const nodes = [
    ...lines.map((line) => ({
      key: line.customerId,
      target: { kind: 'line', id: line.customerId } as DrawerTarget,
      name: line.customerName,
      word: 'Owed',
      detail: formatMoney(line.amountCents, currency),
      owed: true,
    })),
    ...obligations.map((item) => ({
      key: item.promiseId,
      target: { kind: 'obligation', id: item.promiseId } as DrawerTarget,
      name: item.customerName,
      word: 'Obligation',
      detail: item.text,
      owed: false,
    })),
  ];
  const shown = showAll ? nodes : nodes.slice(0, MOST_LINES);
  const hidden = nodes.length - shown.length;
  const hiddenOwed = lines.slice(MOST_LINES).reduce((sum, line) => sum + line.amountCents, 0n);

  // Never narrower than its own caption, "per seat per year".
  const dealWidth = Math.max(128, Math.min(180, Math.floor(width * 0.35)));
  const nodeWidth = Math.min(320, Math.floor(width * 0.53), width - dealWidth - 20);
  const nodeX = width - nodeWidth - 1;
  const height = Math.max(DEAL_HEIGHT, shown.length * (NODE_HEIGHT + GAP) - GAP) + 2;
  const dealY = (height - DEAL_HEIGHT) / 2;
  const middle = height / 2;

  function onKey(event: KeyboardEvent, target: DrawerTarget) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen(target);
  }

  return (
    <div className="canvas" ref={frame}>
      <svg width={width} height={height} role="group" aria-labelledby={titleId}>
        <title id={titleId}>{`${dealName}: ${headline(evaluation, currency)}`}</title>
        {shown.map((node, index) => {
          const y = index * (NODE_HEIGHT + GAP) + 1 + NODE_HEIGHT / 2;
          const bend = (dealWidth + nodeX) / 2;
          return (
            <path key={node.key} className={`line ${node.owed ? 'line-owed' : 'line-obligation'}`} d={`M${dealWidth} ${middle} C${bend} ${middle} ${bend} ${y} ${nodeX} ${y}`} />
          );
        })}
        <g>
          <title>{dealName}</title>
          <rect className="deal-box" x={1} y={dealY} width={dealWidth - 1} height={DEAL_HEIGHT} rx={6} />
          <text className="node-name" x={PAD} y={dealY + 22}>{fit(dealName, dealWidth - 2 * PAD)}</text>
          <text className="node-money" x={PAD} y={dealY + 42}>{formatMoney(evaluation.effectivePriceCents, currency)}</text>
          <text className="node-small" x={PAD} y={dealY + 58}>per seat per year</text>
        </g>
        {shown.map((node, index) => {
          const y = index * (NODE_HEIGHT + GAP) + 1;
          return (
            <g
              key={node.key}
              className={`node ${node.owed ? 'node-owed' : 'node-obligation'}`}
              role="button"
              tabIndex={0}
              aria-label={`${node.name}, ${node.word} ${node.detail}`}
              data-target={node.key}
              onClick={() => onOpen(node.target)}
              onKeyDown={(event) => onKey(event, node.target)}
            >
              <title>{node.name}</title>
              <rect x={nodeX} y={y} width={nodeWidth} height={NODE_HEIGHT} rx={6} />
              <text className="node-name" x={nodeX + PAD} y={y + 20}>{fit(node.name, nodeWidth - 2 * PAD)}</text>
              <Icon name={node.owed ? 'owed' : 'obligation'} size={14} x={nodeX + PAD} y={y + 27} />
              <text className="node-state" x={nodeX + PAD + 19} y={y + 38}>
                {node.owed ? <>{node.word} <tspan className="node-amount">{node.detail}</tspan></> : fit(node.detail, nodeWidth - 2 * PAD - 19)}
              </text>
            </g>
          );
        })}
      </svg>
      {(hidden > 0 || showAll) && nodes.length > MOST_LINES && (
        <button type="button" className="more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? `Show the ${MOST_LINES} largest` : `and ${hidden} more${hiddenOwed > 0n ? `, ${formatMoney(hiddenOwed, currency)}` : ''}`}
        </button>
      )}
    </div>
  );
}
