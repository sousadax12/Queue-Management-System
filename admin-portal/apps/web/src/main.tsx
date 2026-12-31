import '@mantine/core/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App, Shell } from './App';
import { AuthProvider } from './auth/AuthProvider';
import { readBrowserConfig } from './config';
import { DbContext } from './data/context';
import { initFirebase } from './firebase';
import { ConfigErrorPage } from './pages/ConfigErrorPage';

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing from index.html');

// The worker caches the app shell only (see vite.config.ts) and updates itself in the background.
registerSW({ immediate: true });

const result = readBrowserConfig();
let content: React.ReactNode;
if (result.ok) {
  const { auth, db } = initFirebase(result.config);
  content = (
    <DbContext.Provider value={db}>
      <AuthProvider
        auth={auth}
        baseUrl={result.config.baseUrl}
        apiBaseUrl={result.config.apiBaseUrl}
      >
        <App />
      </AuthProvider>
    </DbContext.Provider>
  );
} else {
  content = <ConfigErrorPage missing={result.missing} />;
}

createRoot(root).render(
  <StrictMode>
    <Shell>{content}</Shell>
  </StrictMode>,
);
