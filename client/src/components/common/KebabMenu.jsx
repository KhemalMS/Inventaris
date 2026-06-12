import { useState, useRef, useEffect } from 'react';
import { MoreHorizontal } from 'lucide-react';

/**
 * KebabMenu — Tombol tiga titik untuk menggantikan deretan tombol aksi pada card mobile.
 * Dilengkapi dengan interaksi swipe/drag (bottom sheet) pada mode mobile.
 */
export default function KebabMenu({ actions = [] }) {
  const [open, setOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [dragDelta, setDragDelta] = useState(0);
  const [startY, setStartY] = useState(null);
  const [naturalHeight, setNaturalHeight] = useState(0);
  const closeTimeout = useRef(null);

  const ref = useRef(null);

  const closeMenu = () => {
    if (!open || isClosing) return;
    setIsClosing(true);
    setDragDelta(window.innerHeight); // Animasikan turun ke bawah layar
    closeTimeout.current = setTimeout(() => {
      setOpen(false);
      setIsClosing(false);
      setDragDelta(0);
      setExpanded(false);
    }, 300);
  };

  const closeMenuRef = useRef(closeMenu);
  // Selalu update ref dengan fungsi terbaru agar closure state-nya fresh
  useEffect(() => {
    closeMenuRef.current = closeMenu;
  });

  // Tutup saat klik di luar
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        closeMenuRef.current();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Ukur tinggi natural saat pertama kali dibuka
  useEffect(() => {
    if (open && ref.current && !expanded) {
      const dropdown = ref.current.querySelector('.kebab-dropdown');
      if (dropdown && !naturalHeight) {
        setNaturalHeight(dropdown.offsetHeight);
      }
    }
  }, [open, expanded, naturalHeight]);

  // Reset state saat menu ditutup & bersihkan timeout
  useEffect(() => {
    if (!open) {
      setExpanded(false);
      setDragDelta(0);
      setStartY(null);
      setIsClosing(false);
      setNaturalHeight(0);
      clearTimeout(closeTimeout.current);
    }
  }, [open]);

  // Pointer Handlers untuk Bottom Sheet (Mendukung Mouse & Touch)
  const handlePointerDown = (e) => {
    if (!e.isPrimary) return;
    
    // Set pointer capture agar tetap tracking meski kursor/jari keluar dari elemen
    e.target.setPointerCapture(e.pointerId);

    // Toleransi scrollTop
    const scrollTop = e.currentTarget.scrollTop;
    if (scrollTop <= 10) {
      setStartY(e.clientY);
    }
  };

  const handlePointerMove = (e) => {
    if (startY === null || !e.isPrimary) return;
    const y = e.clientY;
    let deltaY = y - startY;

    // Jika menu sudah full screen (expanded), jangan izinkan drag ke atas lebih jauh
    if (expanded && deltaY < 0) {
      deltaY = 0;
    }

    setDragDelta(deltaY);
  };

  const handlePointerUp = (e) => {
    if (startY === null || !e.isPrimary) return;
    e.target.releasePointerCapture(e.pointerId);
    setStartY(null);

    // Threshold drag untuk mengubah state
    if (dragDelta > 60) {
      if (expanded) {
        setExpanded(false); // Kembali ke ukuran normal dari full screen
      } else {
        closeMenu(); // Tutup dengan animasi
        return; // Jangan reset dragDelta dulu, biarkan closeMenu yang handle
      }
    } else if (dragDelta < -60 && !expanded) {
      setExpanded(true); // Membesar jadi full screen jika ditarik ke atas
    }

    setDragDelta(0); // Reset posisi agar animasi transition bekerja
  };

  const visible = actions.filter(a => a.show !== false);
  if (visible.length === 0) return null;

  // Hitung height dan translation secara dinamis
  let displayHeight = expanded ? '90vh' : (naturalHeight ? `${naturalHeight}px` : 'auto');
  let displayTranslateY = 0;

  if (dragDelta < 0 && !expanded) {
    // Sedang ditarik ke ATAS: Jangan translate, melainkan tambah height-nya agar nempel di dasar layar!
    if (naturalHeight) {
      displayHeight = `${naturalHeight + Math.abs(dragDelta)}px`;
    }
  } else if (dragDelta > 0) {
    // Sedang ditarik ke BAWAH: Gunakan translateY agar tergeser turun
    displayTranslateY = dragDelta;
  }

  return (
    <div ref={ref} className="kebab-menu-wrapper">
      <button
        className="kebab-btn"
        onClick={(e) => { e.stopPropagation(); setOpen(o => !o); }}
        aria-label="Aksi lainnya"
        title="Aksi lainnya"
      >
        <MoreHorizontal size={18} />
      </button>

      {(open || isClosing) && (
        <>
          <div
            className="kebab-overlay"
            onClick={(e) => { e.stopPropagation(); closeMenu(); }}
            style={{ 
              opacity: isClosing ? 0 : (dragDelta > 0 && !expanded ? Math.max(0, 1 - (dragDelta / 200)) : 1),
              transition: 'opacity 0.3s ease'
            }}
          />
          <div 
            className="kebab-dropdown"
            style={{
              transform: displayTranslateY !== 0 ? `translateY(${displayTranslateY}px)` : '',
              transition: startY === null ? 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), height 0.3s cubic-bezier(0.16, 1, 0.3, 1), padding 0.3s ease' : 'none',
              height: displayHeight,
              maxHeight: expanded ? '90vh' : '90vh',
              overflowY: 'auto',
              paddingTop: expanded ? '32px' : '',
              touchAction: startY !== null ? 'none' : 'pan-y' // Mencegah background page ter-scroll saat di-drag
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {/* Drag Handle - Garis horizontal kecil di atas, diperbesar area sentuhnya */}
            <div 
              style={{ width: '100%', height: '30px', position: 'absolute', top: 0, left: 0, display: 'flex', justifyContent: 'center', paddingTop: '10px', cursor: 'grab' }}
              onPointerDown={(e) => { 
                e.stopPropagation(); 
                if (e.isPrimary) {
                  e.target.setPointerCapture(e.pointerId);
                  setStartY(e.clientY); 
                }
              }}
            >
              {/* Garis abu-abu tebal & lebar agar terlihat jelas */}
              <div style={{ width: '80px', height: '6px', background: '#9ca3af', borderRadius: '6px' }}></div>
            </div>

            <div style={{ marginTop: '16px' }}>
              {visible.map((action, i) => (
                <button
                  key={i}
                  className={`kebab-item${action.variant ? ` kebab-item-${action.variant}` : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    action.onClick();
                    closeMenu();
                  }}
                >
                  {action.icon && <span className="kebab-item-icon">{action.icon}</span>}
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
