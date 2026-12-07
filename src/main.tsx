import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import * as Tooltip from '@radix-ui/react-tooltip';
import { Toaster } from 'sonner';
import './styles/blender-theme.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Tooltip.Provider delayDuration={300}>
      <App />
      <Toaster
        theme="dark"
        position="bottom-left"
        toastOptions={{
          style: {
            background: '#2b2b2b',
            border: '1px solid #444444',
            color: '#e5e5e5',
            fontSize: '12px',
          },
        }}
      />
    </Tooltip.Provider>
  </StrictMode>,
);
