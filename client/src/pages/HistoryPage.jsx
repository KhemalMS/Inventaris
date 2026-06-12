import { useState, useEffect, useMemo } from 'react';
import api from '../utils/api';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import FotoViewer from '../components/common/FotoViewer';
import { Search, Filter, History, Eye, Package, Layers, FileDown, Camera, ZoomIn, ClipboardList, User } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';
import { useAuth } from '../contexts/AuthContext';
import * as XLSX from 'xlsx';

import { getFileUrl, imageOnError } from '../utils/imageUtils';

export default function HistoryPage() {
  const { hasRole } = useAuth();
  const [allHistory, setAllHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('semua');
  const [filterJenis, setFilterJenis] = useState('semua');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [detailModal, setDetailModal] = useState(null);

  useEffect(() => { loadHistory(); }, []);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const [indRes, bulkRes, bookRes] = await Promise.all([
        api.get('/loans'),
        api.get('/loans/bulk'),
        api.get('/bookings')
      ]);

      const doneStatuses = ['selesai', 'dikembalikan', 'ditolak', 'dibatalkan'];

      const loansInd = (indRes.data.data || [])
        .filter(d => doneStatuses.includes(d.status))
        .map(d => ({ ...d, _tipe: 'individual', _source: 'loan' }));

      const loansBulk = (bulkRes.data.data || [])
        .filter(d => doneStatuses.includes(d.status))
        .map(d => ({ ...d, _tipe: 'bulk', _source: 'loan' }));

      const bookings = (bookRes.data.data || [])
        .filter(b => ['ditolak', 'dibatalkan'].includes(b.status))
        .map(b => ({
          ...b,
          _tipe: b.tipe_aset,
          _source: 'booking',
          tujuan_peminjaman: b.keperluan,
          tanggal_rencana_kembali: b.tanggal_selesai,
          jenis_transaksi: 'peminjaman',
          kode_peminjaman: `BOOKING-${b.id}`,
          jumlah_dipinjam: b.jumlah_bulk,
        }));

      const combined = [...loansInd, ...loansBulk, ...bookings]
        .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));

      setAllHistory(combined);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const filteredHistory = useMemo(() => {
    return allHistory.filter(h => {
      if (filterType !== 'semua' && h._tipe !== filterType) return false;
      if (filterJenis !== 'semua' && h.jenis_transaksi !== filterJenis) return false;

      const itemDate = new Date(h.updated_at || h.created_at);
      if (startDate && itemDate < new Date(startDate)) return false;
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (itemDate > end) return false;
      }

      if (search) {
        const q = search.toLowerCase();
        return (h.kode_peminjaman || '').toLowerCase().includes(q) ||
               (h.nama_aset || '').toLowerCase().includes(q) ||
               (h.nama_pic || '').toLowerCase().includes(q);
      }
      return true;
    });
  }, [allHistory, search, filterType, filterJenis, startDate, endDate]);

  const formatDate = (dateStr) =>
    dateStr ? new Date(dateStr).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  const handleExportExcel = () => {
    if (filteredHistory.length === 0) return;

    const rows = filteredHistory.map(h => ({
      'Kode Transaksi': h.kode_peminjaman || '—',
      'Sumber': h._source === 'booking' ? 'Booking' : 'Langsung',
      'Tipe Aset': h._tipe === 'individual' ? 'Individual' : 'Bulk',
      'Nama Aset': h.nama_aset || '—',
      'Kode Aset': h.kode_aset || '—',
      'Serial Number': h.serial_number || '—',
      'Jumlah': h._tipe === 'bulk' ? h.jumlah_dipinjam : 1,
      'Jenis Transaksi': h.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman',
      'Nama PIC': h.nama_pic || '—',
      'Departemen': h.departemen_pic || '—',
      'Tujuan/Keperluan': h.tujuan_peminjaman || '—',
      'Lokasi': h.lokasi_pemasangan || '—',
      'Status Akhir': h.status || '—',
      'Tgl Dibuat': formatDate(h.created_at),
      'Tgl Selesai/Update': formatDate(h.updated_at),
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    // Set column widths
    ws['!cols'] = [
      { wch: 22 }, { wch: 10 }, { wch: 12 }, { wch: 30 }, { wch: 15 },
      { wch: 18 }, { wch: 8 }, { wch: 16 }, { wch: 22 }, { wch: 20 },
      { wch: 30 }, { wch: 20 }, { wch: 15 }, { wch: 14 }, { wch: 18 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Riwayat Pergerakan');

    const now = new Date();
    const fileName = `Riwayat_Pergerakan_${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>history</span> Riwayat Pergerakan
          </h1>
        </div>
        {/* Tombol Ekspor — hanya untuk non-operator */}
        {!hasRole('operator') && (
        <button
          onClick={handleExportExcel}
          disabled={filteredHistory.length === 0}
          className="btn"
          style={{
            display: 'flex', alignItems: 'center', gap: '7px',
            border: '1.5px solid var(--primary)', color: 'var(--primary)', background: 'transparent',
            fontWeight: '600', padding: '8px 14px', borderRadius: '8px',
            cursor: filteredHistory.length === 0 ? 'not-allowed' : 'pointer',
            fontSize: '14px', opacity: filteredHistory.length === 0 ? 0.5 : 1,
            transition: 'opacity 0.15s', whiteSpace: 'nowrap'
          }}
          title="Ekspor hasil filter ke Excel"
        >
          <FileDown size={15} /> Ekspor Excel
          {filteredHistory.length > 0 && (
            <span style={{ background: 'var(--primary)', color: '#fff', borderRadius: '99px', padding: '1px 7px', fontSize: '11px', fontWeight: '700' }}>
              {filteredHistory.length}
            </span>
          )}
        </button>
        )}
      </div>

      <div className="card">
        {/* ── Level 3: Filter bar ── */}
        <div className="filter-bar">
          <div className="filter-bar-row">
            {/* Tabs Jenis Transaksi */}
            <div className="filter-pills">
              <button
                onClick={() => setFilterJenis('semua')}
                className={`filter-pill-btn ${filterJenis === 'semua' ? 'active' : ''}`}
              >
                Semua Jenis
              </button>
              <button
                onClick={() => setFilterJenis('peminjaman')}
                className={`filter-pill-btn ${filterJenis === 'peminjaman' ? 'active' : ''}`}
              >
                Peminjaman
              </button>
              <button
                onClick={() => setFilterJenis('pemasangan')}
                className={`filter-pill-btn ${filterJenis === 'pemasangan' ? 'active' : ''}`}
              >
                Pemasangan
              </button>
            </div>

            {/* Search */}
            <div className="search-input-wrap">
              <Search size={16} />
              <input
                type="text" className="form-control"
                placeholder="Cari berdasarkan kode, nama aset, atau nama PIC..."
                value={search} onChange={e => setSearch(e.target.value)}
              />
            </div>
            
            {/* Advanced Filters */}
            <div className="filter-actions" style={{ flexWrap: 'wrap', width: '100%' }}>
              <div className="date-filter-group" style={{ 
                display: 'flex', alignItems: 'center', height: '42px', 
                background: 'var(--surface-container-lowest)', 
                border: '1.5px solid var(--outline-variant)', 
                borderRadius: '8px', overflow: 'hidden'
              }}>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} 
                  style={{ flex: 1, border: 'none', background: 'transparent', padding: '0 12px', height: '100%', fontSize: '14px', color: 'var(--on-surface)', outline: 'none', minWidth: 0 }} title="Dari Tanggal" />
                <div style={{ width: '1.5px', height: '24px', background: 'var(--outline-variant)' }}></div>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} 
                  style={{ flex: 1, border: 'none', background: 'transparent', padding: '0 12px', height: '100%', fontSize: '14px', color: 'var(--on-surface)', outline: 'none', minWidth: 0 }} title="Sampai Tanggal" />
              </div>
            </div>
          </div>
        </div>

        {/* ── Tabel ── */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-secondary)' }}>
            Memuat data riwayat...
          </div>
        ) : (
          <>
            <div className="asset-table-view data-table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>KODE TRANSAKSI</th>
                    <th>NAMA ASET</th>
                    <th>PEMOHON</th>
                    <th>JENIS</th>
                    <th>STATUS AKHIR</th>
                    <th>AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.length === 0 ? (
                    <tr><td colSpan={6} className="empty-state">Tidak ada data riwayat yang ditemukan.</td></tr>
                  ) : filteredHistory.map(h => (
                    <tr key={`${h._source}-${h._tipe}-${h.id}`}>
                      <td>
                        <div style={{ fontWeight: '600', color: 'var(--primary)', fontSize: '14px' }}>{h.kode_peminjaman}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{formatDate(h.updated_at || h.created_at)}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: '600', fontSize: '14px' }}>{h.nama_aset}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {h.kode_aset || '—'}{h._tipe === 'bulk' ? ` (${h.jumlah_dipinjam} unit)` : ''}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: '600', fontSize: '14px' }}>{h.nama_pic}</div>
                      </td>
                      <td>
                        <span style={{
                          display: 'inline-flex', alignItems: 'center', padding: '4px 10px',
                          borderRadius: '99px', fontSize: '12px', fontWeight: '600',
                          background: h.jenis_transaksi === 'pemasangan' ? 'rgba(0,103,99,0.12)' : 'rgba(2,136,209,0.12)',
                          color: h.jenis_transaksi === 'pemasangan' ? 'var(--icon-primary)' : 'var(--info, #0288d1)'
                        }}>
                          {h.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman'}
                        </span>
                      </td>
                      <td>
                        <Badge
                          kode={h.status === 'selesai' ? 'success' : h.status === 'dikembalikan' ? 'primary' : h.status === 'ditolak' || h.status === 'dibatalkan' ? 'error' : 'neutral'}
                          label={h.status}
                        />
                      </td>

                      <td>
                        <button className="btn btn-sm tooltip" data-tooltip="Lihat Detail Riwayat"
                          style={{ background: 'var(--icon-view-bg)', color: 'var(--icon-view-color)', border: 'none' }}
                          onClick={() => setDetailModal(h)}>
                          <Eye size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ── CARD VIEW MOBILE ── */}
            <div className="asset-card-view">
              {filteredHistory.length === 0 ? (
                <div className="empty-state">Tidak ada data riwayat yang ditemukan.</div>
              ) : (
                filteredHistory.map(h => (
                  <div key={`${h._source}-${h._tipe}-${h.id}`} className="mc-card">
                    <div className="mc-card-header">
                      <div className="mc-card-title-wrap">
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                           <span className="mc-card-title">{h.nama_aset}</span>
                           <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{h.kode_aset || '—'} {h._tipe === 'bulk' ? `(${h.jumlah_dipinjam} unit)` : ''}</span>
                        </div>
                      </div>
                      <KebabMenu actions={[
                        { label: 'Lihat Detail', icon: <Eye size={14} />, variant: 'view', onClick: () => setDetailModal(h) },
                      ]} />
                    </div>
                    <div className="mc-card-meta">
                      <span style={{ color: 'var(--primary)', fontWeight: '600' }}>{h.kode_peminjaman}</span>
                      <span>{formatDate(h.updated_at || h.created_at)}</span>
                    </div>
                    <div className="mc-card-meta">
                       <span style={{ display: 'flex', alignItems: 'center' }}>
                         <span style={{marginRight: 4}}>👤</span> {h.nama_pic}
                       </span>
                       <span style={{ fontWeight: '600', color: h.jenis_transaksi === 'pemasangan' ? 'var(--icon-primary)' : 'var(--info, #0288d1)' }}>
                         {h.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman'}
                       </span>
                    </div>
                    <div className="mc-card-footer">
                      <Badge
                        kode={h.status === 'selesai' ? 'success' : h.status === 'dikembalikan' ? 'primary' : h.status === 'ditolak' || h.status === 'dibatalkan' ? 'error' : 'neutral'}
                        label={h.status}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Modal Detail ── */}
      <Modal
        isOpen={!!detailModal}
        onClose={() => setDetailModal(null)}
        title="Detail Riwayat"
        size="lg"
        footer={<button className="btn btn-secondary" onClick={() => setDetailModal(null)}>Tutup</button>}
      >
        {detailModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '250px', background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ClipboardList size={18} /> Informasi Transaksi
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '8px', fontSize: '14px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Kode Transaksi</span><strong>{detailModal.kode_peminjaman}</strong>
                  <span style={{ color: 'var(--text-secondary)' }}>Status Akhir</span>
                  <div><Badge kode={detailModal.status === 'selesai' ? 'success' : detailModal.status === 'dikembalikan' ? 'primary' : 'error'} label={detailModal.status} /></div>
                  <span style={{ color: 'var(--text-secondary)' }}>Tgl Dibuat</span><span>{formatDate(detailModal.created_at)}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>Waktu Selesai</span>
                  <span>{detailModal.updated_at ? new Date(detailModal.updated_at).toLocaleString('id-ID') : '—'}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>Nama PIC</span><strong>{detailModal.nama_pic}</strong>
                  <span style={{ color: 'var(--text-secondary)' }}>Keperluan</span><span>{detailModal.tujuan_peminjaman}</span>
                  {detailModal.catatan && <><span style={{ color: 'var(--text-secondary)' }}>Catatan</span><span style={{ color: 'var(--error)' }}>{detailModal.catatan}</span></>}
                </div>
              </div>
              <div style={{ flex: 1, minWidth: '250px', background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Package size={18} /> Informasi Aset
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '8px', fontSize: '14px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Nama Aset</span><strong>{detailModal.nama_aset}</strong>
                  <span style={{ color: 'var(--text-secondary)' }}>Kode Aset</span><span>{detailModal.kode_aset || '—'}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>Tipe Aset</span><span>{detailModal._tipe === 'individual' ? 'Satuan' : 'Massal (Bulk)'}</span>
                  {detailModal._tipe === 'bulk' && <><span style={{ color: 'var(--text-secondary)' }}>Jumlah Keluar</span><strong><span style={{ color: 'var(--error)' }}>{detailModal.jumlah_dipinjam}</span> Unit</strong></>}
                </div>
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <p style={{ fontWeight: '700', fontSize: '13px', marginBottom: '12px', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Galeri Bukti (Audit Trail)</p>
              {/* Selalu tampilkan 2 panel berdampingan */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                {/* Panel 1: Foto Saat Keluar */}
                <div style={{ width: '100%', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)', background: 'var(--surface-container-low)', padding: '16px' }}>
                  <FotoViewer src={detailModal.foto_pengambilan || detailModal.foto_checkout} label="Foto Saat Peminjaman" />
                </div>

                {/* Panel 2: Foto Saat Kembali */}
                <div style={{ width: '100%', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)', background: 'var(--surface-container-low)', padding: '16px' }}>
                  <FotoViewer src={detailModal.foto_pengembalian} label={detailModal.jenis_transaksi === 'pemasangan' ? 'Foto Setelah Pemasangan' : 'Foto Saat Pengembalian'} />
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
