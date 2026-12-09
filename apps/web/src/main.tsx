import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import App from './App';
import './index.css';

if (localStorage.getItem('scos.theme') === 'light') document.documentElement.classList.remove('dark');
const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <App />
      <Toaster position="top-center" theme="system" toastOptions={{ className: '!rounded-2xl !border-line !bg-panel-2 !backdrop-blur-xl !text-fg' }} />
    </QueryClientProvider>
  </StrictMode>,
);
