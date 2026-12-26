import {createRoot} from 'react-dom/client';
import {installGlobalErrorHandlers} from './lib/errorTracker.ts';
import App from './App.tsx';
import './index.css';

installGlobalErrorHandlers();

createRoot(document.getElementById('root')!).render(<App />);
