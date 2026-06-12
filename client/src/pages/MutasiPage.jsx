import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Badge from '../components/common/Badge';
import PhotoUploadInput from '../components/common/PhotoUploadInput';
import FotoViewer from '../components/common/FotoViewer';
import KebabMenu from '../components/common/KebabMenu';
import { getFileUrl, imageOnError } from '../utils/imageUtils';
import {
  RotateCcw, CalendarClock, Pencil, Trash2, Search,
  Camera, Eye, BookMarked, Package, CheckCircle, XCircle,
  Check, X, Clock, Activity, ClipboardList, User
} from 'lucide-react';

// ─────────────────────────────────────────────────────────────────────────────
// Sub-komponen: Detail Pergerakan Aktif
// ─────────────────────────────────────────────────────────────────────────────
const FL = { display: 'grid', gridTemplateColumns: '145px 1fr', gap: '4px 12px', alignItems: 'start', padding: '7px 0', borderBottom: '1px solid var(--border-color)' };
const LB = { fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.4px', paddingTop: '2px' };
const VL = { fontSize: '14px', color: 'var(--text-primary)', fontWeight: '500' };

function LoanDetailView({ loan }) {
  const isBulk = loan._tipe === 'bulk';
  const jenisLabel = loan.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman';
  const statusMap  = { aktif: 'Aktif', selesai: 'Selesai', dikembalikan: 'Dikembalikan', diajukan: 'Diajukan', ditolak: 'Ditolak', disetujui: 'Disetujui', kembali_sebagian: 'Kembali Sebagian', menunggu_verifikasi: 'Menunggu Verifikasi' };
  const fmt   = (d) => d ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';
  const fmtDT = (d) => d ? new Date(d).toLocaleString('id-ID') : '—';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Package size={18} /> Informasi Aset
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Nama Aset</div>
          <div style={{ fontWeight: '600' }}>{loan.nama_aset}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Kode Aset</div>
          <div>{loan.kode_aset || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Kategori</div>
          <div>{loan.nama_kategori || '—'}</div>
          {!isBulk && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Serial Number</div>
              <div>{loan.serial_number || '—'}</div>
              <div style={{ color: 'var(--text-secondary)' }}>Jumlah</div>
              <div>1 Unit</div>
            </>
          )}
          {isBulk && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Jumlah</div>
              <div><strong style={{ color: 'var(--error)' }}>{loan.jumlah_dipinjam}</strong> {loan.satuan_nama}</div>
            </>
          )}
        </div>
      </section>

      <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ClipboardList size={18} /> Informasi Transaksi
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Kode</div>
          <div style={{ fontWeight: '600' }}>{loan.kode_peminjaman}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Jenis</div>
          <div><Badge kode={loan.jenis_transaksi === 'pemasangan' ? 'primary' : 'warning'} label={jenisLabel} /></div>
          <div style={{ color: 'var(--text-secondary)' }}>Status</div>
          <div><Badge kode="neutral" label={statusMap[loan.status] || loan.status} /></div>
          <div style={{ color: 'var(--text-secondary)' }}>Tgl Pengajuan</div>
          <div>{fmtDT(loan.created_at)}</div>
          {loan.tanggal_pinjam && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Tgl Ambil</div>
              <div>{fmt(loan.tanggal_pinjam)}</div>
            </>
          )}
          {loan.jenis_transaksi === 'peminjaman' && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Rencana Kembali</div>
              <div>{loan.tanggal_rencana_kembali ? fmt(loan.tanggal_rencana_kembali) : <em style={{ color: 'var(--text-secondary)' }}>Tidak ditentukan</em>}</div>
            </>
          )}
          <div style={{ color: 'var(--text-secondary)' }}>Keterangan</div>
          <div>{loan.tujuan_peminjaman || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Lokasi</div>
          <div>{loan.lokasi_pemasangan || '—'}</div>
        </div>
      </section>

      <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <User size={18} /> Penanggung Jawab (PIC)
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Nama PIC</div>
          <div style={{ fontWeight: '600' }}>{loan.nama_pic || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Departemen</div>
          <div>{loan.departemen_pic || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>No. Handphone</div>
          <div>{loan.kontak_pic || '—'}</div>
        </div>
      </section>

      {(loan.foto_pengambilan || loan.foto_pengembalian) && (
        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
          <p style={{ fontWeight: '700', fontSize: '13px', marginBottom: '12px', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Dokumentasi (Audit Trail)</p>
          <div style={{ display: 'grid', gridTemplateColumns: loan.foto_pengambilan && loan.foto_pengembalian ? '1fr 1fr' : '1fr', gap: '14px' }}>
            {loan.foto_pengambilan && (
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ background: 'rgba(0,103,99,0.08)', padding: '8px 12px', fontSize: '12px', fontWeight: '700', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Camera size={14} /> Foto Pengambilan
                </div>
                <div style={{ padding: '16px', background: 'var(--surface-container-lowest)' }}>
                  <FotoViewer src={loan.foto_pengambilan} label="" />
                </div>
              </div>
            )}
            {loan.foto_pengembalian && (
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ background: 'rgba(13,107,58,0.08)', padding: '8px 12px', fontSize: '12px', fontWeight: '700', color: 'var(--icon-success)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Camera size={14} /> {loan.jenis_transaksi === 'pemasangan' ? 'Bukti Pemasangan' : 'Bukti Pengembalian'}
                </div>
                <div style={{ padding: '16px', background: 'var(--surface-container-lowest)' }}>
                  <FotoViewer src={loan.foto_pengembalian} label="" />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-komponen: Detail Pengajuan Pending
// ─────────────────────────────────────────────────────────────────────────────
const FIELD_STYLE = { display: 'grid', gridTemplateColumns: '140px 1fr', gap: '4px 12px', alignItems: 'start', padding: '7px 0', borderBottom: '1px solid var(--border-color)' };
const LABEL_STYLE = { fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.4px', paddingTop: '2px' };
const VALUE_STYLE = { fontSize: '14px', color: 'var(--text-primary)', fontWeight: '500' };

function DetailKeluar({ d, tipe }) {
  const jenisLabel = d.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Package size={18} /> Informasi Aset
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Kode Aset</div>
          <div>{d.kode_aset || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Nama Aset</div>
          <div style={{ fontWeight: '600' }}>{d.nama_aset}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Kategori</div>
          <div>{d.nama_kategori}</div>
          {tipe === 'individual' && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Serial Number</div>
              <div>{d.serial_number || '—'}</div>
              <div style={{ color: 'var(--text-secondary)' }}>Kondisi Saat Ini</div>
              <div>{d.kondisi_nama || '—'}</div>
            </>
          )}
          {tipe === 'bulk' && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Jumlah Diajukan</div>
              <div><strong style={{ color: 'var(--error)' }}>{d.jumlah_dipinjam}</strong> {d.satuan_nama}</div>
            </>
          )}
          <div style={{ color: 'var(--text-secondary)' }}>Lokasi Gudang</div>
          <div>{d.lokasi_gudang_nama || '—'}</div>
        </div>
        {d.foto_aset && (
          <div style={{ marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <p style={{ fontWeight: '700', fontSize: '12px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '0 0 8px 0' }}>📷 Foto Aset Terkait</p>
            <div style={{ width: '150px' }}><FotoViewer src={d.foto_aset} label="" compact={true} /></div>
          </div>
        )}
      </section>

      <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ClipboardList size={18} /> Informasi Transaksi
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Kode</div>
          <div style={{ fontWeight: '600' }}>{d.kode_peminjaman || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Jenis</div>
          <div><Badge kode={d.jenis_transaksi === 'pemasangan' ? 'primary' : 'warning'} label={jenisLabel} /></div>
          <div style={{ color: 'var(--text-secondary)' }}>Keterangan</div>
          <div>{d.tujuan_peminjaman || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Lokasi Pasang</div>
          <div>{d.lokasi_pemasangan_nama || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Detail Lokasi</div>
          <div>{d.catatan_lokasi_detail || '—'}</div>
          {d.jenis_transaksi === 'peminjaman' && (
            <>
              <div style={{ color: 'var(--text-secondary)' }}>Rencana Kembali</div>
              <div>{d.tanggal_rencana_kembali ? new Date(d.tanggal_rencana_kembali).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}</div>
            </>
          )}
          <div style={{ color: 'var(--text-secondary)' }}>Waktu Pengajuan</div>
          <div>{d.created_at ? new Date(d.created_at).toLocaleString('id-ID') : '—'}</div>
        </div>
      </section>

      <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
        <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <User size={18} /> Penanggung Jawab (PIC)
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
          <div style={{ color: 'var(--text-secondary)' }}>Nama PIC</div>
          <div style={{ fontWeight: '600' }}>{d.nama_pic || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>Instansi / Dept.</div>
          <div>{d.departemen_pic || '—'}</div>
          <div style={{ color: 'var(--text-secondary)' }}>No. Handphone</div>
          <div>{d.kontak_pic || '—'}</div>
        </div>
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Halaman Utama: MutasiPage
// ─────────────────────────────────────────────────────────────────────────────
const STATUS_LABELS = {
  diajukan: 'Menunggu',
  aktif: 'Aktif',
  disetujui: 'Disetujui',
  menunggu_verifikasi: 'Menunggu Verifikasi',
  kembali_sebagian: 'Kembali Sebagian',
  dikembalikan: 'Dikembalikan',
  selesai: 'Selesai',
  ditolak: 'Ditolak',
};

export default function MutasiPage() {
  const { hasRole, user } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const canProcess   = hasRole('admin_gudang', 'super_admin', 'manajemen');
  const isOperator   = hasRole('operator');
  const isSuperAdmin = hasRole('super_admin');

  const canReturnLoan = (loan) => {
    if (isSuperAdmin) return true;
    if (isOperator && String(user?.id) === String(loan.peminjam_id)) return true;
    if ((hasRole('admin_gudang') || hasRole('supervisor')) && user?.divisi_id) {
      return String(user.divisi_id) === String(loan.peminjam_divisi) ||
             String(user.divisi_id) === String(loan.divisi_id) ||
             String(user.divisi_id) === String(loan.aset_divisi_id);
    }
    return false;
  };

  // ── Data ──
  const [allItems, setAllItems]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [loadError, setLoadError]   = useState('');
  const [locations, setLocations]   = useState([]);
  const [usersList, setUsersList]   = useState([]);
  const [kondisiK, setKondisiK]     = useState([]);
  const [kondisiA, setKondisiA]     = useState([]);

  // ── Filter ──
  const [filterMode, setFilterMode] = useState('semua'); // 'semua'|'persetujuan'|'berjalan'
  const [search, setSearch]         = useState('');

  // ── Messages ──
  const [message, setMessage]       = useState({ type: '', text: '' });
  const { showToast } = useToast();
  const [modalError, setModalError] = useState('');

  // ── Auto-open (dari navigasi dashboard) ──
  const [autoOpenItem, setAutoOpenItem] = useState(null);

  useEffect(() => {
    if (!location.state?.openDetail) return;
    const { openDetail, tab } = location.state;
    if (tab === 'antrean') setFilterMode('persetujuan');
    else if (tab === 'aktif') setFilterMode('berjalan');
    setAutoOpenItem(openDetail);
    window.history.replaceState({}, '');
  }, [location.state]);

  // Sync dari searchParams (opsional, untuk deep-link)
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'antrean') setFilterMode('persetujuan');
    else if (tab === 'aktif') setFilterMode('berjalan');
  }, [searchParams]);

  // ── Modals: Pending ──
  const [rejectModal, setRejectModal]         = useState(null);
  const [rejectNote, setRejectNote]           = useState('');
  const [pendingDetailModal, setPendingDetailModal] = useState(null); // { item, data }
  const [pendingDetailLoading, setPendingDetailLoading] = useState(false);
  const [pdRejectNote, setPdRejectNote]       = useState('');
  const [pdRejectStep, setPdRejectStep]       = useState(false);

  // ── Modals: Active Loans ──
  const [returnIndModal, setReturnIndModal]   = useState(null);
  const [returnIndForm, setReturnIndForm]     = useState({ kondisi_kembali_id: '', catatan_kondisi: '', status_setelah_kembali_id: '', foto: null });
  const [returnBulkModal, setReturnBulkModal] = useState(null);
  const [returnBulkForm, setReturnBulkForm]   = useState({ jumlah_kembali: '', catatan: '', foto: null });
  const [pickupModal, setPickupModal]         = useState(null);
  const [pickupFoto, setPickupFoto]           = useState(null);
  const [extendModal, setExtendModal]         = useState(null);
  const [extendForm, setExtendForm]           = useState({ tanggal_rencana_kembali_baru: '' });
  const [editIndModal, setEditIndModal]       = useState(null);
  const [editIndForm, setEditIndForm]         = useState({ pic_user_id: '', nama_pic: '', departemen_pic: '', tujuan_peminjaman: '', lokasi_pemasangan_id: '', tanggal_rencana_kembali: '' });
  const [editBulkModal, setEditBulkModal]     = useState(null);
  const [editBulkForm, setEditBulkForm]       = useState({ pic_user_id: '', nama_pic: '', departemen_pic: '', tujuan_peminjaman: '', lokasi_pemasangan_id: '', catatan: '' });
  const [finishInstallModal, setFinishInstallModal] = useState(null);
  const [finishInstallFoto, setFinishInstallFoto]   = useState(null);
  const [verifyInstallModal, setVerifyInstallModal] = useState(null);
  const [loanDetailModal, setLoanDetailModal] = useState(null);
  const [confirmDelete, setConfirmDelete]     = useState(null);

  // ── Helpers ──
  const showMsg = (type, text) => showToast(type, text);
  const showModalError = (text) => setModalError(text);
  const clearModalError = () => setModalError('');

  // ── Load Data ──
  const load = useCallback(async () => {
    setLoadError('');
    setLoading(true);
    try {
      const [pendingRes, loansIndRes, loansBulkRes, locRes, kKRes, kARes] = await Promise.all([
        api.get('/history/pending'),
        api.get('/loans'),
        api.get('/loans/bulk'),
        api.get('/master/lokasi'),
        api.get('/config/dropdown/kondisi_kembali'),
        api.get('/config/dropdown/kondisi_aset'),
      ]);

      // --- Pending items ---
      const pendingItems = (pendingRes.data.data || []).map(i => ({
        ...i,
        _mode: 'persetujuan',
        _source: 'pending',
        _tipe: i.tipe || 'individual',
        nama_aset: i.nama,
        nama_pic: i.dibuat_oleh,
      }));

      // --- Active loans (individual) ---
      const loansInd = (loansIndRes.data.data || [])
        .filter(d => ['aktif', 'disetujui', 'menunggu_verifikasi', 'kembali_sebagian'].includes(d.status))
        .map(d => ({ ...d, _mode: 'berjalan', _source: 'loan', _tipe: 'individual' }));

      // --- Active loans (bulk) ---
      const loansBulk = (loansBulkRes.data.data || [])
        .filter(d => ['aktif', 'disetujui', 'menunggu_verifikasi', 'kembali_sebagian'].includes(d.status))
        .map(d => ({ ...d, _mode: 'berjalan', _source: 'loan', _tipe: 'bulk' }));

      const combined = [
        ...pendingItems,
        ...loansInd,
        ...loansBulk,
      ].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

      setAllItems(combined);
      setLocations(locRes.data.data || []);
      setKondisiK(kKRes.data.data || []);
      setKondisiA((kARes.data.data || []).filter(k => ['tersedia_baru', 'tersedia_lama', 'rusak_ringan', 'rusak_berat'].includes(k.kode)));
    } catch (err) {
      console.error('MutasiPage load error:', err);
      setLoadError(`Gagal memuat data pergerakan. (Error: ${err.response?.status || 'N/A'})`);
    } finally {
      setLoading(false);
    }

    // Opsional — daftar pengguna untuk dropdown PIC
    try {
      const uR = await api.get('/master/users');
      setUsersList((uR.data.data || []).filter(u => u.is_active !== 0));
    } catch { /* tidak kritis */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Auto-open handler ──
  useEffect(() => {
    if (!autoOpenItem || loading || allItems.length === 0) return;
    const found = allItems.find(i =>
      String(i.id) === String(autoOpenItem.id) && i._mode === 'berjalan'
    );
    if (found) { setLoanDetailModal(found); setAutoOpenItem(null); return; }
    const foundPending = allItems.find(i =>
      String(i.id) === String(autoOpenItem.id) && i._mode === 'persetujuan'
    );
    if (foundPending) { openPendingDetail(foundPending); setAutoOpenItem(null); }
  }, [autoOpenItem, loading, allItems]);

  // ── Computed counts ──
  const pendingCount = useMemo(() => allItems.filter(i => i._mode === 'persetujuan').length, [allItems]);
  const activeCount  = useMemo(() => allItems.filter(i => i._mode === 'berjalan').length,  [allItems]);

  // ── Filtered ──
  const filteredItems = useMemo(() => allItems.filter(item => {
    if (filterMode !== 'semua' && item._mode !== filterMode) return false;
    if (search) {
      const q = search.toLowerCase();
      return (item.nama_aset || item.nama || '').toLowerCase().includes(q) ||
             (item.kode_aset || '').toLowerCase().includes(q) ||
             (item.nama_pic || item.dibuat_oleh || '').toLowerCase().includes(q) ||
             (item.kode_peminjaman || '').toLowerCase().includes(q);
    }
    return true;
  }), [allItems, filterMode, search]);

  // ─────────────────────────────────────────────────
  // Handlers: Pending
  // ─────────────────────────────────────────────────
  const openPendingDetail = async (item) => {
    setPendingDetailModal({ item, data: null });
    setPendingDetailLoading(true);
    setPdRejectNote(''); setPdRejectStep(false);
    try {
      const r = await api.get('/history/pending/detail', {
        params: {
          jenis: item.jenis,
          tipe: item._tipe || item.tipe,
          id: item.id,
          source_table: item.source_table || null,
        }
      });
      setPendingDetailModal({ item, data: r.data.data });
    } catch {
      showMsg('error', 'Gagal memuat detail pengajuan.');
      setPendingDetailModal(null);
    } finally {
      setPendingDetailLoading(false);
    }
  };

  const handleApprove = async (item) => {
    try {
      const tipe = item._tipe || item.tipe;
      if (item.jenis_transaksi === 'peminjaman' || item.jenis_transaksi === 'pemasangan') {
        if (tipe === 'bulk') await api.put(`/loans/bulk/${item.id}/approve`);
        else await api.put(`/loans/${item.id}/approve`);
      } else {
        await api.put(`/bookings/${item.id}/approve`);
      }
      showMsg('success', 'Berhasil disetujui!');
      load();
    } catch (e) { showMsg('error', e.response?.data?.error || 'Gagal menyetujui.'); }
  };

  const handleReject = async () => {
    if (!rejectModal) return;
    try {
      const tipe = rejectModal._tipe || rejectModal.tipe;
      if (rejectModal.jenis_transaksi === 'peminjaman' || rejectModal.jenis_transaksi === 'pemasangan') {
        if (tipe === 'bulk') await api.put(`/loans/bulk/${rejectModal.id}/reject`, { catatan: rejectNote });
        else await api.put(`/loans/${rejectModal.id}/reject`, { catatan: rejectNote });
      } else {
        await api.put(`/bookings/${rejectModal.id}/reject`, { catatan: rejectNote });
      }
      showMsg('success', 'Pengajuan berhasil ditolak.');
      setRejectModal(null); setRejectNote(''); load();
    } catch (e) { showMsg('error', e.response?.data?.error || 'Gagal menolak.'); }
  };

  const handleApproveFromDetail = async () => {
    if (!pendingDetailModal) return;
    await handleApprove(pendingDetailModal.item);
    setPendingDetailModal(null);
  };

  const handleRejectFromDetail = async () => {
    if (!pendingDetailModal) return;
    const item = pendingDetailModal.item;
    try {
      const tipe = item._tipe || item.tipe;
      if (item.jenis_transaksi === 'peminjaman' || item.jenis_transaksi === 'pemasangan') {
        if (tipe === 'bulk') await api.put(`/loans/bulk/${item.id}/reject`, { catatan: pdRejectNote });
        else await api.put(`/loans/${item.id}/reject`, { catatan: pdRejectNote });
      } else {
        await api.put(`/bookings/${item.id}/reject`, { catatan: pdRejectNote });
      }
      showMsg('success', 'Pengajuan berhasil ditolak.');
      setPendingDetailModal(null); load();
    } catch (e) { showMsg('error', e.response?.data?.error || 'Gagal menolak.'); }
  };

  // ─────────────────────────────────────────────────
  // Handlers: Active Loans
  // ─────────────────────────────────────────────────
  const handleReturnInd = async () => {
    try {
      if (!returnIndForm.foto) { showModalError('Foto pengembalian wajib diunggah.'); return; }
      if (!returnIndForm.kondisi_kembali_id) { showModalError('Kondisi fisik kembali wajib dipilih.'); return; }
      if (!returnIndForm.status_setelah_kembali_id) { showModalError('Status aset selanjutnya wajib dipilih.'); return; }
      clearModalError();
      const fd = new FormData();
      fd.append('foto', returnIndForm.foto);
      fd.append('kondisi_kembali_id', returnIndForm.kondisi_kembali_id);
      fd.append('catatan_kondisi', returnIndForm.catatan_kondisi || '');
      fd.append('status_setelah_kembali_id', returnIndForm.status_setelah_kembali_id);
      await api.post(`/loans/${returnIndModal.id}/return`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Pengembalian berhasil.'); setReturnIndModal(null); clearModalError(); load();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal memproses pengembalian.'); }
  };

  const handleReturnBulk = async () => {
    try {
      if (!returnBulkForm.foto) { showModalError('Foto pengembalian wajib diunggah.'); return; }
      if (!returnBulkForm.jumlah_kembali || Number(returnBulkForm.jumlah_kembali) <= 0) { showModalError('Jumlah yang dikembalikan wajib diisi.'); return; }
      clearModalError();
      const fd = new FormData();
      fd.append('foto', returnBulkForm.foto);
      fd.append('jumlah_kembali', returnBulkForm.jumlah_kembali);
      fd.append('catatan', returnBulkForm.catatan || '');
      await api.post(`/loans/bulk/${returnBulkModal.id}/return`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Pengembalian berhasil.'); setReturnBulkModal(null); clearModalError(); load();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal memproses pengembalian bulk.'); }
  };

  const handlePickup = async () => {
    try {
      if (!pickupFoto) { showModalError('Foto pengambilan barang wajib diunggah.'); return; }
      clearModalError();
      const fd = new FormData();
      fd.append('foto', pickupFoto);
      const isBulk = pickupModal._tipe === 'bulk';
      await api.post(`/loans${isBulk ? '/bulk' : ''}/${pickupModal.id}/pickup`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Konfirmasi pengambilan berhasil! Status menjadi Aktif.'); setPickupModal(null); setPickupFoto(null); clearModalError(); load();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal konfirmasi pengambilan.'); }
  };

  const handleFinishInstall = async () => {
    try {
      if (!finishInstallFoto) { showModalError('Foto bukti pemasangan wajib diunggah.'); return; }
      clearModalError();
      const fd = new FormData();
      fd.append('foto', finishInstallFoto);
      const url = finishInstallModal._tipe === 'individual'
        ? `/loans/${finishInstallModal.id}/finish-install`
        : `/loans/bulk/${finishInstallModal.id}/finish-install`;
      await api.post(url, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Bukti pemasangan berhasil dikirim. Menunggu verifikasi admin.');
      setFinishInstallModal(null); clearModalError(); load();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal mengirim bukti pemasangan.'); }
  };

  const handleVerifyInstall = async (action, catatan = '') => {
    try {
      const url = verifyInstallModal._tipe === 'individual'
        ? `/loans/${verifyInstallModal.id}/verify-install`
        : `/loans/bulk/${verifyInstallModal.id}/verify-install`;
      await api.put(url, { action, catatan });
      showMsg('success', action === 'approve' ? 'Pemasangan diverifikasi & selesai.' : 'Pemasangan ditolak.');
      setVerifyInstallModal(null); clearModalError(); load();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal verifikasi pemasangan.'); }
  };

  const handleExtend = async () => {
    try { clearModalError(); await api.put(`/loans/${extendModal.id}/extend`, extendForm); showMsg('success', 'Diperpanjang.'); setExtendModal(null); clearModalError(); load(); }
    catch (err) { showModalError(err.response?.data?.error || 'Gagal memperpanjang.'); }
  };

  const handleEditInd = async () => {
    try { clearModalError(); await api.put(`/loans/${editIndModal.id}`, editIndForm); showMsg('success', 'Diperbarui.'); setEditIndModal(null); clearModalError(); load(); }
    catch (err) { showModalError(err.response?.data?.error || 'Gagal menyimpan perubahan.'); }
  };

  const handleEditBulk = async () => {
    try { clearModalError(); await api.put(`/loans/bulk/${editBulkModal.id}`, editBulkForm); showMsg('success', 'Diperbarui.'); setEditBulkModal(null); clearModalError(); load(); }
    catch (err) { showModalError(err.response?.data?.error || 'Gagal menyimpan perubahan.'); }
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete._tipe === 'individual') await api.delete(`/loans/${confirmDelete.id}`);
      else await api.delete(`/loans/bulk/${confirmDelete.id}`);
      showMsg('success', 'Pergerakan berhasil dihapus.');
      setConfirmDelete(null); load();
    } catch (err) { showMsg('error', err.response?.data?.error || 'Gagal menghapus.'); setConfirmDelete(null); }
  };

  // ─────────────────────────────────────────────────
  // Render Helper: Baris Aksi (kontekstual)
  // ─────────────────────────────────────────────────
  const renderActions = (item) => {
    const actions = [];

    // Tombol Detail — selalu ada
    actions.push({
      label: 'Lihat Detail', icon: <Eye size={14} />, variant: 'view',
      onClick: () => item._mode === 'persetujuan' ? openPendingDetail(item) : setLoanDetailModal(item),
    });

    if (item._mode === 'persetujuan' && canProcess) {
      actions.push({ label: 'Tolak', icon: <X size={14} />, variant: 'delete', onClick: () => { setRejectModal(item); setRejectNote(''); } });
      actions.push({ label: 'Setujui', icon: <Check size={14} />, variant: 'success', onClick: () => handleApprove(item) });
    }

    if (item._mode === 'berjalan' && (canProcess || isOperator)) {
      if (canProcess && item._source === 'loan' && item.status === 'disetujui') {
        actions.push({ label: 'Ambil Barang', icon: <Camera size={14} />, variant: 'primary', onClick: () => { setPickupModal(item); setPickupFoto(null); } });
      }
      if (item._source === 'loan' && (item.status === 'aktif' || item.status === 'kembali_sebagian') && canReturnLoan(item)) {
        if (canProcess && item._tipe === 'individual' && item.jenis_transaksi === 'peminjaman') {
          actions.push({ label: 'Perpanjang', icon: <CalendarClock size={14} />, variant: 'primary', onClick: () => setExtendModal(item) });
        }
        const returnLabel = item.jenis_transaksi === 'peminjaman' ? 'Kembalikan' : 'Selesaikan Pemasangan';
        const returnIcon  = item.jenis_transaksi === 'peminjaman' ? <RotateCcw size={14} /> : <Camera size={14} />;
        actions.push({ label: returnLabel, icon: returnIcon, variant: 'warning', onClick: () => {
          if (item.jenis_transaksi === 'peminjaman') {
            if (item._tipe === 'individual') setReturnIndModal(item);
            else { setReturnBulkModal(item); setReturnBulkForm({ jumlah_kembali: item.jumlah_dipinjam, catatan: '', foto: null }); }
          } else { setFinishInstallModal(item); setFinishInstallFoto(null); }
        }});
      }
      if (item._source === 'loan' && item.status === 'menunggu_verifikasi' && canProcess) {
        actions.push({ label: 'Verifikasi', icon: <CheckCircle size={14} />, variant: 'success', onClick: () => setVerifyInstallModal(item) });
      }
      if (isSuperAdmin) {
        actions.push({ label: 'Edit', icon: <Pencil size={13} />, variant: 'edit', onClick: () => {
          if (item._tipe === 'individual') {
            setEditIndModal(item);
            setEditIndForm({ nama_pic: item.nama_pic, departemen_pic: item.departemen_pic || '', tujuan_peminjaman: item.tujuan_peminjaman || '', lokasi_pemasangan_id: item.lokasi_pemasangan_id || '', tanggal_rencana_kembali: item.tanggal_rencana_kembali?.split('T')[0] || '' });
          } else {
            setEditBulkModal(item);
            setEditBulkForm({ nama_pic: item.nama_pic, departemen_pic: item.departemen_pic || '', tujuan_peminjaman: item.tujuan_peminjaman || '', lokasi_pemasangan_id: item.lokasi_pemasangan_id || '', catatan: item.catatan || '' });
          }
        }});
        actions.push({ label: 'Hapus', icon: <Trash2 size={13} />, variant: 'delete', onClick: () => setConfirmDelete(item) });
      }
    }

    return actions;
  };

  const getStatusBadgeKode = (item) => {
    if (item.status === 'menunggu_verifikasi') return 'warning';
    if (item.status === 'diajukan')            return 'warning';
    if (item.status === 'aktif')               return 'success';
    if (item.status === 'disetujui')           return 'info';
    return item.status || 'aktif';
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* ── Page Header ── */}
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>swap_horiz</span>
            Pergerakan Aset
          </h2>
        </div>
      </div>



      {/* ── Search + Filter Pills ── */}
      <div className="filter-bar">
        <div className="filter-bar-row">
          <div className="search-input-wrap">
            <Search size={18} />
            <input type="text" className="form-control" placeholder="Cari nama aset, kode, PIC..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="filter-pills">
            {[
              { id: 'semua',       label: 'Semua',       icon: null },
              { id: 'persetujuan', label: 'Persetujuan', icon: <Clock size={14} />,    count: pendingCount },
              { id: 'berjalan',    label: 'Berjalan',    icon: <Activity size={14} />, count: activeCount  },
            ].map(f => (
              <button key={f.id} onClick={() => setFilterMode(f.id)}
                className={`filter-pill-btn ${filterMode === f.id ? 'active' : ''}`}>
                {f.icon} {f.label}
                {f.count > 0 && (
                  <span className={f.id === 'persetujuan' ? 'badge badge-error' : 'badge'}
                    style={{ marginLeft: '6px', background: f.id !== 'persetujuan' && filterMode === f.id ? 'rgba(255,255,255,0.2)' : undefined, color: f.id !== 'persetujuan' && filterMode === f.id ? '#fff' : undefined }}>
                    {f.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Loading / Error ── */}
      {loading && <div className="loading-spinner"><div className="spinner" /></div>}
      {loadError && (
        <div style={{ padding: '40px 24px', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '14px', maxWidth: '480px' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(220,38,38,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: '26px' }}>⚠️</span></div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)' }}>Gagal Memuat Data</h3>
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>{loadError}</p>
            <button className="btn btn-primary" onClick={() => load()}>🔄 Coba Lagi</button>
          </div>
        </div>
      )}

      {/* ── Tabel Gabungan ── */}
      {!loading && !loadError && (<>
        <div className="asset-table-view data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Jenis</th>
                <th>Status</th>
                <th>Nama Aset</th>
                <th>PIC / Pengaju</th>
                <th>Tanggal</th>
                {(canProcess || isOperator) && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr><td colSpan={(canProcess || isOperator) ? 6 : 5} className="empty-state">
                  <p>Tidak ada data pergerakan{filterMode !== 'semua' ? ` untuk filter "${filterMode}"` : ''}</p>
                </td></tr>
              ) : filteredItems.map((item, idx) => {
                const namaAset = item.nama_aset || item.nama || '—';
                const picNama  = item.nama_pic || item.dibuat_oleh || '—';
                const tanggal  = item._mode === 'persetujuan'
                  ? (item.created_at ? new Date(item.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')
                  : (item.tanggal_rencana_kembali ? new Date(item.tanggal_rencana_kembali).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
                const tanggalLabel = item._mode === 'persetujuan' ? 'Diajukan' : 'Rencana Kembali';
                const actions = renderActions(item);

                return (
                  <tr key={`${item._mode}-${item._source}-${item._tipe}-${item.id}-${idx}`}>
                    {/* Jenis */}
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start' }}>
                        {item._source === 'booking' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '11px', fontWeight: '600', background: 'rgba(0,103,99,0.10)', color: 'var(--icon-primary)', whiteSpace: 'nowrap' }}>
                            <BookMarked size={10} /> Booking
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '11px', fontWeight: '600', background: 'rgba(57,102,99,0.10)', color: 'var(--icon-secondary)', whiteSpace: 'nowrap' }}>
                            Langsung
                          </span>
                        )}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '11px', fontWeight: '600', background: item.jenis_transaksi === 'pemasangan' ? 'rgba(0,103,99,0.12)' : 'rgba(186,26,26,0.12)', color: item.jenis_transaksi === 'pemasangan' ? 'var(--icon-primary)' : 'var(--icon-error)', whiteSpace: 'nowrap' }}>
                          {item.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman'}
                        </span>
                      </div>
                    </td>
                    {/* Status */}
                    <td>
                      <Badge kode={getStatusBadgeKode(item)} label={STATUS_LABELS[item.status] || item.status} />
                    </td>
                    {/* Nama Aset */}
                    <td>
                      <div style={{ fontWeight: '600', fontSize: '14px' }}>{namaAset}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>{item.kode_aset || '—'}</div>
                    </td>
                    {/* PIC */}
                    <td style={{ fontSize: '14px' }}>{picNama}</td>
                    {/* Tanggal */}
                    <td style={{ fontSize: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '2px' }}>{tanggalLabel}</div>
                      {tanggal}
                    </td>
                    {/* Aksi */}
                    {(canProcess || isOperator) && (
                      <td>
                        <div className="btn-group">
                          {actions.slice(0, 3).map((a, ai) => (
                            <button key={ai} className={`btn btn-sm btn-action-${a.variant} tooltip`} data-tooltip={a.label} onClick={a.onClick}>
                              {a.icon}
                            </button>
                          ))}
                          {actions.length > 3 && (
                            <KebabMenu actions={actions.slice(3)} />
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── Mobile Card View ── */}
        <div className="asset-card-view">
          {filteredItems.length === 0 ? (
            <div className="empty-state"><p>Tidak ada data pergerakan</p></div>
          ) : filteredItems.map((item, idx) => {
            const namaAset = item.nama_aset || item.nama || '—';
            const picNama  = item.nama_pic || item.dibuat_oleh || '—';
            const actions  = renderActions(item);
            return (
              <div key={`mc-${item._mode}-${item._source}-${item._tipe}-${item.id}-${idx}`} className="mc-card">
                <div className="mc-card-header">
                  <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                    <div style={{ color: item._source === 'booking' ? 'var(--primary)' : 'var(--icon-secondary)', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                      {item._source === 'booking' ? <BookMarked size={16} /> : <Package size={16} />}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span className="mc-card-title">{namaAset}</span>
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{item.kode_peminjaman || item.kode_aset || item.id}</span>
                    </div>
                  </div>
                  {(canProcess || isOperator) && <KebabMenu actions={actions} />}
                </div>
                <div className="mc-card-meta">
                  <span>PIC: {picNama}</span>
                  <span>{item.kode_aset || '—'}</span>
                </div>
                <div className="mc-card-footer">
                  <span style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '600', background: item.jenis_transaksi === 'pemasangan' ? 'rgba(0,103,99,0.1)' : 'rgba(186,26,26,0.1)', color: item.jenis_transaksi === 'pemasangan' ? 'var(--icon-primary)' : 'var(--icon-error)' }}>
                    {item.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman'}
                  </span>
                  <Badge kode={getStatusBadgeKode(item)} label={STATUS_LABELS[item.status] || item.status} />
                </div>
              </div>
            );
          })}
        </div>
      </>)}

      {/* ════════════════════════════════════════════
          MODALS — Persetujuan (Pending)
          ════════════════════════════════════════════ */}

      {/* Modal Tolak */}
      <Modal isOpen={!!rejectModal} onClose={() => setRejectModal(null)} title="Tolak Pengajuan"
        footer={<><button className="btn btn-secondary" onClick={() => setRejectModal(null)}>Batal</button><button className="btn btn-danger" onClick={handleReject}>Konfirmasi Tolak</button></>}>
        <p style={{ marginBottom: '12px' }}>Pengajuan untuk aset <strong>{rejectModal?.nama_aset || rejectModal?.nama}</strong> akan ditolak.</p>
        <div className="form-group">
          <label className="form-label">Catatan Penolakan (opsional)</label>
          <textarea className="form-control" rows="3" value={rejectNote} onChange={e => setRejectNote(e.target.value)} placeholder="Jelaskan alasan penolakan..." />
        </div>
      </Modal>

      {/* Modal Detail Pengajuan Pending */}
      <Modal isOpen={!!pendingDetailModal} onClose={() => { setPendingDetailModal(null); setPdRejectStep(false); setPdRejectNote(''); }}
        title={pendingDetailModal ? '📤 Detail Pengajuan Peminjaman' : 'Detail'} size="lg"
        footer={
          pendingDetailModal && !pendingDetailLoading && canProcess ? (
            pdRejectStep ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                <textarea className="form-control" rows="2" value={pdRejectNote} onChange={e => setPdRejectNote(e.target.value)} placeholder="Catatan penolakan (opsional)..." />
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button className="btn btn-secondary" onClick={() => setPdRejectStep(false)}>Kembali</button>
                  <button className="btn btn-danger" onClick={handleRejectFromDetail}>Konfirmasi Tolak</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', width: '100%' }}>
                <button className="btn btn-action-delete" onClick={() => setPdRejectStep(true)}><X size={14} style={{ marginRight: '6px' }} />Tolak</button>
                <button className="btn btn-action-success" onClick={handleApproveFromDetail}><Check size={14} style={{ marginRight: '6px' }} />Setujui</button>
              </div>
            )
          ) : null
        }>
        {pendingDetailLoading && <div className="loading-spinner"><div className="spinner" /></div>}
        {pendingDetailModal && !pendingDetailLoading && pendingDetailModal.data && (
          <DetailKeluar d={pendingDetailModal.data} tipe={pendingDetailModal.item._tipe || pendingDetailModal.item.tipe} />
        )}
      </Modal>

      {/* ════════════════════════════════════════════
          MODALS — Pergerakan Aktif
          ════════════════════════════════════════════ */}

      {/* Modal Kembalikan Individual */}
      <Modal isOpen={!!returnIndModal} onClose={() => { setReturnIndModal(null); clearModalError(); }} errorMsg={modalError}
        title={`Pengembalian: ${returnIndModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setReturnIndModal(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleReturnInd}>Simpan</button></>}>
        <div className="form-group" style={{ background: '#fef9c3', border: '1px solid #fde047', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '14px', display: 'flex', gap: '8px' }}>
          <Camera size={18} style={{ flexShrink: 0, color: '#ca8a04' }} />
          <span>Foto kondisi barang saat dikembalikan <strong>wajib</strong> diunggah sebagai bukti serah terima.</span>
        </div>
        <div className="form-group">
          <PhotoUploadInput label="Foto Pengembalian" required value={returnIndForm.foto} onChange={file => setReturnIndForm({ ...returnIndForm, foto: file })} />
        </div>
        <div className="form-group">
          <label className="form-label">Kondisi Fisik Barang Saat Dikembalikan *</label>
          <select className="form-control" value={returnIndForm.kondisi_kembali_id} onChange={e => {
            const val = e.target.value;
            const kObj = kondisiK.find(k => String(k.id) === val);
            let nextStatusId = '';
            if (kObj) {
              if (kObj.kode === 'normal') nextStatusId = kondisiA.find(a => a.kode === 'tersedia_baru')?.id || '';
              else if (['rusak_ringan', 'hilang_komponen'].includes(kObj.kode)) nextStatusId = kondisiA.find(a => a.kode === 'rusak_ringan')?.id || '';
              else nextStatusId = kondisiA.find(a => a.kode === 'rusak_berat')?.id || '';
            }
            setReturnIndForm({ ...returnIndForm, kondisi_kembali_id: val, status_setelah_kembali_id: nextStatusId });
          }}>
            <option value="">Pilih kondisi fisik</option>
            {kondisiK.map(k => <option key={k.id} value={k.id}>{k.nilai}</option>)}
          </select>
        </div>
        <div className="form-group"><label className="form-label">Catatan</label><textarea className="form-control" rows="2" value={returnIndForm.catatan_kondisi} onChange={e => setReturnIndForm({ ...returnIndForm, catatan_kondisi: e.target.value })} /></div>
      </Modal>

      {/* Modal Kembalikan Bulk */}
      <Modal isOpen={!!returnBulkModal} onClose={() => { setReturnBulkModal(null); clearModalError(); }} errorMsg={modalError}
        title={`Kembalikan — ${returnBulkModal?.nama_aset}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setReturnBulkModal(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleReturnBulk}>Proses Pengembalian</button></>}>
        <p style={{ marginBottom: '16px', fontSize: '14px', color: 'var(--text-secondary)' }}>
          Dipinjam: <strong>{returnBulkModal?.jumlah_dipinjam} {returnBulkModal?.satuan_nama || 'unit'}</strong>. Masukkan jumlah yang berhasil dikembalikan.
        </p>
        <div className="form-group">
          <label className="form-label">Jumlah Dikembalikan *</label>
          <input type="number" className="form-control" min="1" max={returnBulkModal?.jumlah_dipinjam}
            value={returnBulkForm.jumlah_kembali} onChange={e => setReturnBulkForm({ ...returnBulkForm, jumlah_kembali: e.target.value })} placeholder={`Maks: ${returnBulkModal?.jumlah_dipinjam}`} />
          {returnBulkForm.jumlah_kembali && Number(returnBulkForm.jumlah_kembali) < Number(returnBulkModal?.jumlah_dipinjam) && (
            <div style={{ marginTop: '8px', padding: '8px 12px', background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '6px', color: '#b91c1c', fontSize: '13px' }}>
              Perhatian: {Number(returnBulkModal?.jumlah_dipinjam) - Number(returnBulkForm.jumlah_kembali)} unit tidak kembali/hilang.
            </div>
          )}
        </div>
        <div className="form-group"><label className="form-label">Catatan Tambahan</label><textarea className="form-control" value={returnBulkForm.catatan} onChange={e => setReturnBulkForm({ ...returnBulkForm, catatan: e.target.value })} rows="3" /></div>
        <div className="form-group"><PhotoUploadInput label="Foto Pengembalian (Wajib)" required value={returnBulkForm.foto} onChange={f => setReturnBulkForm({ ...returnBulkForm, foto: f })} /></div>
      </Modal>

      {/* Modal Ambil Barang */}
      <Modal isOpen={!!pickupModal} onClose={() => { setPickupModal(null); setPickupFoto(null); clearModalError(); }} errorMsg={modalError}
        title={`Ambil Barang: ${pickupModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setPickupModal(null); setPickupFoto(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handlePickup}><Camera size={14} /> Konfirmasi Pengambilan</button></>}>
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '14px' }}>
          <strong>Pengajuan telah disetujui.</strong><br />Silakan ambil barang dari gudang, foto barang tersebut, lalu unggah fotonya di sini sebagai bukti pengambilan.
        </div>
        <div className="form-group"><PhotoUploadInput label="Foto Bukti Pengambilan Barang" required value={pickupFoto} onChange={file => setPickupFoto(file)} /></div>
      </Modal>

      {/* Modal Perpanjang */}
      <Modal isOpen={!!extendModal} onClose={() => { setExtendModal(null); clearModalError(); }} errorMsg={modalError}
        title={`Perpanjang: ${extendModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setExtendModal(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleExtend}>Simpan</button></>}>
        <div className="form-group"><label className="form-label">Tanggal Kembali Baru *</label><input type="date" className="form-control" value={extendForm.tanggal_rencana_kembali_baru} onChange={e => setExtendForm({ tanggal_rencana_kembali_baru: e.target.value })} /></div>
      </Modal>

      {/* Modal Edit Individual */}
      <Modal isOpen={!!editIndModal} onClose={() => { setEditIndModal(null); clearModalError(); }} errorMsg={modalError}
        title={`Ubah Data: ${editIndModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setEditIndModal(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleEditInd}>Simpan</button></>}>
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <label className="form-label">Nama PIC *</label>
          <select className="form-control" value={editIndForm.pic_user_id} onChange={e => {
            const uid = e.target.value;
            const u = usersList.find(u => String(u.id) === uid);
            setEditIndForm({ ...editIndForm, pic_user_id: uid, nama_pic: u ? u.nama_lengkap : '', departemen_pic: u ? (u.divisi_nama || u.role_label || '') : '' });
          }}>
            <option value="">— Pilih Pengguna —</option>
            {usersList.map(u => <option key={u.id} value={u.id}>{u.nama_lengkap} ({u.role_label || u.role_kode})</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: '20px' }}>
          <label className="form-label">Departemen / Divisi</label>
          <input type="text" className="form-control" value={editIndForm.departemen_pic} readOnly style={{ background: 'var(--surface-container)', color: 'var(--text-secondary)', cursor: 'not-allowed' }} />
        </div>
        <div className="form-group"><label className="form-label">Keterangan</label><textarea className="form-control" rows="3" value={editIndForm.tujuan_peminjaman} onChange={e => setEditIndForm({ ...editIndForm, tujuan_peminjaman: e.target.value })} /></div>
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Lokasi Penggunaan</label>
            <select className="form-control" value={editIndForm.lokasi_pemasangan_id} onChange={e => setEditIndForm({ ...editIndForm, lokasi_pemasangan_id: e.target.value })}>
              <option value="">Opsional</option>{locations.map(l => <option key={l.id} value={l.id}>{l.nama_lokasi}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Tgl. Rencana Kembali</label>
            <input type="date" className="form-control" value={editIndForm.tanggal_rencana_kembali} onChange={e => setEditIndForm({ ...editIndForm, tanggal_rencana_kembali: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* Modal Edit Bulk */}
      <Modal isOpen={!!editBulkModal} onClose={() => { setEditBulkModal(null); clearModalError(); }} errorMsg={modalError}
        title={`Ubah Data: ${editBulkModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setEditBulkModal(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleEditBulk}>Simpan</button></>}>
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <label className="form-label">Nama PIC *</label>
          <select className="form-control" value={editBulkForm.pic_user_id} onChange={e => {
            const uid = e.target.value;
            const u = usersList.find(u => String(u.id) === uid);
            setEditBulkForm({ ...editBulkForm, pic_user_id: uid, nama_pic: u ? u.nama_lengkap : '', departemen_pic: u ? (u.divisi_nama || u.role_label || '') : '' });
          }}>
            <option value="">— Pilih Pengguna —</option>
            {usersList.map(u => <option key={u.id} value={u.id}>{u.nama_lengkap} ({u.role_label || u.role_kode})</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: '20px' }}>
          <label className="form-label">Departemen / Divisi</label>
          <input type="text" className="form-control" value={editBulkForm.departemen_pic} readOnly style={{ background: 'var(--surface-container)', color: 'var(--text-secondary)', cursor: 'not-allowed' }} />
        </div>
        <div className="form-group"><label className="form-label">Keterangan</label><textarea className="form-control" rows="3" value={editBulkForm.tujuan_peminjaman} onChange={e => setEditBulkForm({ ...editBulkForm, tujuan_peminjaman: e.target.value })} /></div>
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Lokasi Penggunaan</label>
            <select className="form-control" value={editBulkForm.lokasi_pemasangan_id} onChange={e => setEditBulkForm({ ...editBulkForm, lokasi_pemasangan_id: e.target.value })}>
              <option value="">Opsional</option>{locations.map(l => <option key={l.id} value={l.id}>{l.nama_lokasi}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Catatan Tambahan</label>
            <input type="text" className="form-control" value={editBulkForm.catatan} onChange={e => setEditBulkForm({ ...editBulkForm, catatan: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* Modal Selesaikan Pemasangan */}
      <Modal isOpen={!!finishInstallModal} onClose={() => { setFinishInstallModal(null); setFinishInstallFoto(null); clearModalError(); }} errorMsg={modalError}
        title={`Selesaikan Pemasangan: ${finishInstallModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-secondary" onClick={() => { setFinishInstallModal(null); setFinishInstallFoto(null); clearModalError(); }}>Batal</button><button className="btn btn-primary" onClick={handleFinishInstall}><Camera size={14} /> Submit Bukti Pemasangan</button></>}>
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '14px' }}>
          <strong>🔧 Pemasangan Selesai?</strong><br />Silakan unggah foto bukti bahwa aset telah berhasil dipasang di lokasi.
        </div>
        <div className="form-group"><PhotoUploadInput label="Foto Bukti Terpasang" required value={finishInstallFoto} onChange={file => setFinishInstallFoto(file)} /></div>
      </Modal>

      {/* Modal Verifikasi Pemasangan */}
      <Modal isOpen={!!verifyInstallModal} onClose={() => { setVerifyInstallModal(null); clearModalError(); }} errorMsg={modalError}
        title={`Verifikasi Pemasangan: ${verifyInstallModal?.kode_peminjaman}`}
        footer={<><button className="btn btn-danger" onClick={() => handleVerifyInstall('reject', prompt('Masukkan alasan penolakan:'))}><XCircle size={14} /> Tolak (Minta Ulang)</button><button className="btn btn-success" onClick={() => handleVerifyInstall('approve')}><CheckCircle size={14} /> Setujui (Selesai)</button></>}>
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '14px' }}>
          <strong>✅ Operator telah mengunggah bukti pemasangan.</strong><br />Silakan verifikasi foto bukti berikut. Jika disetujui, transaksi ini akan selesai.
        </div>
        {verifyInstallModal?.foto_pengembalian && (
          <div style={{ textAlign: 'center', marginBottom: '16px' }}>
            <img src={getFileUrl(verifyInstallModal.foto_pengembalian)} alt="Bukti Pemasangan" onError={imageOnError} style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
          </div>
        )}
      </Modal>

      {/* Modal Detail Pergerakan Aktif */}
      <Modal isOpen={!!loanDetailModal} onClose={() => setLoanDetailModal(null)}
        title={loanDetailModal ? `📋 Detail Pergerakan: ${loanDetailModal.kode_peminjaman}` : 'Detail'} size="lg" footer={null}>
        {loanDetailModal && <LoanDetailView loan={loanDetailModal} />}
      </Modal>

      {/* Konfirmasi Hapus */}
      <ConfirmDialog isOpen={!!confirmDelete} variant="danger" title="Hapus Data Pergerakan?"
        message={`Data pergerakan "${confirmDelete?.kode_peminjaman}" akan dihapus permanen. Aksi ini tidak dapat dibatalkan.`}
        confirmText="Ya, Hapus" onConfirm={handleDeleteConfirm} onCancel={() => setConfirmDelete(null)} />
    </div>
  );
}
