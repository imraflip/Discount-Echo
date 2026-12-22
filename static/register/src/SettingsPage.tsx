import { useEffect, useState } from 'react';
import type { Person, RegisterData, Result } from '../../../src/shared/api';
import { Banner, Button, Checkbox, FailureBanner, Field, call, type Failure } from '../../shared';
import { PageTitle, SaveFailure, type PageProps } from './parts';

export function SettingsPage(props: PageProps) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const { settings, permissions } = props.data;

  if (!permissions.canAdminister) {
    return (
      <>
        <PageTitle>Settings</PageTitle>
        <p>You need permission to administer this project to change these settings. Ask a project admin.</p>
      </>
    );
  }
  if (editing) {
    return <SettingsForm {...props} onDone={(wasSaved) => { setEditing(false); setSaved(wasSaved); }} />;
  }
  return (
    <>
      <PageTitle actions={<Button onClick={() => { setEditing(true); setSaved(false); }}>Edit</Button>}>Settings</PageTitle>
      {saved && <Banner tone="success" title="Settings saved" />}
      <dl className="settings">
        <dt>Finance approvers</dt>
        <dd>
          {settings.approvers.length === 0 ? 'None yet. A deal that owes money cannot be approved until you add one.' : settings.approvers.map((p) => <div key={p.accountId}>{p.name}</div>)}
        </dd>
        <dt>Base currency</dt>
        <dd>{settings.baseCurrency}</dd>
        <dt>Contract reading</dt>
        <dd>{settings.readingOn ? 'On' : 'Off'}<div className="de-hint">Text is read by an Atlassian-hosted model.</div></dd>
      </dl>
    </>
  );
}

function SettingsForm({ data, onData, onReload, onDone }: PageProps & { onDone: (saved: boolean) => void }) {
  const { settings } = data;
  const [currency, setCurrency] = useState(settings.baseCurrency);
  const [readingOn, setReadingOn] = useState(settings.readingOn);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const currencyError = /^[A-Z]{3}$/.test(currency) ? failure?.fields?.baseCurrency : 'Enter a three-letter currency code, for example USD.';

  async function save() {
    if (!/^[A-Z]{3}$/.test(currency)) return;
    setBusy(true);
    const result = await call('saveSettings', { baseCurrency: currency, readingOn, version: settings.version });
    setBusy(false);
    if (!result.ok) return setFailure(result);
    onData(result.data);
    onDone(true);
  }
  async function reload() {
    const ok = await onReload();
    if (ok) onDone(false);
    return ok;
  }

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <Approvers people={settings.approvers} onData={onData} />
      <form className="form" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {failure && <SaveFailure failure={failure} onReload={reload} />}
        <Field label="Base currency" maxLength={3} value={currency} error={currencyError} hint="Changing it puts every acknowledgement out of date. The rates on contracts and deals are not changed." onChange={(v) => { setCurrency(v.toUpperCase()); setFailure(null); }} />
        <div>
          <Checkbox label="Contract reading is on" checked={readingOn} onChange={setReadingOn} />
          <p className="de-hint">Text is read by an Atlassian-hosted model.</p>
        </div>
        <div className="de-actions">
          <Button type="submit" look="primary" busy={busy}>Save</Button>
          <Button look="subtle" disabled={busy} onClick={() => onDone(false)}>Cancel</Button>
        </div>
      </form>
    </>
  );
}

/** Adding and removing people takes effect at once, apart from the Save button below it. */
function Approvers({ people, onData }: { people: Person[]; onData: (data: RegisterData) => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    const text = query.trim();
    setFound(null);
    if (text.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await call('searchPeople', { query: text });
      if (!current) return;
      if (result.ok) setFound(result.data);
      setFailure(result.ok ? null : result);
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);

  async function change(accountId: string, request: () => Promise<Result<RegisterData>>) {
    setBusyId(accountId);
    const result = await request();
    setBusyId(null);
    setFailure(result.ok ? null : result);
    if (result.ok) onData(result.data);
  }

  const listed = new Set(people.map((p) => p.accountId));
  const candidates = found?.filter((p) => !listed.has(p.accountId));
  return (
    <section className="form" aria-label="Finance approvers">
      <h3>Finance approvers</h3>
      <p className="de-hint">Only these people can acknowledge the cost of a deal. Adding or removing someone takes effect at once.</p>
      {failure && <FailureBanner failure={failure} />}
      {people.length === 0 && <p className="de-subtle">None yet.</p>}
      <ul className="plain people">
        {people.map((person) => (
          <li key={person.accountId}>
            {person.name}
            <Button look="subtle" busy={busyId === person.accountId} disabled={busyId !== null} aria-label={`Remove ${person.name}`}
              onClick={() => void change(person.accountId, () => call('removeApprover', { accountId: person.accountId }))}>Remove</Button>
          </li>
        ))}
      </ul>
      <Field label="Add a person" placeholder="Search by name" type="search" value={query} onChange={setQuery} />
      <div role="status">
        {candidates?.length === 0 && <p className="de-subtle">{found!.length > 0 ? 'Everyone found is already a finance approver.' : 'No one found. Check the spelling.'}</p>}
        {candidates && candidates.length > 0 && (
          <ul className="plain people">
            {candidates.map((person) => (
              <li key={person.accountId}>
                {person.name}
                <Button busy={busyId === person.accountId} disabled={busyId !== null} aria-label={`Add ${person.name}`}
                  onClick={() => void change(person.accountId, () => call('addApprover', { accountId: person.accountId }))}>Add</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
