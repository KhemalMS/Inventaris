import { useEffect, useState } from 'react';

const ICONS = {
  success: '✅',
  error:   '❌',
  warning: '⚠️',
  info:    'ℹ️',
};

const STYLES = {
  success: { bg: '#ecfdf5', border: '#6ee7b7', color: '#065f46' },
  error:   { bg: '#fef2f2', border: '#fca5a5', color: '#991b1b' },
  warning: { bg: '#fffbeb', border: '#fcd34d', color: '#78350f' },
  info:    { bg: '#eff6ff', border: '#93c5fd', color: '#1e3a8a' },
};

function ToastItem({ toast, onDismiss }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Sedikit delay agar animasi slide-up berjalan
    const t = setTimeout(() => setVisible(true), 10);
    return () => clearTimeout(t);
  }, []);

  const style = STYLES[toast.type] || STYLES.info;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '13px 16px',
        borderRadius: '12px',
        boxShadow: '0 8px 30px rgba(0,0,0,0.15)',
        border: `1px solid ${style.border}`,
        background: style.bg,
        color: style.color,
        fontSize: '14px',
        fontWeight: '500',
        minWidth: '280px',
        maxWidth: '480px',
        pointerEvents: 'all',
        transition: 'opacity 0.25s ease, transform 0.25s ease',
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(14px)',
        fontFamily: 'var(--font-sans, sans-serif)',
      }}
    >
      {/* Ikon */}
      <span style={{ fontSize: '16px', flexShrink: 0 }}>{ICONS[toast.type] || 'ℹ️'}</span>

      {/* Teks */}
      <span style={{ flex: 1, lineHeight: '1.4' }}>{toast.text}</span>

      {/* Tombol Aksi (opsional) */}
      {toast.action && (
        <button
          onClick={() => { toast.action.onClick?.(); onDismiss(toast.id); }}
          style={{
            flexShrink: 0,
            padding: '4px 10px',
            borderRadius: '6px',
            border: `1px solid ${style.border}`,
            background: 'transparent',
            color: style.color,
            fontSize: '12px',
            fontWeight: '700',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {toast.action.label}
        </button>
      )}

      {/* Tombol Tutup */}
      <button
        onClick={() => onDismiss(toast.id)}
        aria-label="Tutup notifikasi"
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '22px',
          height: '22px',
          borderRadius: '50%',
          border: 'none',
          background: 'rgba(0,0,0,0.08)',
          color: style.color,
          fontSize: '12px',
          cursor: 'pointer',
          fontWeight: '700',
          lineHeight: 1,
          padding: 0,
        }}
      >
        ✕
      </button>
    </div>
  );
}

export default function ToastRenderer({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '28px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        alignItems: 'center',
        pointerEvents: 'none',
      }}
    >
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
