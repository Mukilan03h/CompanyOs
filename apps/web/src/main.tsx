import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import App from './App';
import './index.css';

if (localStorage.getItem('scos.theme') === 'dark') document.documentElement.classList.add('dark');
const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <App />
      <Toaster position="top-center" theme="system" toastOptions={{ className: '!rounded-lg !border-line !bg-panel !text-fg !text-[13px]' }} />
    </QueryClientProvider>
  </StrictMode>,
);
