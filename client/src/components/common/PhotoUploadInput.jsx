/**
 * PhotoUploadInput — Input foto dengan crop & preview terintegrasi
 *
 * Menggantikan <input type="file"> biasa di semua modal pergerakan aset.
 * Fitur:
 *  - Klik → pilih file gambar
 *  - Setelah memilih → ImageCropModal terbuka (crop 4:3 / bebas tergantung prop)
 *  - Setelah crop → tampilkan preview thumbnail + nama file + opsi hapus
 *  - Klik thumbnail → lightbox full-screen
 *
 * Props:
 *   value      {File|null}   — File yang sudah terpilih (dikontrol dari luar)
 *   onChange   {function}    — Dipanggil dengan (file: File|null)
 *   label      {string}      — Label input (default: 'Foto')
 *   required   {bool}        — Tanda * pada label
 *   disabled   {bool}        — Nonaktifkan input
 *   freeAspect {bool}        — true → crop bebas (bukan 4:3)
 */

import { useState, useRef } from 'react';
import { Camera, X, ZoomIn, ImagePlus, Loader } from 'lucide-react';
import ImageCropModal from './ImageCropModal';

export default function PhotoUploadInput({
  value,
  onChange,
  label = 'Foto',
  required = false,
  disabled = false,
}) {
  const [cropSrc, setCropSrc]         = useState(null);
  const [cropFilename, setCropFilename] = useState('foto.jpg');
  const [previewUrl, setPreviewUrl]   = useState(null); // object URL dari File
  const [lightbox, setLightbox]       = useState(false);
  const inputRef = useRef(null);

  // ── 1. User pilih file → buka crop ─────────────────────────────────────────
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    setCropFilename(file.name.replace(/\.[^/.]+$/, '') + '.jpg');
    
    const reader = new FileReader();
    reader.onload = () => setCropSrc(reader.result);
    reader.readAsDataURL(file);
  };

  // ── 2. Crop dikonfirmasi ─────────────────────────────────────────
  const handleCropConfirm = async (croppedFile) => {
    setCropSrc(null);

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(croppedFile);
    setPreviewUrl(url);
    onChange(croppedFile);
  };

  const handleCropCancel = () => setCropSrc(null);

  // ── 3. Hapus foto yang sudah dipilih ───────────────────────────────────────
  const handleRemove = () => {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); }
    onChange(null);
  };

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {/* Label */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label className="form-label" style={{ margin: 0 }}>
            📷 {label}{required && ' *'}
          </label>
        </div>

        {value && previewUrl ? (
          /* ── Preview state ── */
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
            {/* Thumbnail */}
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <img
                src={previewUrl}
                alt="preview"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='3' width='18' height='18' rx='2' ry='2'%3E%3C/rect%3E%3Ccircle cx='8.5' cy='8.5' r='1.5'%3E%3C/circle%3E%3Cpolyline points='21 15 16 10 5 21'%3E%3C/polyline%3E%3C/svg%3E";
                }}
                onClick={() => setLightbox(true)}
                style={{
                  width: '96px', height: '72px',
                  objectFit: 'cover', objectPosition: 'center',
                  borderRadius: '8px',
                  border: '2px solid var(--primary)',
                  cursor: 'zoom-in', display: 'block',
                }}
              />
              {/* Zoom overlay */}
              <div
                onClick={() => setLightbox(true)}
                style={{
                  position: 'absolute', inset: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  opacity: 0, transition: 'opacity .15s',
                  background: 'rgba(0,0,0,.32)', borderRadius: '7px', cursor: 'zoom-in',
                }}
                onMouseEnter={e => e.currentTarget.style.opacity = 1}
                onMouseLeave={e => e.currentTarget.style.opacity = 0}
              >
                <ZoomIn size={18} color="#fff" />
              </div>
            </div>

            {/* Info + actions */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: '13px', fontWeight: '600', color: 'var(--icon-success)', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                ✅ {value.name}
              </p>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '0 0 8px' }}>
                {(value.size / 1024).toFixed(0)} KB · sudah di-crop
              </p>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => inputRef.current?.click()}
                  style={{
                    fontSize: '12px', padding: '4px 10px', borderRadius: '6px',
                    border: '1px solid var(--border-color)', background: 'var(--surface-container-high)',
                    color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px',
                  }}
                >
                  <ImagePlus size={12} /> Ganti
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleRemove}
                  style={{
                    fontSize: '12px', padding: '4px 10px', borderRadius: '6px',
                    border: '1px solid rgba(186,26,26,0.3)', background: 'rgba(186,26,26,0.07)',
                    color: 'var(--icon-error)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px',
                  }}
                >
                  <X size={12} /> Hapus
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ── Empty state — tombol pilih foto ── */
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            style={{
              width: '100%', padding: '20px 16px',
              border: '2px dashed var(--border-color)',
              borderRadius: '10px', background: 'var(--surface-container-highest)',
              cursor: disabled ? 'not-allowed' : 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px',
              color: 'var(--text-secondary)', transition: 'all .15s',
            }}
            onMouseEnter={e => { if (!disabled) { e.currentTarget.style.borderColor = 'var(--primary)'; e.currentTarget.style.background = 'rgba(0,103,99,0.05)'; }}}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-color)'; e.currentTarget.style.background = 'var(--surface-container-highest)'; }}
          >
            <Camera size={28} style={{ opacity: 0.5 }} />
            <span style={{ fontSize: '14px', fontWeight: '500' }}>Klik untuk pilih foto</span>
            <span style={{ fontSize: '12px', opacity: 0.65 }}>Bisa dari Kamera langsung atau pilih dari Galeri</span>
          </button>
        )}

        {/* Hidden file input (tanpa capture="environment" agar bisa dari galeri) */}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
      </div>

      {/* Crop Modal */}
      {cropSrc && (
        <ImageCropModal
          imageSrc={cropSrc}
          filename={cropFilename}
          onConfirm={handleCropConfirm}
          onCancel={handleCropCancel}
        />
      )}

      {/* Lightbox preview */}
      {lightbox && previewUrl && (
        <div
          onClick={() => setLightbox(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 10001,
            background: 'rgba(0,0,0,.88)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'zoom-out', padding: '16px',
          }}
        >
          <img
            src={previewUrl}
            alt="preview full"
            onError={(e) => {
              e.target.onerror = null;
              e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='3' width='18' height='18' rx='2' ry='2'%3E%3C/rect%3E%3Ccircle cx='8.5' cy='8.5' r='1.5'%3E%3C/circle%3E%3Cpolyline points='21 15 16 10 5 21'%3E%3C/polyline%3E%3C/svg%3E";
            }}
            onClick={e => e.stopPropagation()}
            style={{
              maxWidth: '90vw', maxHeight: '88vh',
              objectFit: 'contain', borderRadius: '10px',
              boxShadow: '0 24px 64px rgba(0,0,0,.6)',
              cursor: 'default',
            }}
          />
          <button
            onClick={() => setLightbox(false)}
            style={{
              position: 'fixed', top: '18px', right: '22px',
              background: 'rgba(255,255,255,.15)', backdropFilter: 'blur(8px)',
              border: '1px solid rgba(255,255,255,.2)', color: '#fff',
              borderRadius: '50%', width: '38px', height: '38px',
              cursor: 'pointer', fontSize: '18px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            ✕
          </button>
          <div style={{
            position: 'fixed', bottom: '18px', left: '50%', transform: 'translateX(-50%)',
            color: 'rgba(255,255,255,.65)', fontSize: '13px',
            background: 'rgba(0,0,0,.4)', padding: '4px 14px', borderRadius: '20px',
            pointerEvents: 'none',
          }}>
            {label} · Klik di luar untuk menutup
          </div>
        </div>
      )}
    </>
  );
}
