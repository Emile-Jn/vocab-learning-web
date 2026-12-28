import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { updateThemeColor } from './theme';
import './themes.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

updateThemeColor();
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
