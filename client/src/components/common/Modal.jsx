import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertCircle } from 'lucide-react';

export default function Modal({ isOpen, onClose, title, children, footer, size, errorMsg }) {
  const [render, setRender] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);
  const [translateY, setTranslateY] = useState(0);
  const [startY, setStartY] = useState(null);
  const closeTimeout = useRef(null);

  // Sync prop 'isOpen' with internal 'render' state for transitions
  useEffect(() => {
    if (isOpen) {
      setRender(true);
      setIsClosing(false);
      setTranslateY(0);
      setStartY(null);
      clearTimeout(closeTimeout.current);
    } else if (render && !isClosing) {
      // Trigger close animation when parent sets isOpen = false
      handleCloseAnim();
    }
  }, [isOpen]);

  const handleCloseAnim = () => {
    setIsClosing(true);
    // Jika di mobile, lakukan slide down (Modal jadi bottom sheet)
    if (window.innerWidth <= 768) {
      setTranslateY(window.innerHeight);
    }
    closeTimeout.current = setTimeout(() => {
      setRender(false);
      setIsClosing(false);
      setTranslateY(0);
    }, 250); // Sesuaikan dengan durasi CSS transition
  };

  const requestClose = () => {
    // Notify parent to close, which will set isOpen=false and trigger handleCloseAnim
    if (onClose) {
      onClose();
    } else {
      handleCloseAnim(); // Fallback if no onClose provided
    }
  };

  // Block body scroll & handle Escape key when open
  useEffect(() => {
    if (!render) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => { if (e.key === 'Escape') requestClose(); };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', handleKey);
    };
  }, [render]);

  // Pointer Drag Handlers (Hanya aktif di mobile)
  const handlePointerDown = (e) => {
    if (!e.isPrimary || window.innerWidth > 768) return;
    
    // Jangan izinkan drag jika targetnya adalah elemen yang scrollable ke bawah (misal text area atau list)
    // Kecuali scrollnya ada di paling atas
    const scrollEl = e.target.closest('.modal-body');
    if (scrollEl && scrollEl.scrollTop > 5) return;

    e.target.setPointerCapture(e.pointerId);
    setStartY(e.clientY);
  };

  const handlePointerMove = (e) => {
    if (startY === null || !e.isPrimary || window.innerWidth > 768) return;
    let deltaY = e.clientY - startY;
    if (deltaY < 0) deltaY = 0; // Modal tidak bisa di-drag ke atas melebihi layar
    setTranslateY(deltaY);
  };

  const handlePointerUp = (e) => {
    if (startY === null || !e.isPrimary || window.innerWidth > 768) return;
    e.target.releasePointerCapture(e.pointerId);
    setStartY(null);

    // Jika di-drag lebih dari 100px ke bawah, tutup modal
    if (translateY > 100) {
      requestClose();
    } else {
      // Kembalikan ke posisi semula
      setTranslateY(0);
    }
  };

  if (!render) return null;

  const portalTarget = document.getElementById('modal-root') || document.body;

  const content = (
    <div 
      className={`modal-overlay`} 
      onClick={requestClose}
      style={{ 
        opacity: isClosing ? 0 : 1, 
        transition: 'opacity 0.25s ease' 
      }}
    >
      <div
        className={`modal ${size === 'lg' ? 'modal-lg' : size === 'xl' ? 'modal-xl' : ''}`}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        style={{
          transform: translateY !== 0 ? `translateY(${translateY}px)` : (isClosing ? `translateY(${window.innerWidth <= 768 ? '100%' : '0'})` : ''),
          transition: startY === null ? 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease' : 'none',
          opacity: (isClosing && window.innerWidth > 768) ? 0 : 1, // Di desktop pakai fade out
          touchAction: startY !== null ? 'none' : 'auto'
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Drag Handle untuk Mobile */}
        <div 
          className="modal-drag-handle-area" 
          style={{ 
            display: window.innerWidth <= 768 ? 'flex' : 'none', 
            justifyContent: 'center', 
            paddingTop: '12px', 
            paddingBottom: '4px',
            cursor: 'grab' 
          }}
        >
          <div style={{ width: '60px', height: '5px', background: '#9ca3af', borderRadius: '5px' }}></div>
        </div>

        <div className="modal-header" style={{ paddingTop: window.innerWidth <= 768 ? '4px' : '20px' }}>
          <h3 id="modal-title">{title}</h3>
          <button className="modal-close" onClick={requestClose} aria-label="Tutup modal"><X size={18} /></button>
        </div>
        <div className="modal-body">
          {errorMsg && (
            <div style={{
              background: '#fef2f2', color: '#b91c1c',
              padding: '10px 14px', borderRadius: '6px', marginBottom: '16px',
              display: 'flex', gap: '8px', alignItems: 'flex-start',
              fontSize: '13px', border: '1px solid #fecaca'
            }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{errorMsg}</span>
            </div>
          )}
          {children}
        </div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );

  return createPortal(content, portalTarget);
}
