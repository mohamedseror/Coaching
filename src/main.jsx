import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './providers/AuthProvider.jsx';
import { LanguageProvider } from './providers/LanguageProvider.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import './fonts.css';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
