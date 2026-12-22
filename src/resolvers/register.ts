import { Queue } from '@forge/events';
import type { Reading } from '../shared/api';
import { requireAdminister } from '../services/access';
import { setUpDemoBook } from '../services/panel';
import { confirmDraft, discardDraft, getReading, READ_QUEUE, startReading, type ReadContractBody } from '../services/reading';
import {
  addApprover, getRegister, removeApprover, removeRow, saveContract, saveCustomer, savePromise, saveSettings, searchPeople,
} from '../services/register';
import { buildResolver, services } from './handler';

const { store } = services;
const queue = new Queue<ReadContractBody>({ key: READ_QUEUE });

export const registerHandler = buildResolver({
  getRegister: (caller) => getRegister(services, caller),
  setUpDemoBook: (caller, input) => setUpDemoBook(services, caller, input),
  saveCustomer: (caller, input) => saveCustomer(services, caller, input),
  removeCustomer: (caller, input) => removeRow(services, caller, 'customer', input),
  saveContract: (caller, input) => saveContract(services, caller, input),
  removeContract: (caller, input) => removeRow(services, caller, 'contract', input),
  savePromise: (caller, input) => savePromise(services, caller, input),
  removePromise: (caller, input) => removeRow(services, caller, 'promise', input),
  searchPeople: (caller, input) => searchPeople(services, caller, input),
  addApprover: (caller, input) => addApprover(services, caller, input),
  removeApprover: (caller, input) => removeApprover(services, caller, input),
  saveSettings: (caller, input) => saveSettings(services, caller, input),

  startReading: async (caller, input: { contractId: string; text: string }) => {
    await requireAdminister(services, caller);
    return startReading({ store, queue, projectId: caller.projectId, accountId: caller.accountId, contractId: input.contractId, text: input.text });
  },
  getReading: async (caller, input: { jobId: string }): Promise<Reading> => {
    await requireAdminister(services, caller);
    return getReading({ store, projectId: caller.projectId, jobId: input.jobId });
  },
  discardDraft: async (caller, input: { draftId: string }): Promise<Reading> => {
    await requireAdminister(services, caller);
    return discardDraft({ store, projectId: caller.projectId, draftId: input.draftId });
  },
  confirmDraft: async (caller, input: { draftId: string; promise: never }) => {
    await requireAdminister(services, caller);
    await confirmDraft({ store, projectId: caller.projectId, accountId: caller.accountId, draftId: input.draftId, promise: input.promise });
    return getRegister(services, caller);
  },
});
