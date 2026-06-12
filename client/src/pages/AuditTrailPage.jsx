import { useState, useEffect, useCallback } from 'react';
import api from '../utils/api';
import Badge from '../components/common/Badge';
import { Search, ClipboardList, FileDown, ChevronLeft, ChevronRight } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../contexts/AuthContext';

const AKSI_STYLE = {
  create: { kode: 'primary', label: 'TAMBAH DATA' },
  update: { kode: 'warning', label: 'PERBARUI DATA' },
  delete: { kode: 'error', label: 'HAPUS DATA' },
  status_change: { kode: 'warning', label: 'UBAH STATUS' },
  login: { kode: 'success', label: 'LOGIN' },
  logout: { kode: 'neutral', label: 'LOGOUT' }
};

function AksiPill({ aksi }) {
  const key = aksi?.toLowerCase();
  const style = AKSI_STYLE[key] || { kode: 'neutral', label: aksi ? aksi.replace('_', ' ').toUpperCase() : '—' };
  return <Badge kode={style.kode} label={style.label} />;
}

function ModulLabel({ tabel }) {
  const map = {
    peminjaman: 'Pengajuan Penggunaan',
    booking_aset: 'Reservasi Aset',
    aset_individual: 'Data Aset',
    aset_bulk: 'Data Aset Massal',
    peminjaman_bulk: 'Peminjaman Massal'
  };
  const label = map[tabel] || (tabel ? tabel.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '—');
  return <span style={{ color: 'var(--text-secondary)', fontWeight: '500' }}>{label}</span>;
}

const PAGE_LIMIT = 25;

export default function AuditTrailPage() {
  const { hasRole } = useAuth();
  const [logs, setLogs]           = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading]     = useState(true);

  // ── Filters ──
  const [search, setSearch]       = useState('');
  const [filterTabel, setFilterTabel] = useState('');
  const [filterAksi, setFilterAksi]   = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate]     = useState('');
  const [page, setPage]           = useState(1);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filterTabel) params.set('tabel', filterTabel);
      if (filterAksi)  params.set('aksi',  filterAksi);
      if (search)      params.set('search', search);
      if (startDate)   params.set('start_date', startDate);
      if (endDate)     params.set('end_date', endDate);
      params.set('page',  page);
      params.set('limit', PAGE_LIMIT);
      const res = await api.get(`/dashboard/audit-trail?${params}`);
      setLogs(res.data.data || []);
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [filterTabel, filterAksi, search, startDate, endDate, page]);

  useEffect(() => { loadData(); }, [loadData]);

  // Reset to page 1 when filters change
  const setFilter = (fn) => { fn(); setPage(1); };

  const fmtDT = (d) => d ? new Date(d).toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }) : '—';

  const handleExportExcel = async () => {
    // Fetch all pages for export (max 2000)
    try {
      const params = new URLSearchParams();
      if (filterTabel) params.set('tabel', filterTabel);
      if (filterAksi)  params.set('aksi',  filterAksi);
      if (search)      params.set('search', search);
      if (startDate)   params.set('start_date', startDate);
      if (endDate)     params.set('end_date', endDate);
      params.set('page', 1);
      params.set('limit', 2000);
      const res = await api.get(`/dashboard/audit-trail?${params}`);
      const data = res.data.data || [];

      const rows = data.map(l => ({
        'Waktu':      fmtDT(l.created_at),
        'Pengguna':   l.nama_lengkap || '—',
        'Aksi':       (AKSI_STYLE[l.aksi]?.label || l.aksi || '—').toUpperCase(),
        'Modul':      l.tabel_terkait || '—',
        'Record ID':  l.record_id ?? '—',
        'Keterangan': l.keterangan || '—',
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 16 }, { wch: 20 }, { wch: 10 }, { wch: 60 }];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Riwayat Aktivitas');

      const now = new Date();
      const fileName = `Riwayat_Aktivitas_${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}.xlsx`;
      XLSX.writeFile(wb, fileName);
    } catch (err) {
      console.error('Export error:', err);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>receipt_long</span> Riwayat Aktivitas
          </h1>
        </div>
        {/* Tombol Ekspor — hanya untuk non-operator */}
        {!hasRole('operator') && (
        <button
          onClick={handleExportExcel}
          disabled={pagination.total === 0}
          className="btn"
          style={{
            display: 'flex', alignItems: 'center', gap: '7px',
            border: '1.5px solid var(--primary)', color: 'var(--primary)', background: 'transparent',
            fontWeight: '600', padding: '8px 14px', borderRadius: '8px', cursor: pagination.total === 0 ? 'not-allowed' : 'pointer',
            fontSize: '14px', opacity: pagination.total === 0 ? 0.5 : 1, transition: 'opacity 0.15s',
            whiteSpace: 'nowrap'
          }}
          title="Ekspor semua hasil filter ke Excel (maks 2000 baris)"
        >
          <FileDown size={15} /> Ekspor Excel
        </button>
        )}
      </div>

      <div className="card">
        {/* ── Filter bar ── */}
        <div className="filter-bar">
          <div className="filter-bar-row">
            {/* Search */}
            <div className="search-input-wrap">
              <Search size={16} />
              <input
                type="text" className="form-control"
                placeholder="Cari pengguna / keterangan..."
                value={search}
                onChange={e => setFilter(() => setSearch(e.target.value))}
              />
            </div>
            
            <div className="filter-actions" style={{ display: 'flex', flexWrap: 'wrap', width: '100%', gap: '16px' }}>
              <div style={{ display: 'flex', gap: '10px', flex: 1, minWidth: '200px' }}>
                {/* Filter Tabel */}
                <select
                  className="form-control"
                  value={filterTabel}
                  onChange={e => setFilter(() => setFilterTabel(e.target.value))}
                  style={{ flex: 1, minWidth: 0, height: '42px', fontSize: '14px' }}
                >
                  <option value="">Semua Modul</option>
                  <option value="aset_individual">Aset Satuan</option>
                  <option value="aset_bulk">Aset Massal</option>
                  <option value="peminjaman">Peminjaman</option>
                  <option value="booking_aset">Booking</option>
                  <option value="disposal">Pelepasan Aset</option>
                  <option value="users">Users</option>
                  <option value="kategori_aset">Kategori</option>
                  <option value="lokasi">Lokasi</option>
                  <option value="opsi_dropdown">Opsi Dropdown</option>
                  <option value="hak_persetujuan">Hak Persetujuan</option>
                </select>

                {/* Filter Aksi */}
                <select
                  className="form-control"
                  value={filterAksi}
                  onChange={e => setFilter(() => setFilterAksi(e.target.value))}
                  style={{ flex: 1, minWidth: 0, height: '42px', fontSize: '14px' }}
                >
                  <option value="">Semua Aksi</option>
                  <option value="create">Create</option>
                  <option value="update">Update</option>
                  <option value="delete">Delete</option>
                  <option value="status_change">Status Change</option>
                  <option value="login">Login</option>
                  <option value="logout">Logout</option>
                </select>
              </div>

              {/* Date range */}
              <div className="date-filter-group" style={{ 
                display: 'flex', alignItems: 'center', height: '42px', 
                background: 'var(--surface-container-lowest)', 
                border: '1.5px solid var(--outline-variant)', 
                borderRadius: '8px', overflow: 'hidden', flex: 1, minWidth: '240px'
              }}>
                <input type="date" value={startDate} onChange={e => setFilter(() => setStartDate(e.target.value))}
                  style={{ flex: 1, border: 'none', background: 'transparent', padding: '0 12px', height: '100%', fontSize: '14px', color: 'var(--on-surface)', outline: 'none', minWidth: 0 }} title="Dari Tanggal" />
                <div style={{ width: '1.5px', height: '24px', background: 'var(--outline-variant)' }}></div>
                <input type="date" value={endDate} onChange={e => setFilter(() => setEndDate(e.target.value))} 
                  style={{ flex: 1, border: 'none', background: 'transparent', padding: '0 12px', height: '100%', fontSize: '14px', color: 'var(--on-surface)', outline: 'none', minWidth: 0 }} title="Sampai Tanggal" />
              </div>
            </div>
          </div>
        </div>

        {/* ── Tabel ── */}
        {loading ? (
          <div className="loading-spinner"><div className="spinner" /></div>
        ) : (
          <div className="asset-table-view data-table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ whiteSpace: 'nowrap' }}>Waktu</th>
                  <th>Pengguna</th>
                  <th>Aksi</th>
                  <th>Modul</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr><td colSpan={6} className="empty-state"><p>Tidak ada log yang ditemukan.</p></td></tr>
                ) : logs.map(l => (
                  <tr key={l.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '13px', color: 'var(--text-secondary)' }}>
                      {fmtDT(l.created_at)}
                    </td>
                    <td>
                      <span style={{ fontWeight: '600', fontSize: '14px' }}>{l.nama_lengkap || '—'}</span>
                    </td>
                    <td>
                      <AksiPill aksi={l.aksi} />
                    </td>
                    <td>
                      <ModulLabel tabel={l.tabel_terkait} />
                    </td>
                    <td style={{ fontSize: '13px', maxWidth: '340px', color: 'var(--text-primary)', lineHeight: '1.5' }}>
                      {l.keterangan || '—'}
                      {l.record_id && (
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginLeft: '6px', opacity: 0.7 }}>
                          [Ref ID: {l.record_id}]
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── MOBILE CARD VIEW ── */}
        {!loading && (
          <div className="asset-card-view">
            {logs.length === 0 ? (
              <div className="empty-state"><p>Tidak ada log yang ditemukan.</p></div>
            ) : logs.map(l => (
              <div key={`mc-log-${l.id}`} className="mc-card" style={{ padding: '12px 4px' }}>
                <div className="mc-card-header" style={{ marginBottom: '6px' }}>
                  <div className="mc-card-title-wrap" style={{ flexDirection: 'column', gap: '2px' }}>
                    <span className="mc-card-title">{l.nama_lengkap || '—'}</span>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{fmtDT(l.created_at)}</span>
                  </div>
                  <AksiPill aksi={l.aksi} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ fontSize: '12px' }}>
                    <ModulLabel tabel={l.tabel_terkait} />
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-primary)', lineHeight: '1.4' }}>
                    {l.keterangan || '—'}
                    {l.record_id && (
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginLeft: '6px', opacity: 0.7 }}>
                        [Ref ID: {l.record_id}]
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Pagination ── */}
        {pagination.totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '16px', flexWrap: 'wrap', gap: '12px' }}>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Halaman <strong>{pagination.page}</strong> dari <strong>{pagination.totalPages}</strong>
              &nbsp;·&nbsp; Total <strong>{pagination.total}</strong> log
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                className="btn btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--surface-container-high)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} /> Sebelumnya
              </button>

              {/* Page number buttons (show window of 5) */}
              {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === pagination.totalPages || Math.abs(p - page) <= 2)
                .reduce((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) acc.push('...');
                  acc.push(p);
                  return acc;
                }, [])
                .map((p, i) =>
                  p === '...' ? (
                    <span key={`ellipsis-${i}`} style={{ padding: '0 4px', alignSelf: 'center', color: 'var(--text-secondary)' }}>…</span>
                  ) : (
                    <button
                      key={p}
                      className="btn btn-sm"
                      onClick={() => setPage(p)}
                      style={{
                        minWidth: '36px',
                        background: page === p ? 'var(--primary)' : 'var(--surface-container-high)',
                        color: page === p ? '#fff' : 'var(--text-primary)',
                        border: page === p ? 'none' : '1px solid var(--border-color)',
                        fontWeight: page === p ? '700' : '400',
                      }}
                    >
                      {p}
                    </button>
                  )
                )
              }

              <button
                className="btn btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--surface-container-high)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                disabled={page >= pagination.totalPages}
                onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
              >
                Berikutnya <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
