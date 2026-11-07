import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppTheme } from '@9julio/ui';
import App from './App';
import './style.css';
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppTheme>
      <App />
    </AppTheme>
  </React.StrictMode>,
);
