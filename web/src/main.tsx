import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/hanken-grotesk/wght.css';
import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './style.css';

// Players never download these two.
const Admin = lazy(() => import('./admin/Admin.tsx'));
const BigScreen = lazy(() => import('./screens/BigScreen.tsx'));

const [, page, detail = ''] = location.pathname.split('/');
createRoot(document.getElementById('root')!).render(
  <Suspense>{page === 'admin' ? <Admin /> : page === 'tv' ? <BigScreen code={detail} /> : <App />}</Suspense>,
);
