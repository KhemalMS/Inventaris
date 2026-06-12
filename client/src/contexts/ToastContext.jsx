import { createContext, useContext, useState, useCallback } from 'react';
import ToastRenderer from '../components/common/Toast';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((type, text, actionOrDuration) => {
    const id = Date.now() + Math.random();
    const action   = (actionOrDuration && typeof actionOrDuration === 'object') ? actionOrDuration : null;
    const duration = (typeof actionOrDuration === 'number') ? actionOrDuration : 6000;

    setToasts(prev => [...prev, { id, type, text, action }]);

    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, duration);

    return id;
  }, []);

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismiss }}>
      {children}
      <ToastRenderer toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus digunakan di dalam ToastProvider');
  return ctx;
}
