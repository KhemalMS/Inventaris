import { useState, useEffect } from 'react';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import Badge from '../components/common/Badge';
import { Plus, Check, X, FileText, IndianRupee, FileDown, Search, Eye, ChevronDown, Trash2, Package, ShieldCheck, ClipboardList } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import * as XLSX from 'xlsx';

export default function DisposalPage() {
  const { hasRole } = useAuth();
  const canApprove = hasRole('manajemen', 'super_admin');
  const canExecute = hasRole('admin_gudang', 'super_admin');
  const { showToast } = useToast();
  const [disposals, setDisposals] = useState([]);
  const [assets, setAssets] = useState([]);
  const [bulkAssets, setBulkAssets] = useState([]);
  const [tipeOptions, setTipeOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [execModal, setExecModal] = useState(null);
  const [detailModal, setDetailModal] = useState(null);
    const [form, setForm] = useState({ tipe_aset: 'individual', aset_individual_id: '', aset_bulk_id: '', jumlah_bulk: '', tipe_disposal_id: '', keterangan: '' });
  const [execForm, setExecForm] = useState({ nomor_berita_acara: '' });
  const [confirmModal, setConfirmModal] = useState(null); // { id, action: 'approve' | 'reject', catatan: '' }
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  useEffect(() => { loadData(); }, []);
  const loadData = async () => {
    try {
      const [dRes, aRes, bRes, tRes] = await Promise.all([
        api.get('/disposal'), api.get('/assets/individual'), api.get('/assets/bulk'), api.get('/config/dropdown/tipe_disposal')
      ]);
      setDisposals(dRes.data.data);
      setAssets(aRes.data.data.filter(a => a.kondisi_kode?.includes('rusak')));
      setBulkAssets(bRes.data.data.filter(a => a.stok_tersedia > 0));
      setTipeOptions(tRes.data.data);
    } catch (err) { console.error(err); } finally { setLoading(false); }
  };

  const handleSubmit = async () => {
    try {
      await api.post('/disposal', form);
      showToast('success', 'Pengajuan pelepasan aset berhasil.');
      setModalOpen(false); loadData();
    } catch (err) { showToast('error', err.response?.data?.error || 'Gagal.'); }
  };

  const handleApprove = async () => {
    try { await api.put(`/disposal/${confirmModal.id}/approve`); showToast('success', 'Pelepasan aset disetujui.'); setConfirmModal(null); loadData(); }
    catch (err) { showToast('error', err.response?.data?.error || 'Gagal.'); }
  };
  const handleReject = async () => {
    try { await api.put(`/disposal/${confirmModal.id}/reject`); showToast('success', 'Pelepasan aset ditolak.'); setConfirmModal(null); loadData(); }
    catch (err) { showToast('error', err.response?.data?.error || 'Gagal.'); }
  };
  const confirmAction = () => {
    if (confirmModal.action === 'approve') handleApprove();
    else handleReject();
  };
  const handleExecute = async () => {
    try {
      await api.put(`/disposal/${execModal.id}/execute`, execForm);
      showToast('success', 'Pelepasan aset berhasil dieksekusi.');
      setExecModal(null); loadData();
    } catch (err) { showToast('error', err.response?.data?.error || 'Gagal.'); }
  };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  // ── Filter aktif ──
  const filteredDisposals = disposals.filter(d => {
    if (filterStatus && d.status !== filterStatus) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (d.kode_disposal || '').toLowerCase().includes(q) ||
           (d.nama_aset || '').toLowerCase().includes(q) ||
           (d.diajukan_nama || '').toLowerCase().includes(q) ||
           (d.tipe_disposal_nama || '').toLowerCase().includes(q);
  });

  // ── Ekspor Excel ──
  const handleExportExcel = () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const fileName = `Laporan_Pelepasan_Aset_${dd}-${mm}-${yyyy}.xlsx`;

    const exportRows = filteredDisposals.map(d => ({
      'Kode Pelepasan':                    d.kode_disposal || '-',
      'Metode / Tipe Pelepasan':           d.tipe_disposal_nama || '-',
      'Tipe Aset':                         d.tipe_aset === 'bulk' ? 'Massal' : 'Satuan',
      'Nama Aset':                         d.nama_aset || '-',
      'Nomor Seri (SN)':                   d.serial_number || '-',
      'Kuantitas (jika Massal)':           d.jumlah_bulk ? Number(d.jumlah_bulk) : '',
                  'Nomor Berita Acara':                d.nomor_berita_acara || '-',
      'Diajukan Oleh':                     d.diajukan_nama || '-',
      'Tanggal Pengajuan':                 d.tanggal_pengajuan ? new Date(d.tanggal_pengajuan).toLocaleDateString('id-ID') : '-',
      'Tanggal Eksekusi':                  d.tanggal_eksekusi ? new Date(d.tanggal_eksekusi).toLocaleDateString('id-ID') : '-',
      'Status':                            { diajukan: 'Diajukan', disetujui: 'Disetujui', ditolak: 'Ditolak', selesai: 'Selesai' }[d.status] || d.status || '-',
      'Keterangan':                        d.keterangan || '-',
    }));

    if (exportRows.length === 0) {
      showToast('error', 'Tidak ada data untuk diekspor dengan filter saat ini.');
      return;
    }

    const ws = XLSX.utils.json_to_sheet(exportRows);
    ws['!cols'] = [
      { wch: 18 }, { wch: 22 }, { wch: 10 }, { wch: 28 }, { wch: 20 },
      { wch: 18 }, { wch: 22 }, { wch: 26 }, { wch: 22 }, { wch: 20 },
      { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 35 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pelepasan Aset');
    XLSX.writeFile(wb, fileName);
  };

  const handleExportPdf = () => {
    window.print();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>delete_forever</span> Pelepasan Aset &amp; Lelang
          </h2>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {hasRole('admin_gudang') && (
            <div className="header-add-btn-wrapper" style={{ position: 'relative', flex: 1 }}>
              <button
                className="btn-outline"
                onClick={() => { setModalOpen(true); setExportMenuOpen(false); }}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <Plus size={16} style={{ color: 'var(--primary)' }} /> Ajukan Pelepasan Aset
              </button>
            </div>
          )}

          <div className="header-export-btn-wrapper" style={{ position: 'relative', flex: 1 }}>
            <button
              className="btn-outline"
              onClick={() => setExportMenuOpen(o => !o)}
              style={{ width: '100%', justifyContent: 'space-between' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileDown size={14} style={{ color: 'var(--primary)' }} /> Ekspor
              </div>
              <ChevronDown size={13} />
            </button>
            {exportMenuOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setExportMenuOpen(false)} />
                <div style={{
                  position: 'absolute', top: '110%', right: 0, zIndex: 100, minWidth: '140px',
                  background: 'var(--surface-container-lowest)', border: '1px solid var(--border-color)',
                  borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,.15)', overflow: 'hidden'
                }}>
                  <button
                    style={{ width: '100%', padding: '12px 16px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-primary)', fontSize: '15px', fontWeight: '600' }}
                    onClick={() => { setExportMenuOpen(false); handleExportExcel(); }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container-high)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'none'}
                  >
                    <FileDown size={16} style={{ color: 'var(--primary)' }} /> Excel
                  </button>
                  <div style={{ borderTop: '1px solid var(--border-color)' }} />
                  <button
                    style={{ width: '100%', padding: '12px 16px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-primary)', fontSize: '15px', fontWeight: '600' }}
                    onClick={() => { setExportMenuOpen(false); handleExportPdf(); }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container-high)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'none'}
                  >
                    <FileDown size={16} style={{ color: 'var(--status-red)' }} /> PDF
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Level 3: Search kiri + Filter Pills kanan */}
      <div className="filter-bar">
        <div className="filter-bar-row">
          <div className="search-input-wrap">
            <Search size={16} />
            <input type="text" className="form-control" placeholder="Cari kode, nama aset, atau pengaju..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="filter-pills">
            {[{ v: '', l: 'Semua' }, { v: 'diajukan', l: 'Diajukan' }, { v: 'disetujui', l: 'Disetujui' }, { v: 'selesai', l: 'Selesai' }, { v: 'ditolak', l: 'Ditolak' }].map(f => (
              <button key={f.v} onClick={() => setFilterStatus(f.v)}
                className={`filter-pill-btn ${filterStatus === f.v ? 'active' : ''}`}>
                {f.l}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>TIPE</th>
              <th>Aset</th>
                            <th>Metode</th>
              <th>Tgl Pengajuan</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filteredDisposals.length === 0 ? (
              <tr><td colSpan={7} className="empty-state"><p>{search || filterStatus ? 'Tidak ada data yang cocok dengan filter saat ini.' : 'Belum ada pengajuan pelepasan aset.'}</p></td></tr>
            ) : filteredDisposals.map(d => (
              <tr key={d.id}>
                <td><strong>{d.kode_disposal}</strong></td>
                <td><Badge kode={d.tipe_aset || 'individual'} label={(d.tipe_aset || 'individual').toUpperCase()} /></td>
                <td>
                  {d.nama_aset}<br/>
                  <span style={{fontSize: '16px',color:'#999'}}>
                    {d.tipe_aset === 'bulk' && <span style={{color:'var(--status-red)', fontWeight:'bold'}}>({d.jumlah_bulk} qtty)</span>}
                  </span>
                </td>
                
                <td>{d.tipe_disposal_nama}<br/><span style={{fontSize: '12px',color:'#999'}}>Oleh: {d.nama_pengaju || 'Sistem'}</span></td>
                <td style={{fontSize: '14px'}}>{new Date(d.tanggal_pengajuan).toLocaleDateString('id-ID')}</td>
                <td><Badge kode={d.status || 'diajukan'} label={{'diajukan':'Diajukan','disetujui':'Disetujui','ditolak':'Ditolak','selesai':'Selesai'}[d.status] || d.status} /></td>
                <td><div className="btn-group">
                  <button className="btn btn-sm btn-action-view tooltip" data-tooltip="Detail Pelepasan" onClick={() => setDetailModal(d)}><Eye size={14} /></button>
                  {d.status === 'diajukan' && canApprove && (<><button className="btn btn-sm btn-action-delete tooltip" data-tooltip="Tolak Pelepasan" onClick={() => setConfirmModal({ id: d.id, action: 'reject', catatan: '' })}><X size={14} /></button><button className="btn btn-sm btn-action-success tooltip" data-tooltip="Setujui Pelepasan" onClick={() => setConfirmModal({ id: d.id, action: 'approve', catatan: '' })}><Check size={14} /></button></>)}
                  {d.status === 'disetujui' && canExecute && (<button className="btn btn-sm btn-action-warning tooltip" data-tooltip="Eksekusi Pelepasan" onClick={() => setExecModal(d)}><FileText size={14} /> Eksekusi</button>)}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── MOBILE CARD VIEW ── */}
      <div className="asset-card-view">
        {filteredDisposals.length === 0 ? (
          <div className="empty-state">
            <p>{search || filterStatus ? 'Tidak ada data yang cocok dengan filter saat ini.' : 'Belum ada pengajuan pelepasan aset.'}</p>
          </div>
        ) : filteredDisposals.map(d => (
          <div key={`mc-disp-${d.id}`} className="mc-card">
            <div className="mc-card-header">
              <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="mc-card-title">{d.nama_aset}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {d.tipe_aset === 'bulk' ? <span style={{ color: 'var(--status-red)', fontWeight: 'bold' }}>({d.jumlah_bulk} qtty)</span> : 'Satuan'}
                  </span>
                </div>
              </div>
              
              <KebabMenu actions={[
                { label: 'Lihat Detail', icon: <Eye size={14} />, variant: 'view', onClick: () => setDetailModal(d) },
                { label: 'Tolak', icon: <X size={14} />, variant: 'delete', show: d.status === 'diajukan' && canApprove, onClick: () => setConfirmModal({ id: d.id, action: 'reject', catatan: '' }) },
                { label: 'Setujui', icon: <Check size={14} />, variant: 'success', show: d.status === 'diajukan' && canApprove, onClick: () => setConfirmModal({ id: d.id, action: 'approve', catatan: '' }) },
                { label: 'Eksekusi', icon: <FileText size={14} />, variant: 'warning', show: d.status === 'disetujui' && canExecute, onClick: () => setExecModal(d) },
              ]} />
            </div>
            
            <div className="mc-card-meta">
                            <span>{new Date(d.tanggal_pengajuan).toLocaleDateString('id-ID')}</span>
            </div>
            
            <div className="mc-card-footer">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-primary)' }}>{d.tipe_disposal_nama}</span>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Oleh: {d.nama_pengaju || 'Sistem'}</span>
              </div>
              <Badge kode={d.status || 'diajukan'} label={{'diajukan':'Diajukan','disetujui':'Disetujui','ditolak':'Ditolak','selesai':'Selesai'}[d.status] || d.status} />
            </div>
          </div>
        ))}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Ajukan Pelepasan Aset" footer={<><button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Batal</button><button className="btn btn-primary" onClick={handleSubmit}>Ajukan</button></>}>
        <div className="form-group" style={{ marginBottom: '20px' }}>
          <label className="form-label" style={{ fontWeight: 'bold' }}>Tipe Aset</label>
          <div style={{ display: 'flex', gap: '16px', marginTop: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input type="radio" value="individual" checked={form.tipe_aset === 'individual'} onChange={() => setForm({...form, tipe_aset: 'individual'})} />
              Aset Satuan
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input type="radio" value="bulk" checked={form.tipe_aset === 'bulk'} onChange={() => setForm({...form, tipe_aset: 'bulk', aset_individual_id: ''})} />
              Aset Massal (Material)
            </label>
          </div>
        </div>

        {form.tipe_aset === 'individual' ? (
          <div className="form-group"><label className="form-label">Aset (Rusak) *</label>
            <select className="form-control" value={form.aset_individual_id} onChange={e => setForm({...form, aset_individual_id: e.target.value})} required={form.tipe_aset === 'individual'}>
              <option value="">Pilih aset rusak</option>{assets.map(a => <option key={a.id} value={a.id}>{a.nama_aset}</option>)}
            </select>
          </div>
        ) : (
          <div className="form-row">
            <div className="form-group"><label className="form-label">Aset Massal *</label>
              <select className="form-control" value={form.aset_bulk_id} onChange={e => setForm({...form, aset_bulk_id: e.target.value})} required={form.tipe_aset === 'bulk'}>
                <option value="">Pilih aset massal</option>{bulkAssets.map(a => <option key={a.id} value={a.id}>{a.nama_aset} (Tersedia: {a.stok_tersedia})</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Jumlah Yang Dihapus *</label>
              <input type="number" step="0.1" min="0.1" className="form-control" value={form.jumlah_bulk} onChange={e => setForm({...form, jumlah_bulk: e.target.value})} required={form.tipe_aset === 'bulk'} />
            </div>
          </div>
        )}

        <div className="form-group"><label className="form-label">Metode Pelepasan Aset *</label>
          <select className="form-control" value={form.tipe_disposal_id} onChange={e => setForm({...form, tipe_disposal_id: e.target.value})} required>
            <option value="">Pilih metode</option>{tipeOptions.map(t => <option key={t.id} value={t.id}>{t.nilai}</option>)}</select></div>
        <div className="form-group"><label className="form-label">Keterangan / Alasan</label>
          <textarea className="form-control" rows="2" value={form.keterangan} onChange={e => setForm({...form, keterangan: e.target.value})} /></div>
      </Modal>

      <Modal isOpen={!!execModal} onClose={() => setExecModal(null)} title={`Eksekusi: ${execModal?.kode_disposal}`} footer={<><button className="btn btn-secondary" onClick={() => setExecModal(null)}>Batal</button><button className="btn btn-primary" onClick={handleExecute}>Eksekusi</button></>}>
                <div className="form-group"><label className="form-label">Nomor Surat Berita Acara *</label>
          <input type="text" className="form-control" value={execForm.nomor_berita_acara} onChange={e => setExecForm({...execForm, nomor_berita_acara: e.target.value})} required /></div>
      </Modal>

      <Modal isOpen={!!detailModal} onClose={() => setDetailModal(null)} title="Detail Pelepasan Aset" size="lg" footer={<button className="btn btn-secondary" onClick={() => setDetailModal(null)}>Tutup</button>}>
        {detailModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Package size={18} /> Aset Terkait
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Kode Aset</div>
                <div style={{ fontWeight: '600' }}>{detailModal.kode_aset || detailModal.kode_aset_snapshot || '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Nama Aset</div>
                <div style={{ fontWeight: '600' }}>{detailModal.nama_aset || detailModal.nama_aset_snapshot}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Tipe Aset</div>
                <div>{detailModal.tipe_aset === 'bulk' ? 'Massal (Material)' : 'Satuan'}</div>
                {detailModal.tipe_aset === 'bulk' && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Jumlah Keluar</div>
                    <div><strong style={{ color: 'var(--error)' }}>{detailModal.jumlah_bulk}</strong> Unit</div>
                  </>
                )}
                {(!detailModal.tipe_aset || detailModal.tipe_aset === 'individual') && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Nomor Seri</div>
                    <div>{detailModal.serial_number || '—'}</div>
                  </>
                )}
              </div>
            </section>

            <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ClipboardList size={18} /> Keputusan Pelepasan
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Kode Pelepasan</div>
                <div style={{ fontWeight: '600', fontFamily: 'monospace', color: 'var(--primary)' }}>{detailModal.kode_disposal}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Metode</div>
                <div>{detailModal.tipe_disposal_nama}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Status</div>
                <div><Badge kode={detailModal.status || 'diajukan'} label={{'diajukan':'Diajukan','disetujui':'Disetujui','ditolak':'Ditolak','selesai':'Selesai'}[detailModal.status] || detailModal.status} /></div>
                <div style={{ color: 'var(--text-secondary)' }}>Keterangan</div>
                <div>{detailModal.keterangan || '—'}</div>
                {detailModal.status === 'selesai' && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Nomor Berita Acara</div>
                    <div style={{ fontWeight: '600' }}>{detailModal.nomor_berita_acara || '—'}</div>
                  </>
                )}
              </div>
            </section>

            <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={18} /> Otorisasi
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Diajukan Oleh</div>
                <div style={{ fontWeight: '600' }}>{detailModal.nama_pengaju || 'Sistem'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Tgl Pengajuan</div>
                <div>{detailModal.tanggal_pengajuan ? new Date(detailModal.tanggal_pengajuan).toLocaleString('id-ID') : '—'}</div>
                {detailModal.nama_penyetuju && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Disetujui Oleh</div>
                    <div style={{ fontWeight: '600' }}>{detailModal.nama_penyetuju}</div>
                  </>
                )}
                {detailModal.tanggal_persetujuan && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Tgl Persetujuan</div>
                    <div>{new Date(detailModal.tanggal_persetujuan).toLocaleString('id-ID')}</div>
                  </>
                )}
                {detailModal.tanggal_eksekusi && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Tgl Eksekusi</div>
                    <div>{new Date(detailModal.tanggal_eksekusi).toLocaleString('id-ID')}</div>
                  </>
                )}
              </div>
            </section>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!confirmModal} onClose={() => setConfirmModal(null)} title={`Konfirmasi ${confirmModal?.action === 'approve' ? 'Persetujuan' : 'Penolakan'}`} footer={<><button className="btn btn-secondary" onClick={() => setConfirmModal(null)}>Batal</button><button className={`btn btn-${confirmModal?.action === 'approve' ? 'success' : 'danger'}`} onClick={confirmAction}>{confirmModal?.action === 'approve' ? 'Ya, Setujui' : 'Ya, Tolak'}</button></>}>
        <div className={`alert alert-${confirmModal?.action === 'approve' ? 'success' : 'warning'}`} style={{ marginBottom: '16px' }}>
          Apakah Anda yakin ingin {confirmModal?.action === 'approve' ? 'menyetujui' : 'menolak'} pengajuan pelepasan aset ini?
        </div>
        <div className="form-group">
          <label className="form-label">Catatan / Keterangan Tambahan (Opsional)</label>
          <textarea className="form-control" rows="3" value={confirmModal?.catatan || ''} onChange={e => setConfirmModal({...confirmModal, catatan: e.target.value})} placeholder="Tambahkan catatan jika diperlukan..." />
        </div>
      </Modal>
    </div>
  );
}
