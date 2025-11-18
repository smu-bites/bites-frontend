import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import reportWebVitals, { reportPWAMetrics } from './reportWebVitals';
import * as serviceWorkerRegistration from './service-worker-registration';
// Entry point; renders the app and registers the service worker

class ErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return <h1>Something went wrong. Please refresh the page.</h1>;
    }
    return this.props.children;
  }
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Register service worker with offline capabilities
serviceWorkerRegistration.register({
  onSuccess: () => reportPWAMetrics(),
  onUpdate: registration => {
    if (window.confirm('New version available! Refresh to update?')) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }
  }
});

reportWebVitals();