import { router } from '@forge/bridge';
import { useCallback, useEffect, useState } from 'react';
import type { RegisterData } from '../../../src/shared/api';
import { Banner, Button, FailureBanner, call, type Failure } from '../../shared';
import { AppliedDeals } from './AppliedDeals';
import { CustomerPage } from './CustomerPage';
import { CustomersPage } from './CustomersPage';
import { ReadingPage } from './ReadingPage';
import { SettingsPage } from './SettingsPage';

type Place =
  | { page: 'customers' }
  | { page: 'settings' }
  | { page: 'customer'; customerId: string }
  | { page: 'reading'; customerId: string; contractId: string };

export function App() {
  const [data, setData] = useState<RegisterData | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [place, setPlace] = useState<Place>({ page: 'customers' });
  const [demoIssue, setDemoIssue] = useState<string | null>(null);
  // Remembers the reading of each contract, so leaving the screen does not lose it.
  const [readings, setReadings] = useState<Record<string, string>>({});

  const reload = useCallback(async (): Promise<boolean> => {
    const result = await call('getRegister', {});
    if (result.ok) setData(result.data);
    setFailure(result.ok ? null : result);
    return result.ok;
  }, []);

  useEffect(() => void reload(), [reload]);

  if (!data) {
    return (
      <main className="page">
        <h1>Discount Echo</h1>
        {failure ? (
          <FailureBanner failure={failure} action={<Button onClick={() => { setFailure(null); void reload(); }}>Try again</Button>} />
        ) : (
          <p className="de-subtle" role="status">Loading the register...</p>
        )}
      </main>
    );
  }

  const canAdminister = data.permissions.canAdminister;
  const shared = { data, onData: setData, onReload: reload };
  const toCustomers = () => setPlace({ page: 'customers' });
  const customer = 'customerId' in place ? data.customers.find((c) => c.id === place.customerId) : undefined;
  const contract = place.page === 'reading' ? customer?.contracts.find((c) => c.id === place.contractId) : undefined;

  return (
    <main className="page">
      <header className="top">
        <h1>Discount Echo</h1>
        <nav aria-label="Discount Echo">
          <button type="button" className="tab" aria-current={place.page !== 'settings' ? 'page' : undefined} onClick={toCustomers}>Customers</button>
          {canAdminister && (
            <button type="button" className="tab" aria-current={place.page === 'settings' ? 'page' : undefined} onClick={() => setPlace({ page: 'settings' })}>Settings</button>
          )}
        </nav>
      </header>

      {failure && <FailureBanner failure={failure} action={<Button onClick={() => void reload()}>Try again</Button>} />}
      {demoIssue && (
        <Banner tone="success" title="The demo book is ready" action={<Button onClick={() => void router.open(`/browse/${demoIssue}`)}>Open {demoIssue}</Button>}>
          {demoIssue} is the demo deal ticket, Renewal: Halden Freight.
        </Banner>
      )}

      {place.page === 'settings' && <SettingsPage {...shared} />}
      {place.page === 'customers' && <AppliedDeals {...shared} />}
      {place.page === 'customers' && (
        <CustomersPage
          {...shared}
          onOpen={(customerId) => setPlace({ page: 'customer', customerId })}
          onDemoReady={(issueKey) => { setDemoIssue(issueKey); void reload(); }}
        />
      )}
      {place.page === 'customer' && customer && (
        <CustomerPage
          key={customer.id}
          {...shared}
          customer={customer}
          onBack={toCustomers}
          onRead={(contractId) => setPlace({ page: 'reading', customerId: customer.id, contractId })}
        />
      )}
      {place.page === 'reading' && customer && contract && (
        <ReadingPage
          key={contract.id}
          {...shared}
          customer={customer}
          contract={contract}
          jobId={readings[contract.id] ?? null}
          onJob={(jobId) => setReadings(({ [contract.id]: _old, ...rest }) => (jobId ? { ...rest, [contract.id]: jobId } : rest))}
          onBack={() => setPlace({ page: 'customer', customerId: customer.id })}
        />
      )}
      {(place.page === 'customer' || place.page === 'reading') && (!customer || (place.page === 'reading' && !contract)) && (
        <Banner tone="information" title="This is no longer in the register" action={<Button onClick={toCustomers}>Back to customers</Button>}>
          Someone removed it since you opened it.
        </Banner>
      )}
    </main>
  );
}
