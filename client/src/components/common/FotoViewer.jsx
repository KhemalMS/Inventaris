/**
 * FotoViewer — Komponen reusable untuk menampilkan foto aset/perbaikan/booking
 *
 * Fitur:
 *  - Thumbnail dengan rasio 4:3 yang seragam (object-fit: cover)
 *  - Klik foto → lightbox full-screen
 *  - Admin: klik "Ganti Foto" → ImageCropModal untuk potong dulu sebelum upload
 *  - State upload langsung di-update secara lokal (tanpa reload)
 *
 * Props:
 *   src       {string|null} — URL relatif foto dari server (/uploads/…)
 *   label     {string}      — Judul / keterangan foto
 *   onEdit    {function}    — Callback saat admin mengganti foto: (file: File) => Promise<void>
 *                             Jika undefined → tombol edit tidak muncul
 *   editLabel {string}      — Label tombol edit (default: "Ganti Foto")
 *   compact   {bool}        — Tampilan thumbnail kecil 64px (untuk dalam tabel)
 */

import { useState, useRef, useEffect } from 'react';
import { Camera, ZoomIn, RefreshCw } from 'lucide-react';
import ImageCropModal from './ImageCropModal';
import { getFileUrl } from '../../utils/imageUtils';

export default function FotoViewer({ src, label = 'Foto', onEdit, editLabel = 'Ganti Foto', compact = false }) {
  const [lightbox, setLightbox]       = useState(false);
  const [uploading, setUploading]     = useState(false);
  const [cropSrc, setCropSrc]         = useState(null);   // data-URL gambar yang akan di-crop
  const [cropFilename, setCropFilename] = useState('foto.jpg');
  const [hasError, setHasError]         = useState(false);
  const inputRef = useRef(null);

  // ── Reset error & lightbox setiap kali src berubah (misal: buka detail aset berbeda) ──
  useEffect(() => {
    setHasError(false);
    setLightbox(false);
  }, [src]);

  const fullSrc = getFileUrl(src);

  // ── 1. User pilih file → buka crop modal ──────────────────────────────────
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';  // reset agar bisa pilih file yang sama lagi
    setCropFilename(file.name.replace(/\.[^/.]+$/, '') + '.jpg');

    // Baca sebagai data-URL untuk ditampilkan ke Cropper
    const reader = new FileReader();
    reader.onload = () => setCropSrc(reader.result);
    reader.readAsDataURL(file);
  };

  // ── 2. User konfirmasi crop → upload ke server ────────────────────────────
  const handleCropConfirm = async (croppedFile) => {
    setCropSrc(null);  // tutup crop modal
    if (!onEdit) return;
    setUploading(true);
    try {
      await onEdit(croppedFile);
    } finally {
      setUploading(false);
    }
  };

  const handleCropCancel = () => setCropSrc(null);

  // ── Dimensi thumbnail ─────────────────────────────────────────────────────
  // compact: kotak kecil 64px (dalam tabel)
  // normal : kotak 4:3 penuh (dalam modal detail)
  const thumbStyle = compact
    ? {
        width: '64px',
        height: '64px',
        objectFit: 'cover',
        borderRadius: '8px',
        border: '1px solid var(--border-color)',
        cursor: 'zoom-in',
        display: 'block',
        flexShrink: 0,
      }
    : {
        width: '100%',
        aspectRatio: '4 / 3',
        objectFit: 'cover',
        borderRadius: '10px',
        border: '1px solid var(--border-color)',
        cursor: 'zoom-in',
        display: 'block',
      };

  const placeholderStyle = compact
    ? {
        width: '64px',
        height: '64px',
        background: 'var(--surface-container-highest)',
        borderRadius: '8px',
        border: '2px dashed var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-secondary)',
        gap: '2px',
        flexShrink: 0,
      }
    : {
        width: '100%',
        aspectRatio: '4 / 3',
        background: 'var(--surface-container-highest)',
        borderRadius: '10px',
        border: '2px dashed var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-secondary)',
        gap: '6px',
      };

  return (
    <>
      {/* ── Foto Utama ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {!compact && label && (
          <div style={{
            fontSize: '12px', fontWeight: '700',
            color: 'var(--text-secondary)',
            textTransform: 'uppercase', letterSpacing: '0.06em',
          }}>
            {label}
          </div>
        )}

        {fullSrc && !hasError ? (
          <div style={{ position: 'relative' }}>
            <img
              src={fullSrc}
              alt={label}
              onError={() => setHasError(true)}
              onClick={() => setLightbox(true)}
              style={thumbStyle}
            />
            {/* Overlay hover zoom icon */}
            <div
              onClick={() => setLightbox(true)}
              style={{
                position: 'absolute', inset: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: 0, transition: 'opacity .18s',
                background: 'rgba(0,0,0,.28)',
                borderRadius: compact ? '8px' : '10px',
                cursor: 'zoom-in',
              }}
              onMouseEnter={e => e.currentTarget.style.opacity = 1}
              onMouseLeave={e => e.currentTarget.style.opacity = 0}
            >
              <ZoomIn size={compact ? 16 : 22} color="#fff" />
            </div>
          </div>
        ) : (
          <div style={placeholderStyle}>
            <Camera size={compact ? 16 : 28} />
            {!compact && <span style={{ fontSize: '12px' }}>Belum ada foto</span>}
          </div>
        )}

        {/* ── Tombol Ganti Foto (admin only) ── */}
        {onEdit && (
          <div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <button
              className="btn btn-sm btn-secondary"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
            >
              <RefreshCw size={12} />
              {uploading ? 'Mengunggah…' : editLabel}
            </button>
          </div>
        )}
      </div>

      {/* ── Crop Modal ── */}
      {cropSrc && (
        <ImageCropModal
          imageSrc={cropSrc}
          filename={cropFilename}
          onConfirm={handleCropConfirm}
          onCancel={handleCropCancel}
        />
      )}

      {/* ── Lightbox ── */}
      {lightbox && fullSrc && (
        <div
          onClick={() => setLightbox(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,.88)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'zoom-out',
            padding: '16px',
          }}
        >
          <img
            src={fullSrc}
            alt={label}
            onError={() => setHasError(true)}
            onClick={e => e.stopPropagation()}
            style={{
              maxWidth: '90vw', maxHeight: '88vh',
              objectFit: 'contain',
              borderRadius: '10px',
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
              transition: 'background .15s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,.28)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,.15)'}
          >
            ✕
          </button>
          <div style={{
            position: 'fixed', bottom: '18px', left: '50%', transform: 'translateX(-50%)',
            color: 'rgba(255,255,255,.65)', fontSize: '13px', pointerEvents: 'none',
            background: 'rgba(0,0,0,.4)', padding: '4px 14px', borderRadius: '20px',
          }}>
            {label} · Klik di luar untuk menutup
          </div>
        </div>
      )}
    </>
  );
}
