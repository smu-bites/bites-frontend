// Measures app performance, adds PWA-specific metrics

const reportWebVitals = onPerfEntry => {
  if (onPerfEntry && onPerfEntry instanceof Function) {
    import('web-vitals').then(({ getCLS, getFID, getFCP, getLCP, getTTFB }) => {
      getCLS(onPerfEntry);
      getFID(onPerfEntry);
      getFCP(onPerfEntry);
      getLCP(onPerfEntry);
      getTTFB(onPerfEntry);
    });
  }
};

// PWA-specific performance metrics
export const reportPWAMetrics = () => {
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    const startTime = performance.now();
    
    navigator.serviceWorker.ready.then(() => {
      const readyTime = performance.now();
      console.log('Service Worker ready time:', (readyTime - startTime).toFixed(2), 'ms');
    });
  }
};

export default reportWebVitals;