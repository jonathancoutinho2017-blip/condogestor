import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { NavProvider } from './nav';
import { StoreProvider } from './store';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <StoreProvider>
      <NavProvider>
        <App />
      </NavProvider>
    </StoreProvider>
  </React.StrictMode>,
);
