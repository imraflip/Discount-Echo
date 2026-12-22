import { useState } from 'react';
import { REGIONS, SEGMENTS, STATUSES, type Customer } from '../../../src/engine';
import { Button, Select, SetUpDemoBook } from '../../shared';
import { CustomerForm } from './CustomerForm';
import { STATUS_LABELS, countPromises } from './format';
import { PageTitle, type PageProps } from './parts';

const ALL = { value: '', label: 'All' };
const NO_FILTERS = { segment: '', region: '', status: '' };

interface Props extends PageProps {
  onOpen: (customerId: string) => void;
  onDemoReady: (issueKey: string) => void;
}

export function CustomersPage({ data, onData, onReload, onOpen, onDemoReady }: Props) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [adding, setAdding] = useState(false);
  const { customers, permissions } = data;

  if (adding) {
    return <CustomerForm customer={null} data={data} onData={onData} onReload={onReload} onCancel={() => setAdding(false)} onSaved={onOpen} />;
  }

  const addButton = permissions.canAdminister && <Button onClick={() => setAdding(true)}>Add customer</Button>;
  if (customers.length === 0) {
    return (
      <section className="empty">
        <PageTitle>No customers yet</PageTitle>
        {permissions.canAdminister ? (
          <>
            <p>Add a customer, or start with twelve made-up customers and a demo deal ticket.</p>
            {permissions.canSetUpDemo && <SetUpDemoBook primary onDone={onDemoReady} />}
            {addButton}
          </>
        ) : (
          <p>To add customers, you need permission to administer this project. Ask a project admin.</p>
        )}
      </section>
    );
  }

  const shown = customers
    .filter((c) => (!filters.segment || c.segment === filters.segment) && (!filters.region || c.region === filters.region) && (!filters.status || c.status === filters.status))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const set = (key: keyof typeof NO_FILTERS) => (value: string) => setFilters((now) => ({ ...now, [key]: value }));

  return (
    <>
      <PageTitle actions={addButton}>Customers</PageTitle>
      {!permissions.canAdminister && <p>You can view the register. To change it, you need permission to administer this project.</p>}
      <div className="filters">
        <Select label="Segment" value={filters.segment} options={[ALL, ...SEGMENTS]} onChange={set('segment')} />
        <Select label="Region" value={filters.region} options={[ALL, ...REGIONS]} onChange={set('region')} />
        <Select label="Status" value={filters.status} options={[ALL, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))]} onChange={set('status')} />
        <span className="de-subtle" role="status">{shown.length} of {customers.length} customers</span>
      </div>
      {customers.some((c) => c.isDemo) && <p className="de-subtle">Companies marked Demo are made-up demo data.</p>}
      {shown.length === 0 ? (
        <div className="empty">
          <p>No customers match these filters.</p>
          <Button onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>
        </div>
      ) : (
        <CustomerTable customers={shown} onOpen={onOpen} />
      )}
    </>
  );
}

function CustomerTable({ customers, onOpen }: { customers: Customer[]; onOpen: (id: string) => void }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Segment</th>
            <th scope="col">Region</th>
            <th scope="col">Status</th>
            <th scope="col">Account owner</th>
            <th scope="col">Currency</th>
            <th scope="col" className="number">Promises</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id}>
              <th scope="row">
                <button type="button" className="link" onClick={() => onOpen(customer.id)}>{customer.name}</button>
                {customer.isDemo && <span className="de-badge de-tone-neutral">Demo</span>}
              </th>
              <td>{customer.segment}</td>
              <td>{customer.region}</td>
              <td>{STATUS_LABELS[customer.status]}</td>
              <td>{customer.ownerName || 'None'}</td>
              <td>{customer.currency}</td>
              <td className="number">{countPromises(customer)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
