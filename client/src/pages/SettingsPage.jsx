import React, { useState, useEffect } from 'react';
import { Settings, Save, AlertCircle } from 'lucide-react';
import api from '../utils/api';

const SettingsPage = () => {
  const [settings, setSettings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await api.get('/settings');
      setSettings(res.data.data);
    } catch (error) {
      setMessage({ type: 'error', text: 'Gagal mengambil pengaturan sistem.' });
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (kunci, value) => {
    setSettings(prev =>
      prev.map(s => (s.kunci === kunci ? { ...s, nilai: value } : s))
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      setMessage(null);
      await api.put('/settings', { settings });
      setMessage({ type: 'success', text: 'Pengaturan sistem berhasil disimpan.' });
    } catch (error) {
      setMessage({ type: 'error', text: 'Gagal menyimpan pengaturan sistem.' });
    } finally {
      setSaving(false);
    }
  };

  const getPreview = (format) => {
    if (!format) return '';
    const now = new Date();
    const YYYY = now.getFullYear().toString();
    const YY = YYYY.substring(2);
    const MM = String(now.getMonth() + 1).padStart(2, '0');
    const DD = String(now.getDate()).padStart(2, '0');

    let preview = format;
    preview = preview.replace(/\{YYYY\}/g, YYYY);
    preview = preview.replace(/\{YY\}/g, YY);
    preview = preview.replace(/\{MM\}/g, MM);
    preview = preview.replace(/\{DD\}/g, DD);

    const seqMatch = preview.match(/\{0+\}/);
    if (seqMatch) {
      const paddingLength = seqMatch[0].length - 2;
      const paddedId = String(1).padStart(paddingLength, '0');
      preview = preview.replace(seqMatch[0], paddedId);
    }

    return preview;
  };

  if (loading) {
    return <div className="loading-spinner"><div className="spinner"></div></div>;
  }

  return (
    <div>
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>settings</span> Pengaturan Sistem
          </h2>
        </div>
      </div>

      {message && (
        <div className={`alert alert-${message.type}`} style={{ marginBottom: '20px' }}>
          {message.text}
        </div>
      )}

      {/* Alert Box (Info) */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '16px', background: 'var(--surface-container-high)', border: '1px solid var(--border-color)', borderRadius: '12px', marginBottom: '20px' }}>
        <AlertCircle size={20} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '2px' }} />
        <div>
          <p style={{ fontWeight: '600', color: 'var(--text-primary)', marginBottom: '8px' }}>Panduan Variabel Format Kode:</p>
          <ul style={{ paddingLeft: '20px', margin: 0, color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.6' }}>
            <li style={{ marginBottom: '4px' }}><code style={{ background: 'var(--surface-container-highest)', padding: '2px 6px', borderRadius: '4px', color: 'var(--primary)', fontWeight: '600' }}>{'{YYYY}'}</code> : Tahun 4 digit (contoh: {new Date().getFullYear()})</li>
            <li style={{ marginBottom: '4px' }}><code style={{ background: 'var(--surface-container-highest)', padding: '2px 6px', borderRadius: '4px', color: 'var(--primary)', fontWeight: '600' }}>{'{YY}'}</code> : Tahun 2 digit (contoh: {new Date().getFullYear().toString().substring(2)})</li>
            <li style={{ marginBottom: '4px' }}><code style={{ background: 'var(--surface-container-highest)', padding: '2px 6px', borderRadius: '4px', color: 'var(--primary)', fontWeight: '600' }}>{'{MM}'}</code> : Bulan 2 digit (contoh: {String(new Date().getMonth() + 1).padStart(2, '0')})</li>
            <li style={{ marginBottom: '4px' }}><code style={{ background: 'var(--surface-container-highest)', padding: '2px 6px', borderRadius: '4px', color: 'var(--primary)', fontWeight: '600' }}>{'{DD}'}</code> : Tanggal 2 digit (contoh: {String(new Date().getDate()).padStart(2, '0')})</li>
            <li><code style={{ background: 'var(--surface-container-highest)', padding: '2px 6px', borderRadius: '4px', color: 'var(--primary)', fontWeight: '600' }}>{'{00000}'}</code> : Nomor urut otomatis. Panjang angka tergantung jumlah digit 0 (contoh: 00001)</li>
          </ul>
          <p style={{ marginTop: '10px', fontSize: '13px', color: 'var(--text-primary)', fontStyle: 'italic' }}>Anda dapat menyusun variabel bebas, contoh: <code style={{ background: 'var(--surface-container-highest)', padding: '2px 6px', borderRadius: '4px', color: 'var(--primary)', fontStyle: 'normal' }}>AST-{'{MM}{YYYY}'}-{'{000}'}</code></p>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', background: 'var(--surface-container-lowest)', borderTopLeftRadius: '12px', borderTopRightRadius: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '600', color: 'var(--text-primary)' }}>Format Kode Auto-Generate</h3>
        </div>
        
        <div style={{ padding: '20px' }}>
          {settings.length === 0 ? (
            <div className="empty-state">
              <p>Tidak ada pengaturan ditemukan.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {settings.map((setting, index) => (
                <div key={setting.kunci} style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'flex-start', paddingBottom: '20px', borderBottom: index < settings.length - 1 ? '1px solid var(--border-color)' : 'none' }}>
                  
                  {/* Bagian Deskripsi */}
                  <div style={{ flex: '1 1 200px', minWidth: '200px' }}>
                    <label className="form-label" style={{ display: 'block', marginBottom: '4px', fontWeight: '600', color: 'var(--text-primary)' }}>
                      {setting.deskripsi}
                    </label>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                      Kunci: {setting.kunci}
                    </div>
                  </div>
                  
                  {/* Bagian Input */}
                  <div style={{ flex: '2 1 300px', minWidth: '250px' }}>
                    <input
                      type="text"
                      className="form-control"
                      value={setting.nilai}
                      onChange={(e) => handleInputChange(setting.kunci, e.target.value)}
                      placeholder="Contoh: MTS-{YYYY}-{00000}"
                      style={{ width: '100%', fontFamily: 'monospace' }}
                    />
                  </div>
                  
                  {/* Bagian Preview */}
                  <div style={{ flex: '1 1 200px', minWidth: '150px' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: '500' }}>Live Preview:</div>
                    <div style={{ background: 'var(--surface-container-highest)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '8px 12px', fontSize: '13px', fontFamily: 'monospace', color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                      {getPreview(setting.nilai) || '-'}
                    </div>
                  </div>
                  
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bottom-action-container">
        <button
          className="btn"
          onClick={handleSave}
          disabled={saving}
          style={{ 
            display: 'flex', alignItems: 'center', gap: '8px',
            backgroundColor: 'var(--surface-container-lowest)', border: '1.5px solid var(--primary)', color: 'var(--primary)',
            fontWeight: '600', fontSize: '14px', whiteSpace: 'nowrap', borderRadius: '8px'
          }}
        >
          {saving ? <><span style={{ width: '14px', height: '14px', border: '2px solid var(--primary)', borderTopColor: 'transparent', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} /> Menyimpan...</> : <><Save size={16} style={{ color: 'var(--primary)' }} /> Simpan Pengaturan</>}
        </button>
      </div>
      
      {/* Spinner keyframes */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
};

export default SettingsPage;
