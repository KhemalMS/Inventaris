/**
 * ImageCropModal
 * Modal untuk memotong (crop) gambar sebelum diunggah ke server.
 * Menggunakan react-easy-crop dengan rasio aspek terkunci 4:3.
 *
 * Props:
 *   imageSrc   {string}    - Data URL dari file yang dipilih user (dari FileReader)
 *   onConfirm  {function}  - Dipanggil dengan (croppedFile: File) setelah crop dikonfirmasi
 *   onCancel   {function}  - Dipanggil saat user menekan "Batal"
 *   filename   {string}    - Nama file output (default: 'foto.jpg')
 */

import { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { getCroppedImg } from '../../utils/cropImage';
import { ZoomIn, ZoomOut, RotateCcw, Check, X } from 'lucide-react';

export default function ImageCropModal({ imageSrc, onConfirm, onCancel, filename = 'foto.jpg' }) {
  const [crop, setCrop]         = useState({ x: 0, y: 0 });
  const [zoom, setZoom]         = useState(1);
  const [croppedArea, setCroppedArea] = useState(null);
  const [processing, setProcessing]   = useState(false);

  const ASPECT = 4 / 3; // rasio standar untuk foto aset inventaris

  const onCropComplete = useCallback((_, croppedAreaPixels) => {
    setCroppedArea(croppedAreaPixels);
  }, []);

  const handleConfirm = async () => {
    if (!croppedArea) return;
    setProcessing(true);
    try {
      const croppedFile = await getCroppedImg(imageSrc, croppedArea, filename);
      onConfirm(croppedFile);
    } catch (err) {
      console.error('Crop error:', err);
    } finally {
      setProcessing(false);
    }
  };

  return (
    // Overlay backdrop
    <div style={{
      position: 'fixed', inset: 0, zIndex: 10000,
      background: 'rgba(0,0,0,0.80)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '16px',
    }}>
      {/* Panel */}
      <div style={{
        background: 'var(--surface)',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '560px',
        overflow: 'hidden',
        boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
      }}>

        {/* ── Header ── */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '700' }}>Sesuaikan Foto</h3>
            <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
              Seret untuk memposisikan · Scroll untuk memperbesar
            </p>
          </div>
          <button onClick={onCancel} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            color: 'var(--text-secondary)', padding: '4px',
          }}>
            <X size={20} />
          </button>
        </div>

        {/* ── Crop Area ── */}
        <div style={{ position: 'relative', height: '340px', background: '#111', overflow: 'hidden' }}>
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={ASPECT}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
            objectFit="contain"
            showGrid={true}
            style={{
              containerStyle: { borderRadius: 0 },
              cropAreaStyle: {
                border: '2px solid rgba(255,255,255,0.85)',
                boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)',
              },
            }}
          />

          {/* Rasio label */}
          <div style={{
            position: 'absolute', bottom: '10px', right: '10px',
            background: 'rgba(0,0,0,0.6)', color: '#fff',
            fontSize: '11px', padding: '3px 8px', borderRadius: '20px',
            pointerEvents: 'none',
          }}>
            Rasio 4 : 3
          </div>
        </div>

        {/* ── Zoom slider ── */}
        <div style={{
          padding: '14px 20px',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          position: 'relative',
          zIndex: 20,
        }}>
          {/* Tombol Zoom Out */}
          <div
            role="button"
            title="Perkecil"
            onClick={() => setZoom(z => Math.max(1, parseFloat((z - 0.2).toFixed(2))))}
            style={{
              background: 'var(--surface-container)',
              border: '1px solid var(--border-color)',
              borderRadius: '50%',
              width: '30px', height: '30px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer',
              color: zoom <= 1 ? 'var(--border-color)' : 'var(--text-secondary)',
              flexShrink: 0,
              position: 'relative', zIndex: 20,
            }}
          >
            <ZoomOut size={15} />
          </div>

          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(parseFloat(e.target.value))}
            style={{
              flex: 1, accentColor: 'var(--primary)', cursor: 'pointer',
              position: 'relative', zIndex: 20,
            }}
          />

          {/* Tombol Zoom In */}
          <div
            role="button"
            title="Perbesar"
            onClick={() => setZoom(z => Math.min(3, parseFloat((z + 0.2).toFixed(2))))}
            style={{
              background: 'var(--surface-container)',
              border: '1px solid var(--border-color)',
              borderRadius: '50%',
              width: '30px', height: '30px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer',
              color: zoom >= 3 ? 'var(--border-color)' : 'var(--text-secondary)',
              flexShrink: 0,
              position: 'relative', zIndex: 20,
            }}
          >
            <ZoomIn size={15} />
          </div>

          <button
            type="button"
            onClick={() => { setZoom(1); setCrop({ x: 0, y: 0 }); }}
            title="Reset posisi & zoom"
            style={{
              background: 'none', border: '1px solid var(--border-color)',
              borderRadius: '6px', padding: '4px 8px', cursor: 'pointer',
              color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px',
              fontSize: '12px', flexShrink: 0,
              position: 'relative', zIndex: 20,
            }}
          >
            <RotateCcw size={13} /> Reset
          </button>
        </div>

        {/* ── Footer tombol ── */}
        <div style={{
          padding: '12px 20px 16px',
          display: 'flex',
          gap: '10px',
          justifyContent: 'flex-end',
          borderTop: '1px solid var(--border-color)',
        }}>
          <button className="btn btn-secondary" onClick={onCancel} disabled={processing}>
            <X size={14} /> Batal
          </button>
          <button
            className="btn btn-primary"
            onClick={handleConfirm}
            disabled={processing}
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            {processing ? (
              <>
                <span style={{
                  width: '14px', height: '14px', border: '2px solid rgba(255,255,255,0.3)',
                  borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite',
                  display: 'inline-block',
                }} />
                Memproses…
              </>
            ) : (
              <><Check size={14} /> Gunakan Foto Ini</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
