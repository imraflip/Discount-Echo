import { view } from '@forge/bridge';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '../../shared/base.css';
import './panel.css';

async function start(): Promise<void> {
  // The panel still works if Jira cannot supply its theme, so a failure here is not fatal.
  await view.theme.enable().catch(() => undefined);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
