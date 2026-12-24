import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/hanken-grotesk/wght.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './style.css';

createRoot(document.getElementById('root')!).render(<App />);
