import { events, router } from '@forge/bridge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluate, type Deal, type FieldErrors } from '../../../src/engine';
import type { PanelData } from '../../../src/shared/api';
import { Banner, Button, call, FailureBanner, Icon, SetUpDemoBook, type Failure } from '../../shared';
import { Canvas, headline, type DrawerTarget } from './Canvas';
import { ApplyCard } from './ApplyCard';
import { ApprovalCard, LowestSafePriceCard, NearMisses } from './Cards';
import { DETAIL_KEYS, DetailFields } from './DealFields';
import { Drawer } from './Drawer';
import { emptyForm, formFromDeal, percentToText, readForm, sameDeal, type DealForm } from './form';
import { Sliders } from './Sliders';

function Skeleton() {
  return (
    <div className="panel" aria-busy="true">
      <p className="de-subtle">Loading this deal...</p>
      <div className="blank blank-title" />
      <div className="blank blank-canvas" />
      <div className="blank blank-sliders" />
    </div>
  );
}

/** Says the total aloud once changes have stopped for a second. */
function LiveTotal({ text }: { text: string }) {
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSpoken(text), 1000);
    return () => clearTimeout(timer);
  }, [text]);
  return <div className="de-hidden" aria-live="polite">{spoken}</div>;
}

export function App() {
  const [data, setData] = useState<PanelData | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    const result = await call('getPanel', {});
    if (result.ok) setData(result.data);
    else setFailure(result);
  }, []);

  useEffect(() => void load(), [load]);

  if (failure) {
    return <div className="panel"><FailureBanner failure={failure} action={<Button onClick={load}>Try again</Button>} /></div>;
  }
  if (!data) return <Skeleton />;
  return <DealPanel data={data} onData={setData} />;
}

function DealPanel({ data, onData }: { data: PanelData; onData: (data: PanelData) => void }) {
  const { deal: savedDeal, customers, baseCurrency, today, permissions } = data;
  const [form, setForm] = useState<DealForm>(() => (savedDeal ? formFromDeal(savedDeal) : emptyForm(baseCurrency)));
  const [failure, setFailure] = useState<Failure | null>(null);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState<'saving' | 'loading' | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [demoKey, setDemoKey] = useState<string | null>(null);
  const [triedToSave, setTriedToSave] = useState(false);
  const opener = useRef<Element | null>(null);

  const { deal, errors: formErrors } = useMemo(() => readForm(form, baseCurrency), [form, baseCurrency]);
  const errors = { ...serverErrors, ...formErrors };
  const evaluateDeal = (terms: Deal) => evaluate({ deal: terms, customers, baseCurrency, today });
  const evaluation = useMemo(() => (deal ? evaluateDeal(deal) : null), [deal, data]);
  const saved = useMemo(() => (savedDeal ? evaluateDeal(savedDeal) : null), [data]);
  const unsaved = !savedDeal || !deal || !sameDeal(deal, savedDeal);
  const disabled = !permissions.canEdit || busy !== null;

  /** True when the fields hold something the person typed that is not saved. A reload keeps it. */
  const typed = savedDeal ? !deal || !sameDeal(deal, savedDeal) : JSON.stringify(form) !== JSON.stringify(emptyForm(baseCurrency));
  const [detailsOpen, setDetailsOpen] = useState(false);

  function change(part: Partial<DealForm>) {
    setForm((current) => ({ ...current, ...part }));
    setServerErrors({});
    setJustSaved(false);
  }

  async function save() {
    setTriedToSave(true);
    if (!deal) return;
    setBusy('saving');
    setFailure(null);
    const result = await call('saveDeal', { deal, expectedVersion: savedDeal?.version ?? 0, registerVersion: data.registerVersion });
    setBusy(null);
    if (result.ok) {
      onData(result.data);
      if (result.data.deal) setForm(formFromDeal(result.data.deal));
      setJustSaved(true);
    } else {
      setFailure(result);
      setServerErrors(result.fields ?? {});
    }
  }

  async function reload() {
    setBusy('loading');
    const result = await call('getPanel', {});
    setBusy(null);
    if (!result.ok) return setFailure(result);
    setFailure(null);
    onData(result.data);
    if (!typed) setForm(result.data.deal ? formFromDeal(result.data.deal) : emptyForm(result.data.baseCurrency));
  }

  // Jira does not reload the panel when the ticket changes, for example when it moves to Approved.
  const latest = useRef({ data, typed, busy });
  latest.current = { data, typed, busy };
  useEffect(() => {
    async function refresh() {
      const before = latest.current;
      if (before.busy) return;
      const result = await call('getPanel', {});
      // Anything that happened on this screen meanwhile is newer than this answer.
      if (!result.ok || latest.current.data !== before.data || latest.current.busy) return;
      onData(result.data);
      if (!latest.current.typed) setForm(result.data.deal ? formFromDeal(result.data.deal) : emptyForm(result.data.baseCurrency));
    }
    const subscription = events.on('JIRA_ISSUE_CHANGED', () => void refresh()).catch(() => undefined);
    return () => void subscription.then((s) => s?.unsubscribe());
  }, [onData]);

  function open(target: DrawerTarget) {
    if (!drawer) opener.current = document.activeElement;
    setDrawer(target);
  }

  function close() {
    setDrawer(null);
    // The page behind is inert until the drawer is gone, so focus moves on the next frame.
    requestAnimationFrame(() => (opener.current as HTMLElement | null)?.focus());
  }

  const failureBanner = failure && (
    <FailureBanner
      failure={failure}
      action={(failure.code === 'CONFLICT' || failure.code === 'STALE') && <Button busy={busy === 'loading'} onClick={reload}>Reload</Button>}
    />
  );

  if (!savedDeal && !permissions.canEdit) {
    return (
      <div className="panel">
        <p>There is no deal on this ticket yet.</p>
        <p className="de-subtle">You can view deals here. To start one, you need permission to edit this ticket.</p>
      </div>
    );
  }

  if (!savedDeal) {
    // An untouched form shows no errors until someone tries to save it.
    const visible = triedToSave ? errors : Object.fromEntries(Object.entries(errors).filter(([key]) => key !== 'customerName'));
    return (
      <div className="panel">
        <p>There is no deal on this ticket yet.</p>
        <section className="de-card">
          <h2>Start a deal</h2>
          <DetailFields form={form} errors={visible} disabled={disabled} onChange={change} customers={customers} baseCurrency={baseCurrency} />
          <Sliders form={form} errors={visible} disabled={disabled} onChange={change} />
          {failureBanner}
          <div><Button look="primary" busy={busy === 'saving'} onClick={save}>Save terms</Button></div>
        </section>
        {demoKey ? (
          <Banner tone="success" title="The demo book is ready" action={<Button onClick={() => void router.open(`/browse/${demoKey}`)}>Open {demoKey}</Button>}>
            Renewal: Halden Freight is on {demoKey}.
          </Banner>
        ) : (
          permissions.canSetUpDemo && customers.length === 0 && (
            <section className="demo">
              <p className="de-subtle">New here? Add twelve made-up customers and a demo deal ticket.</p>
              <SetUpDemoBook onDone={setDemoKey} />
            </section>
          )
        )}
      </div>
    );
  }

  const calm = evaluation !== null && evaluation.totalCents === 0n && evaluation.obligations.length === 0;
  const title = evaluation ? headline(evaluation, baseCurrency) : 'Fix the marked fields to see what this deal owes';
  const detailError = DETAIL_KEYS.some((key) => errors[key]);

  return (
    <div className="layers">
      <main className="panel" {...(drawer ? { inert: '' } : {})}>
        {evaluation && evaluation.lines.length > 0 ? (
          <button type="button" className="total total-owed" onClick={() => open({ kind: 'total' })}>{title}</button>
        ) : (
          <h2 className={`total ${calm ? 'total-calm' : ''}`}>{calm && <Icon name="tick" size={20} />}{title}</h2>
        )}
        <LiveTotal text={title} />
        {evaluation && deal && <Canvas dealName={deal.customerName} evaluation={evaluation} currency={baseCurrency} onOpen={open} />}
        {!permissions.canEdit && <p className="de-subtle">You can view this deal. To change it, you need permission to edit this ticket.</p>}
        <Sliders form={form} errors={errors} disabled={disabled} onChange={change} />
        <details className="details" open={detailsOpen || detailError} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
          <summary>Deal details</summary>
          <DetailFields form={form} errors={errors} disabled={disabled} onChange={change} customers={customers} baseCurrency={baseCurrency} />
        </details>
        {failureBanner}
        {permissions.canEdit && (
          <div className="de-actions save">
            <Button look={unsaved ? 'primary' : 'default'} disabled={!unsaved || !deal} busy={busy === 'saving'} onClick={save}>Save terms</Button>
            <span role="status" className="de-subtle">
              {unsaved ? 'Unsaved changes' : justSaved ? <span className="calm"><Icon name="tick" /> Saved</span> : ''}
            </span>
          </div>
        )}
        {saved && data.approval.state !== 'no_deal' && <ApprovalCard data={data} saved={saved} unsaved={unsaved} onDone={onData} onReload={reload} />}
        {data.apply && <ApplyCard apply={data.apply} fingerprint={savedDeal.fingerprint} canAdminister={permissions.canAdminister} unsaved={unsaved} onDone={onData} onReload={reload} />}
        {evaluation && (
          <>
            <LowestSafePriceCard evaluation={evaluation} currency={baseCurrency} canUse={!disabled} onUse={(discountBp) => change({ discountBp: percentToText(discountBp) })} />
            <NearMisses evaluation={evaluation} />
          </>
        )}
        <p className="honesty">Discount Echo is a decision aid. It works from the promises people enter or confirm, and it does not give legal advice on what a contract means.</p>
      </main>
      {drawer && evaluation && <Drawer target={drawer} evaluation={evaluation} currency={baseCurrency} onOpen={setDrawer} onClose={close} />}
    </div>
  );
}
