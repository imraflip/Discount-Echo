import { formatMoney, type Evaluation } from '../engine';

export interface NoteInput {
  evaluation: Evaluation;
  baseCurrency: string;
  fingerprint: string;
  accountId: string;
  approverName: string;
  acknowledgedAt: string;
}

type Node = Record<string, unknown>;

const text = (value: string, strong = false): Node => ({ type: 'text', text: value, ...(strong ? { marks: [{ type: 'strong' }] } : {}) });
const paragraph = (...content: Node[]): Node => ({ type: 'paragraph', content });
const bullets = (items: string[]): Node => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(text(item))] })),
});
const REMEDIES = { forward: 'forward price match', rebate: 'rebate' } as const;

/** The comment left on the ticket, in Jira's document format. */
export function buildDecisionNote(input: NoteInput): Node {
  const { evaluation, baseCurrency, fingerprint } = input;
  const when = `${input.acknowledgedAt.slice(0, 10)} ${input.acknowledgedAt.slice(11, 16)} UTC`;
  const people = evaluation.lines.length === 1 ? '1 customer' : `${evaluation.lines.length} customers`;
  const owners = [...new Set([...evaluation.lines, ...evaluation.obligations].map((l) => l.ownerName).filter((name) => name.length > 0))];
  const content: Node[] = [
    paragraph(text('Discount Echo decision note', true)),
    paragraph({ type: 'mention', attrs: { id: input.accountId, text: `@${input.approverName}` } }, text(` acknowledged this cost on ${when}.`)),
    paragraph(text(`Total owed: ${formatMoney(evaluation.totalCents, baseCurrency)}`, true), text(evaluation.lines.length > 0 ? ` to ${people}` : '')),
  ];
  if (evaluation.lines.length > 0) {
    content.push(
      bullets(
        evaluation.lines.map((line) => {
          const remedies = [...new Set(line.promises.filter((p) => p.counted).map((p) => REMEDIES[p.remedy]))];
          return `${line.customerName}: ${formatMoney(line.amountCents, baseCurrency)}, ${remedies.join(' and ')}`;
        }),
      ),
    );
  }
  if (evaluation.obligations.length > 0) {
    content.push(paragraph(text('Obligations', true)), bullets(evaluation.obligations.map((o) => `${o.customerName}: ${o.text}`)));
  }
  if (owners.length > 0) content.push(paragraph(text(`Account owners to tell: ${owners.join(', ')}`)));
  content.push(paragraph(text(`Fingerprint: ${fingerprint.slice(0, 8)}`)));
  return { type: 'doc', version: 1, content };
}
