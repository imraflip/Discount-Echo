import { applyDeal, undoApply } from '../services/applyDeal';
import { acknowledge, getPanel, saveDeal, setUpDemoBook } from '../services/panel';
import { buildResolver, services } from './handler';

export const panelHandler = buildResolver({
  getPanel: (caller) => getPanel(services, caller),
  saveDeal: (caller, input) => saveDeal(services, caller, input),
  acknowledge: (caller, input) => acknowledge(services, caller, input),
  applyDeal: async (caller, input) => {
    await applyDeal(services, caller, input);
    return getPanel(services, caller);
  },
  undoApply: async (caller) => {
    await undoApply(services, caller);
    return getPanel(services, caller);
  },
  setUpDemoBook: (caller, input) => setUpDemoBook(services, caller, input),
});
