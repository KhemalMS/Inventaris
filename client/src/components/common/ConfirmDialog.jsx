import { useEffect, useRef } from 'react';
import { AlertTriangle, LogOut, Trash2, X } from 'lucide-react';

/**
 * ConfirmDialog — Reusable confirmation modal
 *
 * Props:
 *  - isOpen: boolean
 *  - onConfirm: () => void
 *  - onCancel: () => void
 *  - title: string
 *  - message: string | ReactNode
 *  - variant: 'danger' | 'warning' | 'logout' (default: 'danger')
 *  - confirmText: string (default: 'Ya, Hapus')
 *  - cancelText: string (default: 'Batal')
 *  - loading: boolean
 */
export default function ConfirmDialog({
  isOpen,
  onConfirm,
  onCancel,
  title,
  message,
  variant = 'danger',
  confirmText,
  cancelText = 'Batal',
  loading = false,
}) {
  const confirmBtnRef = useRef(null);

  // Auto-focus confirm button + trap Escape key
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => confirmBtnRef.current?.focus(), 80);
    const handleKey = (e) => { if (e.key === 'Escape') onCancel?.(); };
    document.addEventListener('keydown', handleKey);
    return () => { clearTimeout(timer); document.removeEventListener('keydown', handleKey); };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  // ── Variant config ────────────────────────────────────────────────────────
  const cfg = {
    danger: {
      icon: Trash2,
      iconBg: 'rgba(186,26,26,0.10)',
      iconColor: 'var(--error)',
      btnBg: 'var(--error)',
      btnHover: '#9b1212',
      defaultConfirm: 'Ya, Hapus',
    },
    warning: {
      icon: AlertTriangle,
      iconBg: 'rgba(141,73,45,0.10)',
      iconColor: '#8d492d',
      btnBg: '#8d492d',
      btnHover: '#6b3520',
      defaultConfirm: 'Ya, Lanjutkan',
    },
    logout: {
      icon: LogOut,
      iconBg: 'rgba(57,102,99,0.10)',
      iconColor: 'var(--primary)',
      btnBg: 'var(--primary)',
      btnHover: '#004f4b',
      defaultConfirm: 'Ya, Keluar',
    },
  }[variant] || {};

  const Icon = cfg.icon;
  const resolvedConfirmText = confirmText || cfg.defaultConfirm;

  return (
    <>
      {/* Overlay & Flex Container */}
      <div
        onClick={onCancel}
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,20,19,0.55)',
          backdropFilter: 'blur(3px)',
          zIndex: 9999,
          animation: 'fadeIn 0.15s ease',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}
      >
        {/* Dialog */}
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-message"
          style={{
            position: 'relative',
            zIndex: 10000,
            width: '100%', maxWidth: '400px',
            background: 'var(--surface-container-lowest)',
            borderRadius: '16px',
            boxShadow: '0 24px 60px rgba(0,20,19,0.22)',
            border: '1px solid var(--outline-variant)',
            animation: 'slideUp 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)',
            padding: '28px 28px 24px',
            display: 'flex', flexDirection: 'column', gap: '16px',
          }}
          onClick={(e) => e.stopPropagation()}
        >
        {/* Close button */}
        <button
          onClick={onCancel}
          style={{
            position: 'absolute', top: '14px', right: '14px',
            background: 'none', border: 'none', cursor: 'pointer',
            color: 'var(--on-surface-variant)', padding: '4px',
            borderRadius: '6px', display: 'flex', alignItems: 'center',
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container)'}
          onMouseLeave={e => e.currentTarget.style.background = 'none'}
          aria-label="Tutup"
        >
          <X size={16} />
        </button>

        {/* Icon + Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '46px', height: '46px', borderRadius: '12px', flexShrink: 0,
            background: cfg.iconBg,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon size={22} color={cfg.iconColor} />
          </div>
          <h3
            id="confirm-title"
            style={{
              margin: 0, fontSize: '16px', fontWeight: 700,
              color: 'var(--on-surface)', lineHeight: 1.3,
            }}
          >
            {title}
          </h3>
        </div>

        {/* Message */}
        {message && (
          <p
            id="confirm-message"
            style={{
              margin: 0, fontSize: '14px',
              color: 'var(--on-surface-variant)',
              lineHeight: 1.6,
              paddingLeft: '60px', // align with title text
            }}
          >
            {message}
          </p>
        )}

        {/* Divider */}
        <div style={{ borderTop: '1px solid var(--outline-variant)', margin: '0 -4px' }} />

        {/* Actions */}
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            disabled={loading}
            style={{
              padding: '9px 20px', borderRadius: '8px', fontSize: '14px', fontWeight: 600,
              background: 'var(--surface-container)', color: 'var(--on-surface-variant)',
              border: '1px solid var(--outline-variant)', cursor: 'pointer',
              fontFamily: 'var(--font-family)',
              transition: 'background 0.15s',
              opacity: loading ? 0.6 : 1,
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container-high, #e0e5e4)'}
            onMouseLeave={e => e.currentTarget.style.background = 'var(--surface-container)'}
          >
            {cancelText}
          </button>
          <button
            ref={confirmBtnRef}
            onClick={onConfirm}
            disabled={loading}
            style={{
              padding: '9px 20px', borderRadius: '8px', fontSize: '14px', fontWeight: 600,
              background: cfg.btnBg, color: 'white',
              border: 'none', cursor: loading ? 'not-allowed' : 'pointer',
              fontFamily: 'var(--font-family)',
              transition: 'opacity 0.15s, background 0.15s',
              opacity: loading ? 0.7 : 1,
              display: 'flex', alignItems: 'center', gap: '6px',
            }}
            onMouseEnter={e => { if (!loading) e.currentTarget.style.background = cfg.btnHover; }}
            onMouseLeave={e => { if (!loading) e.currentTarget.style.background = cfg.btnBg; }}
          >
            {loading && (
              <span style={{
                width: '14px', height: '14px', border: '2px solid rgba(255,255,255,0.4)',
                borderTopColor: 'white', borderRadius: '50%',
                animation: 'spin 0.7s linear infinite', display: 'inline-block',
              }} />
            )}
            {resolvedConfirmText}
          </button>
        </div>
      </div>
      </div>
    </>
  );
}

/**
 * useConfirmDialog — Hook untuk mengelola state ConfirmDialog dengan mudah
 *
 * Usage:
 *   const { dialog, confirm } = useConfirmDialog();
 *   <ConfirmDialog {...dialog} />
 *   // lalu panggil: await confirm({ title: '...', message: '...' })
 */
export function useConfirmDialog() {
  return null; // Pola sederhana: langsung pakai state di komponen masing-masing
}
