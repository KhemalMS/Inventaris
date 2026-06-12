import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLocation } from 'react-router-dom';
import { useToast } from '../contexts/ToastContext';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import Badge from '../components/common/Badge';
import FotoViewer from '../components/common/FotoViewer';
import PhotoUploadInput from '../components/common/PhotoUploadInput';
import { Plus, Wrench, Check, CheckCircle, X, XCircle, Clock, AlertTriangle, Search, Eye, FileDown, Package, User, Camera } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';
import * as XLSX from 'xlsx';

// ── Status badge helper ────────────────────────────────────────────────────────
const statusConfig = {
  antrian:                 { label: 'Antrian',               kode: 'pending',    icon: Clock },
  dalam_proses:            { label: 'Dalam Proses',           kode: 'warning',    icon: Wrench },
  selesai:                 { label: 'Selesai',                kode: 'success',    icon: CheckCircle },
  tidak_dapat_diperbaiki:  { label: 'Tidak Dapat Diperbaiki', kode: 'error',      icon: XCircle },
};

export default function RepairPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin_gudang', 'super_admin');
  const location = useLocation();

  const [repairs, setRepairs] = useState([]);
  const [brokenAssets, setBrokenAssets] = useState([]);
  const [kondisiOptions, setKondisiOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const { showToast } = useToast();
  const [modalError, setModalError] = useState('');
  
  // Tab State (hanya individual karena repair bulk dihapus)
  const [activeTab] = useState('individual');

  // Bulk states (tidak digunakan, hanya untuk kompatibilitas)
  const [bulkRepairs] = useState([]);
  const [bulkDrafts] = useState([]);
  const [bulkGlobalCounts] = useState({});


  // Modal states
  const [createModal, setCreateModal] = useState(false);
  const [processModal, setProcessModal] = useState(null);
  const [completeModal, setCompleteModal] = useState(null);
  const [detailModal, setDetailModal] = useState(null); // tiket yang sedang dilihat detailnya
  const [irreparableModal, setIrreparableModal] = useState(null); // tiket yang akan ditandai rusak

  // Forms
  const [createForm, setCreateForm] = useState({
    aset_individual_id: '', deskripsi_kerusakan: '',
    jenis_perbaikan: 'internal', nama_vendor: '', kontak_vendor: '', estimasi_biaya: '', prioritas: 'normal'
  });
  const [completeForm, setCompleteForm] = useState({ kondisi_sesudah_id: '', catatan_hasil: '', biaya_aktual: '' });
  const [irreparableForm, setIrreparableForm] = useState({ catatan_hasil: '' });
  const [fotoKerusakan, setFotoKerusakan] = useState(null); // foto bukti kerusakan
  const [fotoHasil, setFotoHasil] = useState(null);         // foto bukti selesai perbaikan

  // Unticketed broken assets (UI-injected draft rows)
  const [unticketedAssets, setUnticketedAssets] = useState([]);
  // All-time global counts (never affected by filter)
  const [globalCounts, setGlobalCounts] = useState({});

  useEffect(() => { loadData(); }, []);

  // Auto-open dari navigasi beranda
  useEffect(() => {
    if (location.state?.openDetail && !loading) {
      const item = location.state.openDetail;
      const found = repairs.find(r => String(r.id) === String(item.id));
      setDetailModal(found || item);
      window.history.replaceState({}, '');
    }
  }, [location.state, loading, repairs]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [repairsRes, assetsRes, kondisiRes] = await Promise.all([
        api.get('/repairs'),
        api.get('/assets/individual'),
        api.get('/config/dropdown/kondisi_aset'),
      ]);
      const allRepairs = repairsRes.data.data;
      setRepairs(allRepairs);

      const gc = allRepairs.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {});
      setGlobalCounts(gc);

      const allAssets = assetsRes.data.data;
      const broken = allAssets.filter(a => (a.kondisi_kode || '').toLowerCase().includes('rusak'));
      setBrokenAssets(broken);

      const activeRepairAssetIds = new Set(
        allRepairs.filter(r => ['antrian', 'dalam_proses'].includes(r.status)).map(r => r.aset_individual_id)
      );
      setUnticketedAssets(broken.filter(a => !activeRepairAssetIds.has(a.id)));

      setKondisiOptions(kondisiRes.data.data.filter(k =>
        k.kode && (k.kode.includes('tersedia') || k.kode.includes('baik'))
      ));
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const showMsg = (type, text) => showToast(type, text);

  const clearModalError = () => setModalError('');

  const handleCreate = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      if (!createForm.aset_individual_id) { setModalError('Pilih aset yang rusak terlebih dahulu.'); return; }
      if (!createForm.deskripsi_kerusakan?.trim()) { setModalError('Deskripsi kerusakan wajib diisi.'); return; }
      if (!fotoKerusakan) { setModalError('Foto kerusakan wajib diunggah sebagai bukti.'); return; }
      const finalDeskripsi = createForm.prioritas === 'urgent' 
        ? `[URGENT] ${createForm.deskripsi_kerusakan}`
        : createForm.deskripsi_kerusakan;
      const fd = new FormData();
      Object.entries({ ...createForm, deskripsi_kerusakan: finalDeskripsi }).forEach(([k, v]) => { if (k !== 'prioritas' && v !== '') fd.append(k, v); });
      fd.append('foto_kerusakan', fotoKerusakan);
      await api.post('/repairs', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Tiket perbaikan berhasil dibuat.');
      setCreateModal(false);
      setCreateForm({ aset_individual_id: '', deskripsi_kerusakan: '', jenis_perbaikan: 'internal', nama_vendor: '', kontak_vendor: '', estimasi_biaya: '', prioritas: 'normal' });
      setFotoKerusakan(null);
      loadData();
    } catch (err) { setModalError(err.response?.data?.error || 'Gagal membuat tiket.'); }
  };

  const handleProcess = async () => {
    setModalError('');
    try {
      await api.put(`/repairs/${processModal.id}/process`, {});
      showMsg('success', 'Status diperbarui: Dalam Proses.');
      setProcessModal(null);
      loadData();
    } catch (err) { setModalError(err.response?.data?.error || 'Gagal memproses tiket.'); }
  };

  const handleComplete = async () => {
    setModalError('');
    try {
      if (!completeForm.kondisi_sesudah_id) { setModalError('Pilih kondisi aset setelah perbaikan.'); return; }
      if (!completeForm.catatan_hasil?.trim()) { setModalError('Catatan hasil perbaikan wajib diisi.'); return; }
      if (!fotoHasil) { setModalError('Foto hasil perbaikan wajib diunggah sebagai bukti.'); return; }
      const fd = new FormData();
      Object.entries(completeForm).forEach(([k, v]) => { if (v !== '') fd.append(k, v); });
      fd.append('foto_hasil', fotoHasil);
      await api.put(`/repairs/${completeModal.id}/complete`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Perbaikan selesai. Aset kembali ke gudang!');
      setCompleteModal(null);
      setCompleteForm({ kondisi_sesudah_id: '', catatan_hasil: '', biaya_aktual: '' });
      setFotoHasil(null);
      loadData();
    } catch (err) { setModalError(err.response?.data?.error || 'Gagal menyelesaikan tiket.'); }
  };

  const handleIrreparable = async () => {
    setModalError('');
    try {
      if (!irreparableForm.catatan_hasil?.trim()) { setModalError('Alasan kegagalan wajib diisi.'); return; }
      await api.put(`/repairs/${irreparableModal.id}/irreparable`, irreparableForm);
      showMsg('success', 'Aset ditandai tidak dapat diperbaiki. Lanjutkan ke Pelepasan Aset.');
      setIrreparableModal(null);
      setIrreparableForm({ catatan_hasil: '' });
      loadData();
    } catch (err) { setModalError(err.response?.data?.error || 'Gagal mengubah status aset.'); }
  };

  // Update foto repair (admin only)
  const handleUpdateFotoRepair = async (file, repairId, field) => {
    try {
      const fd = new FormData();
      fd.append(field, file);
      const endpoint = field === 'foto_kerusakan'
        ? `/repairs/${repairId}/foto-kerusakan`
        : `/repairs/${repairId}/foto-hasil`;
      const res = await api.put(endpoint, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      // Update local state immediately
      setRepairs(prev => prev.map(r => r.id === repairId ? { ...r, [field]: res.data[field] } : r));
      if (detailModal?.id === repairId) setDetailModal(prev => ({ ...prev, [field]: res.data[field] }));
      showMsg('success', 'Foto berhasil diganti.');
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal mengganti foto.');
    }
  };


  const formatCurrency = (val) => val ? `Rp ${parseInt(val).toLocaleString('id-ID')}` : '-';
  const formatDate = (val) => val ? new Date(val).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

  const statusFilters = [
    { value: '', label: 'Semua' },
    { value: 'antrian', label: 'Menunggu Tindakan' },
    { value: 'dalam_proses', label: 'Sedang Diperbaiki' },
    { value: 'selesai', label: 'Berhasil Diperbaiki' },
    { value: 'tidak_dapat_diperbaiki', label: 'Gagal / Afkir' },
  ];

  // Unticketed broken assets shown only under 'antrian' or 'semua' filter
  const draftRows = unticketedAssets.map(a => ({
    _isDraft: true,
    id: `draft-${a.id}`,
    aset_individual_id: a.id,
    nama_aset: a.nama_aset,
    serial_number: a.serial_number,
    kode_aset: a.kode_aset,
    kondisi_kode: a.kondisi_kode,
    deskripsi_kerusakan: `Kondisi: ${a.kondisi_nilai || a.kondisi_kode} — Belum ada tiket perbaikan`,
    status: 'antrian',
  }));

  // Merge real + draft rows, sort, then apply filter + search
  const allRows = [
    ...repairs,
    ...((filterStatus === '' || filterStatus === 'antrian') ? draftRows : []),
  ].sort((a, b) => {
    const statusOrder = {
      _draft: 0,
      antrian: 1,
      dalam_proses: 2,
      selesai: 3,
      tidak_dapat_diperbaiki: 4
    };
    const orderA = a._isDraft ? statusOrder._draft : (statusOrder[a.status] ?? 99);
    const orderB = b._isDraft ? statusOrder._draft : (statusOrder[b.status] ?? 99);
    
    if (orderA !== orderB) return orderA - orderB;
    // Secondary sort by date descending
    const dateA = new Date(a.created_at || a.tanggal_masuk_servis || 0);
    const dateB = new Date(b.created_at || b.tanggal_masuk_servis || 0);
    return dateB - dateA;
  });

  const filteredRepairs = allRows.filter(r => {
    const statusMatch = !filterStatus || r.status === filterStatus;
    if (!statusMatch) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (r.kode_perbaikan || '').toLowerCase().includes(q) ||
           (r.nama_aset || '').toLowerCase().includes(q) ||
           (r.nama_operator || '').toLowerCase().includes(q);
    });


  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  // ── Ekspor Excel (respect active filters) ──
  const handleExportExcel = () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const fileName = `Laporan_Perbaikan_Aset_${dd}-${mm}-${yyyy}.xlsx`;

    // Hanya ekspor data real (bukan draft row), sesuai filter aktif
    const exportRows = filteredRepairs
      .filter(r => !r._isDraft)
      .map(r => ({
        'Kode Tiket':            r.kode_perbaikan || '-',
        'Nama Aset':             r.nama_aset || '-',
        'Nomor Seri (SN)':       r.serial_number || '-',
        'Deskripsi Kerusakan':   r.deskripsi_kerusakan || '-',
        'Jenis Perbaikan':       r.jenis_perbaikan === 'vendor' ? 'Vendor Eksternal' : 'Internal',
        'Nama Vendor / Teknisi': r.nama_vendor || r.nama_operator || '-',
        'Kontak Vendor':         r.kontak_vendor || '-',
        'Estimasi Biaya (Rp)':   r.estimasi_biaya ? Number(r.estimasi_biaya) : 0,
        'Biaya Aktual (Rp)':     r.biaya_aktual ? Number(r.biaya_aktual) : 0,
        'Tanggal Pengajuan':     r.tanggal_masuk ? new Date(r.tanggal_masuk).toLocaleDateString('id-ID') : '-',
        'Tanggal Selesai':       r.tanggal_selesai ? new Date(r.tanggal_selesai).toLocaleDateString('id-ID') : '-',
        'Status Akhir':          statusConfig[r.status]?.label || r.status || '-',
        'Catatan Hasil':         r.catatan_hasil || '-',
      }));

    if (exportRows.length === 0) {
      showMsg('error', 'Tidak ada data perbaikan untuk diekspor dengan filter saat ini.');
      return;
    }

    const ws = XLSX.utils.json_to_sheet(exportRows);
    ws['!cols'] = [
      { wch: 16 }, { wch: 26 }, { wch: 20 }, { wch: 40 }, { wch: 18 },
      { wch: 24 }, { wch: 18 }, { wch: 20 }, { wch: 20 }, { wch: 18 },
      { wch: 18 }, { wch: 24 }, { wch: 35 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Perbaikan Aset');
    XLSX.writeFile(wb, fileName);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>build</span> Manajemen Perbaikan Aset
          </h2>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {/* Ekspor Excel — hanya untuk non-operator */}
          {!hasRole('operator') && (
          <button
            className="btn"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1.5px solid var(--primary)', color: 'var(--primary)', background: 'transparent', fontWeight: '600', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px' }}
            onClick={handleExportExcel}
            title={`Ekspor ${filteredRepairs.filter(r => !r._isDraft).length} data perbaikan ke Excel`}
          >
            <FileDown size={16} /> <span className="hide-on-mobile">Ekspor Excel</span>
          </button>
          )}
          {/* Buat Tiket — muncul sesuai tab aktif */}
          {canManage && (
            <button
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', fontSize: '14px' }}
              onClick={() => {
                setModalError('');
                setCreateForm({ aset_individual_id: '', deskripsi_kerusakan: '', jenis_perbaikan: 'internal', nama_vendor: '', kontak_vendor: '', estimasi_biaya: '', prioritas: 'normal' });
                setCreateModal(true);
              }}
            >
              <Plus size={16} /> <span className="hide-on-mobile">Buat Tiket</span>
            </button>
          )}
        </div>
      </div>



      {/* Summary Cards */}
      <div className="stats-grid repair-stat-grid">
        {[
          { status: 'antrian',                label: 'Menunggu',        color: '#d97706', bg: 'rgba(217,119,6,0.08)',  extra: unticketedAssets.length },
          { status: 'dalam_proses',           label: 'Sedang Proses',   color: '#006763', bg: 'rgba(0,103,99,0.08)',   extra: 0 },
          { status: 'selesai',                label: 'Berhasil',        color: '#059669', bg: 'rgba(5,150,105,0.08)',  extra: 0 },
          { status: 'tidak_dapat_diperbaiki', label: 'Gagal / Afkir',   color: '#dc2626', bg: 'rgba(220,38,38,0.08)',  extra: 0 },
        ].map((s) => (
          <div key={s.status} style={{
            background: s.bg, borderRadius: 12, padding: '14px 18px',
            border: `1px solid ${s.color}22`, display: 'flex', alignItems: 'center', gap: 12
          }}>
            <div>
              <div style={{ fontSize: 28, fontWeight: 800, color: s.color, lineHeight: 1 }}>
                {(globalCounts[s.status] || 0) + s.extra}
              </div>
              <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 3, fontWeight: 500 }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Level 3: Search + Filter Pills ── */}
      <div className="filter-bar-row" style={{ marginBottom: '16px' }}>
        {/* Search — flex item */}
        <div className="search-input-wrap">
          <Search size={18} />
          <input type="text" className="form-control" placeholder="Cari kode tiket, nama aset, atau teknisi..."
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {/* Filter Pills */}
        <div className="filter-pills filter-pills-wrap">
          {statusFilters.map(f => (
            <button key={f.value} onClick={() => setFilterStatus(f.value)}
              className={`filter-pill-btn ${filterStatus === f.value ? 'active' : ''} ${f.value === '' ? 'filter-pill-wide' : ''}`}>
              {f.label}
            </button>
          ))}
        </div>
      </div>



      {/* Main Table */}
      <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>KODE TIKET</th>
              <th>NAMA ASET</th>
              <th>KERUSAKAN</th>
              <th>TANGGAL</th>
              <th>STATUS</th>
              <th>AKSI</th>
            </tr>
          </thead>
          <tbody>
            {filteredRepairs.length === 0 ? (
              <tr><td colSpan={6} className="empty-state"><p>Belum ada tiket perbaikan aktif.</p></td></tr>
            ) : filteredRepairs.map(r => {
              const cfg = statusConfig[r.status] || {};

              // ── DRAFT ROW (Unticketed broken/empty asset) ──
              if (r._isDraft) {
                return (
                  <tr key={r.id} style={{ background: 'rgba(180,83,9,0.04)', borderLeft: '3px solid #b45309' }}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontSize: '13px', color: '#b45309', fontWeight: '700', background: 'rgba(180,83,9,0.1)', padding: '2px 8px', borderRadius: '4px' }}>
                        DRAFT
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: '600', fontSize: '14px' }}>{r.nama_aset}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>SN: {r.serial_number || r.kode_aset || '—'}</div>
                    </td>
                    <td style={{ maxWidth: '220px' }}>
                      <div style={{ fontSize: '13px', color: '#b45309', fontStyle: 'italic', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r.deskripsi_kerusakan}
                      </div>
                    </td>
                    <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>—</td>
                    <td>
                      <Badge kode="pending" label="Menunggu Tiket" />
                    </td>
                    <td>
                      {canManage && (
                        <button className="btn btn-sm btn-action-primary tooltip" data-tooltip="Buat tiket untuk aset ini"
                          onClick={() => {
                            setModalError('');
                            setCreateForm(prev => ({ ...prev, aset_individual_id: String(r.aset_individual_id) }));
                            setCreateModal(true);
                          }}>
                          <Plus size={13} /> Buat Tiket
                        </button>
                      )}
                    </td>
                  </tr>
                );
              }

              // ── NORMAL REPAIR ROW ──
              return (
                <tr key={r.id}>
                  <td>
                    <strong style={{ fontFamily: 'monospace', fontSize: '14px', color: 'var(--primary)' }}>{r.kode_perbaikan}</strong>
                  </td>
                  <td>
                    <div style={{ fontWeight: '600', fontSize: '14px' }}>{r.nama_aset}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>SN: {r.serial_number || '—'}</div>
                  </td>
                  <td style={{ maxWidth: '220px' }}>
                    <div style={{ fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {r.deskripsi_kerusakan?.startsWith('[URGENT] ') && (
                        <span style={{ background: '#ef4444', color: 'white', fontSize: '10px', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold', flexShrink: 0 }}>URGENT</span>
                      )}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r.deskripsi_kerusakan?.startsWith('[URGENT] ') ? r.deskripsi_kerusakan.replace('[URGENT] ', '') : r.deskripsi_kerusakan}
                      </span>
                    </div>
                  </td>
                  <td style={{ fontSize: '13px' }}>
                    {formatDate(r.tanggal_masuk_servis)}
                    {r.tanggal_selesai_servis && <><br /><span style={{ color: 'var(--text-secondary)' }}>s/d {formatDate(r.tanggal_selesai_servis)}</span></>}
                    <br/><span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>Oleh: {r.nama_operator || 'Sistem'}</span>
                  </td>
                  <td><Badge kode={r.status} label={cfg.label || r.status} /></td>
                  <td>
                    <div className="btn-group" style={{ flexWrap: 'wrap', gap: '4px' }}>
                      <button className="btn btn-sm btn-action-view tooltip" data-tooltip="Detail Perbaikan"
                        onClick={() => setDetailModal(r)}>
                        <Eye size={14} />
                      </button>
                      {canManage && r.status === 'antrian' && (
                        <button className="btn btn-sm btn-action-primary tooltip" data-tooltip="Mulai Proses" onClick={() => activeTab === 'individual' ? setProcessModal(r) : setBulkProcessModal(r)}>
                          <Wrench size={13} />
                        </button>
                      )}
                      {canManage && ['antrian', 'dalam_proses'].includes(r.status) && (
                        <>
                          <button className="btn btn-sm btn-action-success tooltip" data-tooltip="Tandai Selesai" onClick={() => activeTab === 'individual' ? setCompleteModal(r) : setBulkCompleteModal(r)}>
                            <Check size={13} />
                          </button>
                          {activeTab === 'individual' && (
                            <button className="btn btn-sm btn-action-delete tooltip" data-tooltip="Tidak Dapat Diperbaiki" onClick={() => setIrreparableModal(r)}>
                              <X size={13} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── MOBILE CARD VIEW ── */}
      <div className="asset-card-view">
        {filteredRepairs.length === 0 ? (
          <div className="empty-state">
            <Wrench size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
            <h3>Tidak ada tiket perbaikan</h3>
            <p>Aset yang dilaporkan rusak akan muncul di sini untuk dikelola perbaikannya.</p>
          </div>
        ) : (
          <>
            {filteredRepairs.map(r => {
              // ── DRAFT CARD (Unticketed broken asset) ──
              if (r._isDraft) {
                return (
                  <div key={r.id} className="mc-card" style={{ background: 'rgba(245,158,11,0.04)', borderLeft: '3px solid var(--icon-warning)' }}>
                    <div className="mc-card-header">
                      <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                        <span className="mc-card-title">{r.nama_aset}</span>
                      </div>
                      {canManage && (
                        <KebabMenu actions={[
                          { label: 'Buat Tiket', icon: <Plus size={13} />, variant: 'primary', onClick: () => { setModalError(''); setCreateForm(prev => ({ ...prev, aset_individual_id: String(r.aset_individual_id) })); setCreateModal(true); } },
                        ]} />
                      )}
                    </div>
                    <div className="mc-card-meta">
                      <span>SN: {r.serial_number || '—'}</span>
                      <span style={{ fontStyle: 'italic', color: '#d97706' }}>Belum ada tiket</span>
                    </div>
                    <div className="mc-card-footer">
                      <span style={{ fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '250px' }}>{r.deskripsi_kerusakan || 'Aset dilaporkan rusak'}</span>
                    </div>
                  </div>
                );
              }

              // ── NORMAL REPAIR CARD ──
              const cfg = statusConfig[r.status] || {};
              const StatusIcon = cfg.icon || Clock;
              return (
                <div key={`mc-repair-${r.id}`} className="mc-card">
                  <div className="mc-card-header">
                    <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <span className="mc-card-title">{r.nama_aset}</span>
                        <span style={{ fontSize: '11px', color: 'var(--primary)', fontWeight: '600', fontFamily: 'monospace' }}>{r.kode_perbaikan}</span>
                      </div>
                    </div>
                    <KebabMenu actions={[
                      { label: 'Lihat Detail', icon: <Eye size={14} />, variant: 'view', onClick: () => setDetailModal(r) },
                      { label: 'Mulai Proses', icon: <Wrench size={14} />, variant: 'primary', show: canManage && r.status === 'antrian', onClick: () => { setModalError(''); setProcessModal(r); } },
                      { label: 'Selesai', icon: <Check size={14} />, variant: 'success', show: canManage && ['antrian', 'dalam_proses'].includes(r.status), onClick: () => { setModalError(''); setCompleteModal(r); } },
                      { label: 'Tidak Bisa Diperbaiki', icon: <X size={14} />, variant: 'delete', show: canManage && ['antrian', 'dalam_proses'].includes(r.status), onClick: () => { setModalError(''); setIrreparableModal(r); } },
                    ]} />
                  </div>
                  <div className="mc-card-meta">
                    <span>SN: {r.serial_number || '—'}</span>
                    <div style={{ textAlign: 'right' }}>
                      <span>{formatDate(r.tanggal_masuk_servis)}</span><br/>
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Oleh: {r.nama_operator || 'Sistem'}</span>
                    </div>
                  </div>
                  <div className="mc-card-footer">
                    <Badge kode={r.status} label={cfg.label || r.status} />
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '140px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {r.deskripsi_kerusakan?.startsWith('[URGENT] ') && <span style={{ color: '#ef4444', fontWeight: 'bold' }}>[URGENT]</span>}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r.deskripsi_kerusakan?.startsWith('[URGENT] ') ? r.deskripsi_kerusakan.replace('[URGENT] ', '') : r.deskripsi_kerusakan}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* ── Modal: Buat Tiket Perbaikan ── */}
      <Modal isOpen={createModal} onClose={() => { setCreateModal(false); clearModalError(); }} title="Buat Tiket Perbaikan Baru" size="lg" errorMsg={modalError}
        footer={<><button className="btn btn-secondary" onClick={() => { setCreateModal(false); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleCreate}>Daftarkan Perbaikan</button></>}>

        <div className="form-group">
          <label className="form-label">Pilih Aset Rusak *</label>
          <select className="form-control" value={createForm.aset_individual_id} onChange={e => setCreateForm({ ...createForm, aset_individual_id: e.target.value })} required>
            <option value="">-- Pilih Aset --</option>
            {brokenAssets.map(a => (
              <option key={a.id} value={a.id}>{a.nama_aset} (SN: {a.serial_number || '—'})</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Deskripsi Kerusakan *</label>
          <textarea className="form-control" rows="3" value={createForm.deskripsi_kerusakan}
            onChange={e => setCreateForm({ ...createForm, deskripsi_kerusakan: e.target.value })}
            placeholder="Jelaskan gejala/kerusakan secara detail..." required />
        </div>
        <div className="form-group">
          <label className="form-label">Prioritas Perbaikan *</label>
          <div style={{ display: 'flex', gap: '20px', marginTop: '8px' }}>
            {[['normal', 'Normal'], ['urgent', 'Urgent / Mendesak']].map(([val, lbl]) => (
              <label key={val} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input type="radio" name="prioritas" value={val} checked={createForm.prioritas === val}
                  onChange={() => setCreateForm({ ...createForm, prioritas: val })} />
                {lbl}
              </label>
            ))}
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Jenis Perbaikan *</label>
          <div style={{ display: 'flex', gap: '20px', marginTop: '8px' }}>
            {[['internal', '🔧 Internal (Tim Gudang)'], ['eksternal', '🏢 Eksternal (Vendor/Rekanan)']].map(([val, lbl]) => (
              <label key={val} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input type="radio" name="jenis_perbaikan" value={val} checked={createForm.jenis_perbaikan === val}
                  onChange={() => setCreateForm({ ...createForm, jenis_perbaikan: val })} />
                {lbl}
              </label>
            ))}
          </div>
        </div>
        {createForm.jenis_perbaikan === 'eksternal' && (
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Nama Vendor / Rekanan</label>
              <input type="text" className="form-control" value={createForm.nama_vendor}
                onChange={e => setCreateForm({ ...createForm, nama_vendor: e.target.value })} placeholder="PT. Service Elektronik..." />
            </div>
            <div className="form-group">
              <label className="form-label">Nomor Handphone Vendor</label>
              <input type="text" className="form-control" value={createForm.kontak_vendor}
                onChange={e => setCreateForm({ ...createForm, kontak_vendor: e.target.value.replace(/\D/g, '') })} placeholder="Contoh: 0812..." />
            </div>
          </div>
        )}
        <div className="form-group">
          <label className="form-label">Estimasi Biaya (Rp)</label>
          <input type="number" className="form-control" value={createForm.estimasi_biaya}
            onChange={e => setCreateForm({ ...createForm, estimasi_biaya: e.target.value })} placeholder="Opsional" />
        </div>
        <div className="form-group">
          <PhotoUploadInput
            label="Foto Kerusakan"
            required
            value={fotoKerusakan}
            onChange={setFotoKerusakan}
          />
        </div>
      </Modal>

      {/* ── Modal: Update Status ke DALAM PROSES ── */}
      <Modal isOpen={!!processModal} onClose={() => { setProcessModal(null); clearModalError(); }} title="Proses Perbaikan" errorMsg={modalError}
        footer={<><button className="btn btn-secondary" onClick={() => { setProcessModal(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleProcess}>Ya, Mulai Proses</button></>}>
        <div className="alert alert-info">
          Aset: <strong>{processModal?.nama_aset}</strong><br />
          Kerusakan: {processModal?.deskripsi_kerusakan}
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '16px' }}>
          Mengklik "Konfirmasi Proses" akan mengubah status tiket ini dari <strong>Antrian</strong> menjadi <strong>Dalam Proses</strong>.
        </p>
      </Modal>

      {/* ── Modal: Selesaikan Perbaikan ── */}
      <Modal isOpen={!!completeModal} onClose={() => { setCompleteModal(null); clearModalError(); }} title={`Selesaikan Perbaikan: ${completeModal?.kode_perbaikan}`} size="lg" errorMsg={modalError}
        footer={<><button className="btn btn-secondary" onClick={() => { setCompleteModal(null); clearModalError(); }}>Batal</button><button className="btn btn-success" style={{ background: '#10b981', color: '#fff' }} onClick={handleComplete}>✓ Selesai & Kembalikan ke Gudang</button></>}>
        <div className="alert alert-info" style={{ marginBottom: '16px' }}>
          Aset <strong>{completeModal?.nama_aset}</strong> akan dikembalikan ke inventaris aktif dengan kondisi baru yang Anda pilih.
        </div>
        <div className="form-group">
          <label className="form-label">Kondisi Aset Setelah Perbaikan *</label>
          <select className="form-control" value={completeForm.kondisi_sesudah_id}
            onChange={e => setCompleteForm({ ...completeForm, kondisi_sesudah_id: e.target.value })} required>
            <option value="">-- Pilih Kondisi --</option>
            {kondisiOptions.map(k => <option key={k.id} value={k.id}>{k.nilai}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Biaya Aktual Perbaikan (Rp)</label>
          <input type="number" className="form-control" value={completeForm.biaya_aktual}
            onChange={e => setCompleteForm({ ...completeForm, biaya_aktual: e.target.value })} placeholder="Opsional" />
        </div>
        <div className="form-group">
          <label className="form-label">Catatan Hasil Perbaikan</label>
          <textarea className="form-control" rows="3" value={completeForm.catatan_hasil}
            onChange={e => setCompleteForm({ ...completeForm, catatan_hasil: e.target.value })}
            placeholder="Komponen yang diganti, kondisi saat ini, dll..." />
        </div>
        <div className="form-group">
          <PhotoUploadInput
            label="Foto Hasil Perbaikan"
            required
            value={fotoHasil}
            onChange={setFotoHasil}
          />
        </div>
      </Modal>

      {/* ── Modal: Tidak Dapat Diperbaiki (Afkir) ── */}
      <Modal isOpen={!!irreparableModal} onClose={() => { setIrreparableModal(null); clearModalError(); }} title="⚠ Tandai: Tidak Dapat Diperbaiki" errorMsg={modalError}
        footer={<><button className="btn btn-secondary" onClick={() => { setIrreparableModal(null); clearModalError(); }}>Batal</button><button className="btn btn-danger" onClick={handleIrreparable}>Konfirmasi Tidak Bisa Diperbaiki</button></>}>
        <div className="alert alert-warning" style={{ marginBottom: '16px' }}>
          Aset <strong>{irreparableModal?.nama_aset}</strong> akan ditandai sebagai <strong>Tidak Dapat Diperbaiki</strong>.<br />
          Status aset akan tetap "Rusak" dan siap untuk diajukan ke proses <strong>Pelepasan Aset / Pemusnahan</strong>.
        </div>
        <div className="form-group">
          <label className="form-label">Catatan / Alasan *</label>
          <textarea className="form-control" rows="3" value={irreparableForm.catatan_hasil}
            onChange={e => setIrreparableForm({ catatan_hasil: e.target.value })}
            placeholder="Komponen tidak tersedia di pasaran, kerusakan terlalu parah, dll..." />
        </div>
      </Modal>

      {/* ── Modal: Detail Perbaikan ── */}
      <Modal isOpen={!!detailModal} onClose={() => setDetailModal(null)} title="Detail Tiket Perbaikan" size="lg" footer={<button className="btn btn-secondary" onClick={() => setDetailModal(null)}>Tutup</button>}>
        {detailModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* INFORMASI TIKET */}
            <div style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Wrench size={18} /> Informasi Perbaikan
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '12px', fontSize: '14px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Kode Tiket</span><strong style={{ color: 'var(--primary)', fontFamily: 'monospace' }}>{detailModal.kode_perbaikan}</strong>
                <span style={{ color: 'var(--text-secondary)' }}>Status</span><div><Badge kode={statusConfig[detailModal.status]?.kode || 'neutral'} label={statusConfig[detailModal.status]?.label || detailModal.status} /></div>
                <span style={{ color: 'var(--text-secondary)' }}>Tgl Masuk</span><span>{formatDate(detailModal.tanggal_masuk_servis)}</span>
                <span style={{ color: 'var(--text-secondary)' }}>Tgl Selesai</span><span>{detailModal.tanggal_selesai_servis ? formatDate(detailModal.tanggal_selesai_servis) : '—'}</span>
                <span style={{ color: 'var(--text-secondary)' }}>Jenis Perbaikan</span><span>{detailModal.jenis_perbaikan === 'internal' ? '🔧 Internal' : '🏢 Eksternal'}</span>
                <span style={{ color: 'var(--text-secondary)' }}>Estimasi Biaya</span><span>{detailModal.estimasi_biaya ? formatCurrency(detailModal.estimasi_biaya) : 'Rp 0'}</span>
                <span style={{ color: 'var(--text-secondary)' }}>Biaya Aktual</span><strong style={{ color: 'var(--primary)' }}>{detailModal.biaya_aktual ? formatCurrency(detailModal.biaya_aktual) : 'Rp 0'}</strong>
              </div>
            </div>

            {/* INFORMASI ASET */}
            <div style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Package size={18} /> Informasi Aset
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '12px', fontSize: '14px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Nama Aset</span><strong>{detailModal.nama_aset}</strong>
                <span style={{ color: 'var(--text-secondary)' }}>Nomor Seri</span><span>{detailModal.serial_number || '—'}</span>
                <span style={{ color: 'var(--text-secondary)' }}>Prioritas</span>
                <span style={{ fontWeight: '600', color: detailModal.deskripsi_kerusakan?.startsWith('[URGENT] ') ? '#ef4444' : 'var(--text-primary)' }}>
                  {detailModal.deskripsi_kerusakan?.startsWith('[URGENT] ') ? 'Urgent / Mendesak' : 'Normal'}
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>Kerusakan</span>
                <span style={{ lineHeight: '1.4', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {detailModal.deskripsi_kerusakan?.startsWith('[URGENT] ') && (
                    <span style={{ background: '#ef4444', color: 'white', fontSize: '10px', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold' }}>URGENT</span>
                  )}
                  {detailModal.deskripsi_kerusakan?.startsWith('[URGENT] ') ? detailModal.deskripsi_kerusakan.replace('[URGENT] ', '') : detailModal.deskripsi_kerusakan}
                </span>
                {detailModal.catatan_hasil && <><span style={{ color: 'var(--text-secondary)' }}>Hasil/Catatan</span><span style={{ color: 'var(--primary)' }}>{detailModal.catatan_hasil}</span></>}
              </div>
            </div>

            {/* PIHAK TERKAIT / RIWAYAT */}
            <div style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <User size={18} /> Pihak Terkait & Proses
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '12px', fontSize: '14px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Didaftarkan Oleh</span>
                <strong>{detailModal.nama_operator || 'Sistem'}</strong>
                {detailModal.jenis_perbaikan === 'eksternal' && (
                  <>
                    <span style={{ color: 'var(--text-secondary)' }}>Vendor Pihak Ke-3</span>
                    <strong>{detailModal.nama_vendor || '—'}</strong>
                    <span style={{ color: 'var(--text-secondary)' }}>Kontak Vendor</span>
                    <span>{detailModal.kontak_vendor || '—'}</span>
                  </>
                )}
              </div>
            </div>

            {/* FOTO DOKUMENTASI (Audit Trail) */}
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <p style={{ fontWeight: '700', fontSize: '13px', marginBottom: '12px', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Dokumentasi (Audit Trail)</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                {/* Panel Kiri: Foto Kerusakan */}
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ background: 'rgba(239,68,68,0.08)', padding: '8px 12px', fontSize: '12px', fontWeight: '700', color: 'var(--error)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Camera size={14} /> Foto Kerusakan (Sebelum)
                  </div>
                  <div style={{ padding: '16px', background: 'var(--surface-container-lowest)' }}>
                    <FotoViewer
                      src={detailModal.foto_kerusakan}
                      label=""
                      onEdit={canManage ? (file) => handleUpdateFotoRepair(file, detailModal.id, 'foto_kerusakan') : undefined}
                      editLabel="Ganti Foto Kerusakan"
                    />
                  </div>
                </div>

                {/* Panel Kanan: Foto Hasil */}
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ background: 'rgba(13,107,58,0.08)', padding: '8px 12px', fontSize: '12px', fontWeight: '700', color: 'var(--icon-success)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Camera size={14} /> Hasil Perbaikan (Sesudah)
                  </div>
                  <div style={{ padding: '16px', background: 'var(--surface-container-lowest)', display: 'flex', flexDirection: 'column', height: '100%' }}>
                    <FotoViewer
                      src={detailModal.foto_hasil}
                      label=""
                      onEdit={canManage ? (file) => handleUpdateFotoRepair(file, detailModal.id, 'foto_hasil') : undefined}
                      editLabel="Ganti Foto Hasil"
                    />
                    {!detailModal.foto_hasil && (
                      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: 'auto', textAlign: 'center' }}>
                        Foto hasil tersedia setelah perbaikan selesai.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}

