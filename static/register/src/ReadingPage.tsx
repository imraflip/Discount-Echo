import { useEffect, useId, useState } from 'react';
import demoContract from '../../../docs/demo-contract.txt?raw';
import { validatePromise, type Contract, type Customer } from '../../../src/engine';
import { MAX_CONTRACT_BYTES, MAX_CONTRACT_CHARACTERS, type Draft, type Reading } from '../../../src/shared/api';
import { Banner, Button, FailureBanner, Icon, StateBadge, call, type Failure } from '../../shared';
import { count, priceText, promiseLines, promiseTitle } from './format';
import { BackLink, PageTitle, useShownErrors, type PageProps } from './parts';
import { PromiseFields } from './PromiseFields';
import { isValidPromise, promiseToText, textToPromise, type PromiseText } from './promiseText';

const POLL_MS = 2000;
const POLL_FAILURES_ALLOWED = 3;
const DEMO_CUSTOMER = 'Penrose Energy';

interface Props extends PageProps {
  customer: Customer;
  contract: Contract;
  jobId: string | null;
  onJob: (jobId: string | null) => void;
  onBack: () => void;
}

export function ReadingPage({ customer, contract, jobId, onJob, onBack, data, onData }: Props) {
  let body;
  if (!data.permissions.canAdminister) {
    body = <p>You need permission to administer this project to read a contract. Ask a project admin.</p>;
  } else if (jobId) {
    body = <ReadingResult key={jobId} jobId={jobId} customer={customer} baseCurrency={data.baseCurrency} onData={onData} onAgain={() => onJob(null)} onBack={onBack} />;
  } else if (!data.settings.readingOn) {
    body = <Banner tone="information" title="Contract reading is turned off">A project admin can turn it on in Settings. You can still write promises by hand.</Banner>;
  } else {
    body = <PasteText customer={customer} contract={contract} onJob={onJob} />;
  }
  return (
    <>
      <BackLink onClick={onBack}>{customer.name}</BackLink>
      <PageTitle>Read contract text</PageTitle>
      <p className="de-subtle">{customer.name}: {contract.product}, {count(contract.seats, 'seat')}, {priceText(contract)}, {count(contract.termMonths, 'month')}</p>
      {body}
    </>
  );
}

function PasteText({ customer, contract, onJob }: { customer: Customer; contract: Contract; onJob: (jobId: string) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const tooLong = text.length > MAX_CONTRACT_CHARACTERS || new TextEncoder().encode(text).length > MAX_CONTRACT_BYTES;
  const showDemo = customer.isDemo && customer.name === DEMO_CUSTOMER;

  async function read() {
    setBusy(true);
    const result = await call('startReading', { contractId: contract.id, text });
    setBusy(false);
    if (result.ok) onJob(result.data.jobId);
    else setFailure(result);
  }

  return (
    <form className="form form-wide" noValidate onSubmit={(event) => { event.preventDefault(); void read(); }}>
      {failure && <FailureBanner failure={failure} />}
      <div className="de-field">
        <label htmlFor={id}>Paste contract text</label>
        <textarea id={id} className="de-input paste" value={text} aria-invalid={tooLong || undefined} aria-describedby={`${id}-count`} onChange={(event) => { setText(event.target.value); setFailure(null); }} />
        <span id={`${id}-count`} className={tooLong ? 'de-field-error' : 'de-hint'}>
          {text.length.toLocaleString('en')} of {MAX_CONTRACT_CHARACTERS.toLocaleString('en')} characters
          {tooLong && '. This text is too long to read at once. Paste only the part with the promises.'}
        </span>
      </div>
      <p className="de-hint">The text is read by an Atlassian-hosted model and is not kept.</p>
      <div className="de-actions">
        <Button type="submit" look="primary" busy={busy} disabled={tooLong || text.trim() === ''}>Read contract</Button>
        {showDemo && <Button disabled={busy} onClick={() => { setText(demoContract); setFailure(null); }}>Try the demo contract</Button>}
      </div>
    </form>
  );
}

interface ResultProps {
  jobId: string;
  customer: Customer;
  baseCurrency: string;
  onData: PageProps['onData'];
  onAgain: () => void;
  onBack: () => void;
}

function ReadingResult({ jobId, customer, baseCurrency, onData, onAgain, onBack }: ResultProps) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    async function poll() {
      const result = await call('getReading', { jobId });
      if (!current) return;
      if (result.ok) {
        failures = 0;
        setReading(result.data);
        if (result.data.status !== 'queued' && result.data.status !== 'reading') return;
      } else if (result.code !== 'SERVER_ERROR' || ++failures >= POLL_FAILURES_ALLOWED) {
        return setFailure(result);
      }
      timer = setTimeout(poll, POLL_MS);
    }
    void poll();
    return () => { current = false; clearTimeout(timer); };
  }, [jobId, attempt]);

  const again = <Button onClick={onAgain}>Read another</Button>;
  const byHand = <Button onClick={onBack}>Back to {customer.name}</Button>;

  if (failure) {
    return <FailureBanner failure={failure} action={<div className="de-actions"><Button onClick={() => { setFailure(null); setAttempt((n) => n + 1); }}>Try again</Button>{again}</div>} />;
  }
  if (!reading || reading.status === 'queued' || reading.status === 'reading') {
    return (
      <div className="de-card" role="status">
        <h3>Reading</h3>
        <p>This can take a minute. You can look at other customers and come back to this contract.</p>
      </div>
    );
  }
  if (reading.status === 'nothing_found') {
    return (
      <Banner tone="information" title="No promises found in this text" action={<div className="de-actions">{again}{byHand}</div>}>
        Check that you pasted the right part of the contract, or write the promise by hand.
      </Banner>
    );
  }
  if (reading.status === 'limit_reached') {
    return (
      <Banner tone="warning" title="Contract reading has reached its hourly limit" action={<div className="de-actions">{again}{byHand}</div>}>
        Try again after the hour, or write the promise by hand.
      </Banner>
    );
  }
  if (reading.status === 'failed') {
    return (
      <Banner tone="danger" title="This contract could not be read" action={<div className="de-actions">{again}{byHand}</div>}>
        Try again, or write the promise by hand.
        {reading.reference && <> Reference code: <code>{reading.reference}</code></>}
      </Banner>
    );
  }

  const waiting = reading.drafts.filter((d) => d.status === 'suggested');
  // Built from the latest state, so two quick confirms do not undo each other on screen.
  const markConfirmed = (id: string) => setReading((now) => now && { ...now, drafts: now.drafts.map((d) => (d.id === id ? { ...d, status: 'confirmed' } : d)) });
  return (
    <>
      <p role="status">
        {waiting.length > 0 ? `${count(waiting.length, 'suggestion')}. Nothing counts until you confirm it.` : 'Every suggestion has been dealt with.'}
      </p>
      {reading.drafts.map((draft) => (
        <DraftCard key={draft.id} draft={draft} customer={customer} baseCurrency={baseCurrency} primary={draft.id === waiting[0]?.id}
          onConfirmed={(data) => { markConfirmed(draft.id); onData(data); }} onDiscarded={setReading} />
      ))}
      <div className="de-actions">{again}{byHand}</div>
    </>
  );
}

interface DraftProps {
  draft: Draft;
  customer: Customer;
  baseCurrency: string;
  primary: boolean;
  onConfirmed: PageProps['onData'];
  onDiscarded: (reading: Reading) => void;
}

function DraftCard({ draft, customer, baseCurrency, primary, onConfirmed, onDiscarded }: DraftProps) {
  const [text, setText] = useState<PromiseText>(() => promiseToText(draft.promise));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'confirm' | 'discard' | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const terms = textToPromise(text);
  const shown = useShownErrors({ ...validatePromise(terms), ...failure?.fields });
  const title = promiseTitle(terms);

  if (draft.status === 'confirmed') {
    return <Banner tone="success" title={`Promise added to ${customer.name}`}>{title}</Banner>;
  }
  if (draft.status === 'discarded') {
    return <p className="de-subtle discarded"><Icon name="dash" /> Discarded: {title}</p>;
  }

  async function confirm() {
    shown.showAll();
    if (!isValidPromise(terms)) return setEditing(true);
    setBusy('confirm');
    const result = await call('confirmDraft', { draftId: draft.id, promise: terms });
    setBusy(null);
    if (result.ok) onConfirmed(result.data);
    else setFailure(result);
  }
  async function discard() {
    setBusy('discard');
    const result = await call('discardDraft', { draftId: draft.id });
    setBusy(null);
    if (result.ok) onDiscarded(result.data);
    else setFailure(result);
  }

  return (
    <section className="de-card" aria-label={`Suggested promise: ${title}`}>
      <div className="split">
        <div className="fields">
          <div><StateBadge state="suggested" /></div>
          {editing ? (
            <PromiseFields text={text} errorOf={shown.of} onChange={(next, ...fields) => { setText((now) => ({ ...now, ...next })); setFailure(null); fields.forEach(shown.touch); }} />
          ) : (
            <>
              <h3>{title}</h3>
              {promiseLines(terms, baseCurrency).map((line) => <p key={line}>{line}</p>)}
            </>
          )}
        </div>
        <div className="source">
          <h4>From the contract</h4>
          <blockquote><mark>{draft.sourceQuote}</mark></blockquote>
        </div>
      </div>
      {failure && <FailureBanner failure={failure} />}
      <div className="de-actions">
        <Button look={primary ? 'primary' : 'default'} busy={busy === 'confirm'} disabled={busy !== null} onClick={() => void confirm()}>Confirm promise</Button>
        {!editing && <Button disabled={busy !== null} onClick={() => setEditing(true)}>Edit</Button>}
        <Button look="subtle" busy={busy === 'discard'} disabled={busy !== null} onClick={() => void discard()}>Discard</Button>
      </div>
    </section>
  );
}
