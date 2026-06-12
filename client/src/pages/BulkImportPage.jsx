import { useState, useRef, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload, AlertTriangle, CheckCircle, FileText,
  X, FileDown, Eye, Database, Info
} from 'lucide-react';
import api from '../utils/api';

const INDIVIDUAL_COLS = ['Kode Aset','Serial Number','Nama Kategori','Nama Aset','Spesifikasi','Asal Usul','Tanggal Masuk (YYYY-MM-DD)','Kondisi','Catatan Kondisi','Nama Lokasi'];
const BULK_COLS       = ['Kode Aset','Nama Kategori','Nama Aset','Spesifikasi','Asal Usul','Tanggal Masuk (YYYY-MM-DD)','Total Stok','Satuan','Nama Lokasi'];

export default function BulkImportPage() {
  const [importType, setImportType]       = useState('individual');
  const [parsedData, setParsedData]       = useState([]);
  const [headers, setHeaders]             = useState([]);
  const [fileName, setFileName]           = useState('');
  const [selectedFile, setSelectedFile]   = useState(null);
  const [isDragging, setIsDragging]       = useState(false);
  const [isParsing, setIsParsing]         = useState(false);
  const [isUploading, setIsUploading]     = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [message, setMessage]             = useState({ type: '', text: '', details: [] });

  const fileInputRef = useRef(null);

  // ── Unduh Templat ──
  const downloadTemplate = async () => {
    setIsDownloading(true);
    try {
      const endpoint = importType === 'individual'
        ? '/assets/import/template/individual'
        : '/assets/import/template/bulk';
      const res = await api.get(endpoint, { responseType: 'blob' });
      const url  = URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href     = url;
      link.download = importType === 'individual' ? 'Templat_Import_Aset_Satuan.xlsx' : 'Templat_Import_Aset_Massal.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setMessage({ type: 'error', text: 'Gagal mengunduh templat. Pastikan server berjalan.', details: [] });
    } finally {
      setIsDownloading(false);
    }
  };

  // ── Parse file Excel (untuk preview saja) ──
  // Menerima parameter `type` secara eksplisit untuk menghindari stale closure
  const parseExcelFile = (file, type) => {
    if (!file) return;
    const currentType = type || importType;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setMessage({ type: 'error', text: 'Format tidak didukung. Gunakan file .xlsx dari templat yang disediakan.', details: [] });
      return;
    }
    setIsParsing(true);
    setMessage({ type: '', text: '', details: [] });
    setFileName(file.name);
    setSelectedFile(file);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb   = XLSX.read(e.target.result, { type: 'array' });
        const ws   = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (!rows.length) {
          setMessage({ type: 'warning', text: 'File Excel kosong atau tidak ada baris data.', details: [] });
          setIsParsing(false);
          return;
        }
        if (rows.length > 500) {
          setMessage({ type: 'error', text: `File memiliki ${rows.length} baris. Maksimal 500 baris per unggahan.`, details: [] });
          setIsParsing(false);
          return;
        }

        const fileHeaders  = Object.keys(rows[0] || {});
        const headerString = fileHeaders.join(' ').toLowerCase();

        if (currentType === 'individual' && !headerString.includes('kondisi')) {
          setMessage({ type: 'error', text: 'Templat tidak cocok. Anda memilih "Aset Satuan" tetapi file sepertinya adalah templat "Aset Massal". Silakan ubah jenis impor.', details: [] });
          setIsParsing(false);
          return;
        }
        if (currentType === 'bulk' && !headerString.includes('stok')) {
          setMessage({ type: 'error', text: 'Templat tidak cocok. Anda memilih "Aset Massal" tetapi file sepertinya adalah templat "Aset Satuan". Silakan ubah jenis impor.', details: [] });
          setIsParsing(false);
          return;
        }

        setHeaders(fileHeaders);
        setParsedData(rows);
      } catch {
        setMessage({ type: 'error', text: 'Gagal membaca file Excel. Pastikan file tidak rusak.', details: [] });
      } finally {
        setIsParsing(false);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleFileInput = (e) => parseExcelFile(e.target.files[0], importType);

  const handleDragOver  = useCallback((e) => { e.preventDefault(); setIsDragging(true); }, []);
  const handleDragLeave = useCallback(() => setIsDragging(false), []);
  const handleDrop      = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    parseExcelFile(e.dataTransfer.files[0], importType);
  }, [importType]); // eslint-disable-line

  // ── Konfirmasi & Simpan ──
  const handleConfirmImport = async () => {
    if (!selectedFile) return;
    setIsUploading(true);
    setMessage({ type: '', text: '', details: [] });
    try {
      const endpoint = importType === 'individual' ? '/assets/import/individual' : '/assets/import/bulk';
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await api.post(endpoint, fd, { headers: { 'Content-Type': 'multipart/form-data' } });

      // Bersihkan tabel pratinjau & file input, tapi TAMPILKAN pesan sukses (tidak dihapus)
      setParsedData([]);
      setHeaders([]);
      setFileName('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setMessage({ type: 'success', text: res.data.message || 'Data berhasil diimpor ke database.', details: [] });

      // Scroll ke atas agar pesan sukses terlihat
      scrollToTop();

    } catch (err) {
      const errMsg  = err.response?.data?.error || 'Gagal melakukan impor.';
      const details = err.response?.data?.details || [];
      setMessage({ type: 'error', text: errMsg, details });
      scrollToTop();
    } finally {
      setIsUploading(false);
    }
  };

  const resetAll = () => {
    setParsedData([]);
    setHeaders([]);
    setFileName('');
    setSelectedFile(null);
    setMessage({ type: '', text: '', details: [] });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Scroll ke paling atas halaman — fallback ke berbagai metode
  const scrollToTop = () => {
    const container = document.querySelector('.app-content');
    if (container) { container.scrollTop = 0; return; }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  // Saat mengganti tipe impor: jika sudah ada file terpilih, parse ulang file tersebut
  // agar sistem mengecek apakah kolomnya sesuai dengan tipe baru (tanpa hapus file).
  const handleTypeChange = (val) => {
    setImportType(val);
    if (selectedFile) {
      // Reset preview saja, jangan hapus file atau fileName
      setParsedData([]);
      setHeaders([]);
      setMessage({ type: '', text: '', details: [] });
      // Langsung parse ulang dengan tipe baru sebagai parameter eksplisit
      parseExcelFile(selectedFile, val);
    } else {
      resetAll();
    }
  };

  const expectedCols = importType === 'individual' ? INDIVIDUAL_COLS : BULK_COLS;


  return (
    <div>
        {/* ── Page Header ── */}
        <div className="page-header">
          <div>
            <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>upload_file</span>
              Impor Data Massal
            </h2>
          </div>
        </div>

        {/* ── Pesan error detail per baris ── */}
        {message.text && (
          <div className={`alert alert-${message.type}`} style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600', marginBottom: message.details?.length ? '8px' : 0 }}>
              {message.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
              {message.text}
            </div>
            {message.details?.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: '24px', fontSize: '13px', marginTop: '6px' }}>
                {message.details.map((err, i) => <li key={i}>Baris {err.row}: {err.error}</li>)}
              </ul>
            )}
          </div>
        )}

        {/* ── LANGKAH 1: Pilih Kategori & Unduh Templat ── */}
        <div className="card" style={{ padding: '24px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', fontSize: '14px', flexShrink: 0 }}>1</div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)' }}>Persiapan — Unduh Templat Excel</h3>
          </div>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <label className="form-label" style={{ fontSize: '13px', fontWeight: '600', marginBottom: '6px', display: 'block' }}>Pilih Kategori Data</label>
              <select className="form-control" value={importType} onChange={e => handleTypeChange(e.target.value)} style={{ width: '100%', height: '42px', fontSize: '14px' }}>
                <option value="individual">Aset Satuan (dengan Serial Number)</option>
                <option value="bulk">Aset Massal / Terukur (Kabel, dll)</option>
              </select>
            </div>
            <button className="btn-outline" style={{ flex: '1 1 auto' }} onClick={downloadTemplate} disabled={isDownloading}>
              <FileDown size={16} style={{ color: 'var(--primary)' }} />
              {isDownloading ? 'Menyiapkan...' : 'Unduh Templat Excel (.xlsx)'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', marginTop: '14px', padding: '10px 14px', background: 'var(--surface-container)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <Info size={15} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '1px' }} />
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
              Templat berisi dua sheet: <strong>Template Import</strong> (isi data di sini) dan <strong>Referensi Data</strong> (daftar pilihan valid untuk Kategori, Kondisi, Lokasi, dan Asal Usul).
            </p>
          </div>
        </div>

        {/* ── LANGKAH 2: Unggah Dokumen ── */}
        {/* Tampilkan zona upload jika belum ada pratinjau (parsedData kosong),
            termasuk saat file sudah dipilih tapi tipenya tidak cocok */}
        {!parsedData.length && (
          <div className="card" style={{ padding: '24px', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--surface-container-high)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', fontSize: '14px', flexShrink: 0 }}>2</div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)' }}>Unggah Dokumen</h3>
            </div>
            <div
              onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{ border: `2px dashed ${isDragging ? 'var(--primary)' : 'var(--border-color)'}`, borderRadius: '12px', padding: '48px 24px', textAlign: 'center', background: isDragging ? 'color-mix(in srgb, var(--primary) 5%, transparent)' : 'var(--surface-container)', transition: 'all 0.2s', cursor: 'pointer' }}
            >
              <Upload size={44} style={{ color: isDragging ? 'var(--primary)' : 'var(--text-secondary)', marginBottom: '16px' }} />
              <h3 style={{ fontSize: '16px', fontWeight: '600', marginBottom: '8px', color: 'var(--text-primary)' }}>Tarik dan lepas dokumen Excel di sini, atau klik tombol di bawah</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px' }}>Maksimal 500 baris per unggahan.</p>
              <input type="file" accept=".xlsx" ref={fileInputRef} onChange={handleFileInput} style={{ display: 'none' }} id="excel-upload" />
              <label htmlFor="excel-upload" className="btn-outline" onClick={e => e.stopPropagation()}>
                {isParsing
                  ? <><span style={{ width: '14px', height: '14px', border: '2px solid var(--primary)', borderTopColor: 'transparent', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} /> Membaca File...</>
                  : <><Upload size={16} style={{ color: 'var(--primary)' }} /> Pilih Dokumen (.xlsx)</>
                }
              </label>
            </div>
            {/* Jika ada file yang sudah dipilih tapi tidak cocok dengan tipe, tampilkan nama file */}
            {selectedFile && !parsedData.length && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px', padding: '10px 14px', background: 'var(--surface-container)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                <FileText size={16} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)', flex: 1 }}>File terpilih: <strong style={{ color: 'var(--text-primary)' }}>{fileName}</strong></span>
                <button className="btn btn-secondary" onClick={resetAll} style={{ padding: '4px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <X size={12} /> Hapus File
                </button>
              </div>
            )}
            <div style={{ marginTop: '16px' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '600', marginBottom: '6px' }}>KOLOM YANG DIHARAPKAN:</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {expectedCols.map((col, i) => (
                  <span key={i} style={{ padding: '3px 10px', background: 'var(--surface-container-high)', borderRadius: '99px', fontSize: '12px', color: 'var(--text-secondary)', border: '1px solid var(--border-color)' }}>{col}</span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── LANGKAH 3: Pratinjau & Konfirmasi ── */}
        {parsedData.length > 0 && (
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', fontSize: '14px', flexShrink: 0 }}>3</div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)' }}>Pratinjau &amp; Konfirmasi Data</h3>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'var(--surface-container)', borderRadius: '10px', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <FileText size={22} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: '600', fontSize: '14px', color: 'var(--text-primary)' }}>{fileName}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    <Eye size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    {parsedData.length} baris data siap untuk diimpor
                  </div>
                </div>
              </div>
              <button className="btn btn-secondary" onClick={resetAll} disabled={isUploading} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                <X size={14} /> Ganti File
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', marginBottom: '16px', padding: '10px 14px', background: 'color-mix(in srgb, #f59e0b 8%, transparent)', borderRadius: '8px', border: '1px solid color-mix(in srgb, #f59e0b 30%, transparent)' }}>
              <AlertTriangle size={15} style={{ color: '#d97706', flexShrink: 0, marginTop: '1px' }} />
              <p style={{ margin: 0, fontSize: '13px', color: '#92400e', lineHeight: '1.5' }}>
                <strong>Periksa data di bawah ini dengan teliti.</strong> Data belum tersimpan. Klik <em>Konfirmasi &amp; Simpan</em> untuk menyelesaikan.
              </p>
            </div>

            {/* Tabel preview */}
            <div className="asset-table-view data-table-wrapper" style={{ maxHeight: '420px', overflowY: 'auto', marginBottom: '20px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '40px' }}>#</th>
                    {headers.map(h => <th key={h}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {parsedData.map((row, i) => (
                    <tr key={i}>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>{i + 1}</td>
                      {headers.map(h => <td key={h} style={{ fontSize: '13px' }}>{String(row[h] ?? '')}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Card preview untuk mobile */}
            <div className="asset-card-view" style={{ marginBottom: '20px' }}>
              {parsedData.map((row, i) => (
                <div key={`mc-${i}`} className="mc-card" style={{ padding: '12px 14px' }}>
                  <div className="mc-card-header" style={{ marginBottom: '8px' }}>
                    <div className="mc-card-title-wrap" style={{ flexDirection: 'column', gap: '2px' }}>
                      <span className="mc-card-title">{row['Nama Aset'] || row['Kode Aset'] || `Baris ${i + 1}`}</span>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Kode: {row['Kode Aset'] || '—'}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--text-secondary)' }}>Kategori:</span> <span style={{ fontWeight: 500 }}>{row['Nama Kategori'] || '—'}</span></div>
                    <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--text-secondary)' }}>Lokasi:</span> <span style={{ fontWeight: 500 }}>{row['Nama Lokasi'] || '—'}</span></div>
                    {importType === 'individual'
                      ? <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--text-secondary)' }}>Kondisi:</span> <span style={{ fontWeight: 500 }}>{row['Kondisi'] || '—'}</span></div>
                      : <div style={{ fontSize: '12px' }}><span style={{ color: 'var(--text-secondary)' }}>Stok:</span> <span style={{ fontWeight: 500 }}>{row['Total Stok'] || '0'} {row['Satuan'] || ''}</span></div>
                    }
                  </div>
                </div>
              ))}
            </div>

            {/* Tombol aksi */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                className="btn btn-secondary"
                style={{ flex: '1 1 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', border: '1.5px solid var(--status-red)', color: 'var(--status-red)', background: 'transparent' }}
                onClick={resetAll} disabled={isUploading}
              >
                <X size={15} /> Batalkan
              </button>
              <button
                className="btn btn-primary"
                style={{ flex: '1 1 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', minWidth: '180px' }}
                onClick={handleConfirmImport} disabled={isUploading}
              >
                {isUploading
                  ? <><span style={{ width: '14px', height: '14px', border: '2px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} /> Menyimpan...</>
                  : <><Database size={15} /> Konfirmasi &amp; Simpan</>
                }
              </button>
            </div>
          </div>
        )}

        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
  );
}
