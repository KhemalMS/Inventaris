import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLocation } from 'react-router-dom';
import { useToast } from '../contexts/ToastContext';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import Badge from '../components/common/Badge';
import FotoViewer from '../components/common/FotoViewer';
import PhotoUploadInput from '../components/common/PhotoUploadInput';
import {
  Plus, Check, CheckCircle, X, Calendar, CalendarCheck,
  AlertTriangle, ShoppingCart, Clock, Search, Package, Layers, Loader, Eye, UserCircle, RotateCcw, Camera,
  ClipboardList, User
} from 'lucide-react';

import KebabMenu from '../components/common/KebabMenu';

const statusConfig = {
  aktif:      { label: 'Aktif / Terjadwal', kode: 'primary',  icon: Calendar },
  digunakan:  { label: 'Sedang Digunakan',  kode: 'warning',  icon: ShoppingCart },
  dibatalkan: { label: 'Dibatalkan',        kode: 'error',    icon: X },
  diajukan:   { label: 'Menunggu Persetujuan', kode: 'warning', icon: Clock },
  ditolak:    { label: 'Ditolak',           kode: 'error',    icon: X },
  selesai:    { label: 'Selesai',           kode: 'success',  icon: CheckCircle },
};

export default function BookingPage() {
  const { hasRole, user } = useAuth();
  const canManage = hasRole('admin_gudang', 'super_admin');
  const isOperator = hasRole('operator');
  const location = useLocation();

  // Operator dapat checkout booking yang asetnya dari divisi mereka sendiri
  const canCheckoutBooking = (b) => {
    if (canManage) return true;
    if (isOperator && user?.divisi_id) {
      // b.aset_divisi_id tersedia dari API /bookings
      return String(b.aset_divisi_id) === String(user.divisi_id) || String(b.divisi_id) === String(user.divisi_id);
    }
    return false;
  };

  const [bookings, setBookings]           = useState([]);
  const [loading, setLoading]             = useState(true);
  const [filterStatus, setFilterStatus]   = useState('aktif_terjadwal');
  const [search, setSearch]               = useState('');
  const [detailModal, setDetailModal]     = useState(null);
  const [message, setMessage]             = useState({ type: '', text: '' });
  const { showToast } = useToast();

  // Auto-open dari navigasi beranda
  useEffect(() => {
    if (location.state?.openDetail && !loading) {
      const item = location.state.openDetail;
      // Cari booking yang cocok dari daftar yang sudah dimuat
      const found = bookings.find(b => String(b.id) === String(item.id));
      setDetailModal(found || item);
      window.history.replaceState({}, '');
    }
  }, [location.state, loading, bookings]);

  // Modals
  const [createModal, setCreateModal]     = useState(false);
  const [cancelModal, setCancelModal]     = useState(null);   // booking object
  const [checkoutModal, setCheckoutModal] = useState(null);   // booking object
  const [fotoBookingModal, setFotoBookingModal] = useState(null); // booking yang fotonya dilihat

  // === UNIFIED CART STATE ===
  const [allAssets, setAllAssets]   = useState([]); // [{...asset, _tipe}]
  const [cart, setCart]             = useState([]); // [{asset, qty}]
  const [assetSearch, setAssetSearch] = useState('');

  const [pic, setPic] = useState({
    nama_pic: '', departemen_pic: '', kontak_pic: '', keperluan: '',
    tanggal_mulai: '', tanggal_selesai: ''
  });
  const [hariIniSaja, setHariIniSaja] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitResults, setSubmitResults] = useState([]); // [{label, ok, msg}]

  const [checkoutForm, setCheckoutForm] = useState({
    jenis_transaksi: 'peminjaman',
    tujuan_peminjaman: '',
    lokasi_pemasangan_id: '',
    catatan_lokasi_detail: ''
  });
  const [fotoCheckout, setFotoCheckout] = useState(null); // foto serah terima barang

  const [lokasi, setLokasi] = useState([]);

  // Return (pengembalian) modal — digunakan setelah checkout
  const [returnIndModal, setReturnIndModal]   = useState(null);
  const [returnIndForm, setReturnIndForm]     = useState({ kondisi_kembali_id: '', catatan_kondisi: '', status_setelah_kembali_id: '', foto: null });
  const [returnBulkModal, setReturnBulkModal] = useState(null);
  const [returnBulkForm, setReturnBulkForm]   = useState({ jumlah_kembali: '', catatan: '', foto: null });
  const [kondisiK, setKondisiK] = useState([]);
  const [kondisiA, setKondisiA] = useState([]);
  // Map dari booking_id → loan (untuk tombol kembalikan / selesaikan pemasangan)
  const [loanByBookingId, setLoanByBookingId] = useState({});

  // Modal Selesaikan Pemasangan (operator upload foto terpasang)
  const [finishInstallModal, setFinishInstallModal] = useState(null);
  const [finishInstallFoto, setFinishInstallFoto]   = useState(null);
  // Modal Verifikasi Pemasangan (admin approve/reject)
  const [verifyInstallModal, setVerifyInstallModal] = useState(null);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [bookingsRes, indRes, bulkRes, locRes, loansIndRes, loansBulkRes, kKRes, kARes] = await Promise.all([
        api.get('/bookings'),
        api.get('/assets/individual'),
        api.get('/assets/bulk'),
        api.get('/master/lokasi'),
        api.get('/loans'),
        api.get('/loans/bulk'),
        api.get('/config/dropdown/kondisi_kembali'),
        api.get('/config/dropdown/kondisi_aset'),
      ]);
      setBookings(bookingsRes.data.data);
      const ind = indRes.data.data.filter(a => ['tersedia_baru', 'tersedia_lama', 'rusak_ringan'].includes(a.kondisi_kode)).map(a => ({ ...a, _tipe: 'individual' }));
      const bulk = bulkRes.data.data.filter(a => a.stok_tersedia > 0).map(a => ({ ...a, _tipe: 'bulk' }));
      setAllAssets([...ind, ...bulk]);
      setLokasi(locRes.data.data || []);
      setKondisiK(kKRes.data.data || []);
      setKondisiA((kARes.data.data || []).filter(k => ['tersedia_baru', 'tersedia_lama', 'rusak_ringan', 'rusak_berat'].includes(k.kode)));

      // Buat peta booking_id → loan untuk menghubungkan booking "digunakan" ke loan aktifnya
      const allLoans = [
        ...(loansIndRes.data.data || []).map(l => ({ ...l, _tipe: 'individual' })),
        ...(loansBulkRes.data.data || []).map(l => ({ ...l, _tipe: 'bulk' })),
      ].filter(l => ['aktif', 'kembali_sebagian', 'menunggu_verifikasi'].includes(l.status) && l.booking_id);

      const byBookingId = {};
      allLoans.forEach(l => { byBookingId[String(l.booking_id)] = l; });
      setLoanByBookingId(byBookingId);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const showMsg = (type, text) => showToast(type, text);
  const [modalError, setModalError] = useState('');
  const showModalError = (text) => setModalError(text);
  const clearModalError = () => setModalError('');

  // ── Search result (untuk modal buat booking) ──
  const searchResults = useMemo(() => {
    if (!assetSearch.trim()) return [];
    const q = assetSearch.toLowerCase();
    const inCart = new Set(cart.map(c => `${c.asset._tipe}-${c.asset.id}`));
    return allAssets.filter(a => {
      if (inCart.has(`${a._tipe}-${a.id}`)) return false;
      return (
        (a.kode_aset || '').toLowerCase().includes(q) ||
        a.nama_aset.toLowerCase().includes(q) ||
        (a.spesifikasi || '').toLowerCase().includes(q) ||
        (a.serial_number || '').toLowerCase().includes(q) ||
        (a.nama_kategori || '').toLowerCase().includes(q)
      );
    }).slice(0, 10);
  }, [assetSearch, allAssets, cart]);

  // ── Filter lokal untuk tabel utama ──
  const isDateToday = (d) => {
    const t = new Date(d); const n = new Date();
    return t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
  };
  const isDateOverdue = (d) => new Date(d) < new Date(new Date().setHours(0, 0, 0, 0));

  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      let matchStatus = false;

      if (filterStatus === 'aktif_terjadwal') {
        // Sembunyikan historis; hanya aktif/digunakan/diajukan
        if (['selesai', 'dibatalkan', 'ditolak'].includes(b.status)) return false;
        matchStatus = b.status === 'aktif' || b.status === 'digunakan';
      } else if (filterStatus === 'diajukan') {
        if (['selesai', 'dibatalkan', 'ditolak'].includes(b.status)) return false;
        matchStatus = b.status === 'diajukan';
      } else if (filterStatus === 'siap_diambil') {
        if (['selesai', 'dibatalkan', 'ditolak'].includes(b.status)) return false;
        matchStatus = b.status === 'aktif' && (isDateToday(b.tanggal_mulai) || isDateOverdue(b.tanggal_mulai));
      } else if (filterStatus === 'kadaluarsa') {
        // Tampilkan booking yang dibatalkan (termasuk auto-expire)
        matchStatus = b.status === 'dibatalkan' || b.status === 'ditolak';
      } else {
        if (['selesai', 'dibatalkan', 'ditolak'].includes(b.status)) return false;
        matchStatus = true;
      }

      const q = search.toLowerCase();
      const matchSearch = !q || (
        (b.nama_aset || '').toLowerCase().includes(q) ||
        (b.nama_pic || '').toLowerCase().includes(q) ||
        (b.departemen_pic || '').toLowerCase().includes(q) ||
        (b.keperluan || '').toLowerCase().includes(q)
      );
      return matchStatus && matchSearch;
    });
  }, [bookings, filterStatus, search]);


  const addToCart = (asset) => {
    setCart(c => [...c, { asset, qty: asset._tipe === 'bulk' ? 1 : 1, jenis_transaksi: 'peminjaman' }]);
    setAssetSearch('');
  };

  const removeFromCartIdx = (idx) => setCart(c => c.filter((_, i) => i !== idx));
  const updateCartQty = (idx, val) => setCart(c => c.map((item, i) => i === idx ? { ...item, qty: parseFloat(val) || 0 } : item));
  const updateCartJenis = (idx, val) => setCart(c => c.map((item, i) => i === idx ? { ...item, jenis_transaksi: val } : item));

  const resetForm = () => {
    setCart([]); setAssetSearch('');
    setPic({ nama_pic: '', departemen_pic: '', kontak_pic: '', keperluan: '', tanggal_mulai: '', tanggal_selesai: '' });
    setHariIniSaja(false);
    setSubmitResults([]);
    clearModalError();
  };

  /* ── Buat Booking Batch ── */
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (cart.length === 0) return;
    // Validasi → tampilkan error spesifik agar user tahu persis field apa yang kurang
    const missing = [];
    if (!pic.nama_pic) missing.push('Nama PIC');
    if (!pic.departemen_pic) missing.push('Instansi / Departemen PIC');
    if (!pic.kontak_pic) missing.push('No. Handphone PIC');
    if (!pic.tanggal_mulai) missing.push('Tanggal Mulai');
    if (!pic.tanggal_selesai) missing.push('Tanggal Selesai');
    if (!pic.keperluan) missing.push('Tujuan Penggunaan');

    if (missing.length > 0) {
      showModalError(`Gagal menyimpan: Kolom ${missing.join(', ')} wajib diisi.`);
      return;
    }
    for (const item of cart) {
      if (item.asset._tipe === 'bulk' && (!item.qty || item.qty <= 0)) {
        showModalError(`Masukkan jumlah untuk "${item.asset.nama_aset}".`);
        return;
      }
    }
    clearModalError();
    setSubmitting(true);
    const results = [];

    for (const item of cart) {
      const label = item.asset.nama_aset;
      try {
        await api.post('/bookings', {
          tipe_aset: item.asset._tipe,
          aset_id: item.asset.id,
          jumlah_bulk: item.qty,
          tanggal_mulai: pic.tanggal_mulai,
          tanggal_selesai: pic.tanggal_selesai,
          nama_pic: pic.nama_pic,
          departemen_pic: pic.departemen_pic,
          kontak_pic: pic.kontak_pic,
          keperluan: pic.keperluan,
          jenis_transaksi: item.jenis_transaksi,
        });
        results.push({ label, ok: true, msg: 'Berhasil ✓' });
      } catch (err) {
        results.push({ label, ok: false, msg: err.response?.data?.error || 'Gagal' });
      }
    }

    setSubmitResults(results);
    setSubmitting(false);

    const allOk = results.every(r => r.ok);
    if (allOk) {
      showMsg('success', `${results.length} aset berhasil diajukan.`);
      setTimeout(() => { setCreateModal(false); resetForm(); loadData(); }, 1500);
    } else {
      showMsg('error', 'Beberapa aset gagal diajukan. Periksa detail di bawah.');
      loadData();
    }
  };

  /* ── Checkout: Ambil Barang ── */
  const handleCheckout = async () => {
    if (!checkoutModal) return;
    try {
      if (!checkoutForm.tujuan_peminjaman) { showModalError('Tujuan penggunaan wajib diisi.'); return; }
      if (checkoutModal.tipe_aset === 'individual' && !checkoutForm.lokasi_pemasangan_id) { showModalError('Lokasi penggunaan wajib diisi.'); return; }
      if (!fotoCheckout) { showModalError('Foto serah terima barang wajib diunggah.'); return; }
      clearModalError();
      const fd = new FormData();
      Object.entries(checkoutForm).forEach(([k, v]) => {
        if (v !== '') fd.append(k, v);
      });
      fd.append('foto_checkout', fotoCheckout);
      const res = await api.post(`/bookings/${checkoutModal.id}/checkout`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', `${res.data.message} Lihat detail di menu Pergerakan Aset.`);
      setCheckoutModal(null);
      setFotoCheckout(null);
      clearModalError();
      resetCheckoutForm();
      loadData();
    } catch (err) {
      showModalError(err.response?.data?.error || 'Checkout gagal.');
    }
  };

  /* ── Batalkan Booking ── */
  const handleCancel = async () => {
    if (!cancelModal) return;
    try {
      clearModalError();
      await api.put(`/bookings/${cancelModal.id}/cancel`);
      showMsg('success', 'Booking dibatalkan. Stok/status aset telah dipulihkan.');
      setCancelModal(null);
      loadData();
    } catch (err) {
      showModalError(err.response?.data?.error || 'Pembatalan gagal.');
    }
  };

  /* ── Persetujuan Booking (Admin only — ditangani di Pergerakan Aset) ── */

  /* ── Selesaikan Pemasangan (operator submit foto terpasang) ── */
  const handleFinishInstall = async () => {
    try {
      if (!finishInstallFoto) { showModalError('Foto bukti barang terpasang wajib diunggah.'); return; }
      clearModalError();
      const fd = new FormData();
      fd.append('foto', finishInstallFoto);
      const isBulk = finishInstallModal._tipe === 'bulk';
      await api.post(`/loans${isBulk ? '/bulk' : ''}/${finishInstallModal.id}/finish-install`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showMsg('success', 'Bukti pemasangan berhasil dikirim. Menunggu verifikasi Admin.');
      setFinishInstallModal(null); setFinishInstallFoto(null); clearModalError(); loadData();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal mengirim bukti pemasangan.'); }
  };

  /* ── Verifikasi Pemasangan (admin approve/reject) ── */
  const handleVerifyInstall = async (action) => {
    try {
      const isBulk = verifyInstallModal._tipe === 'bulk';
      await api.put(`/loans${isBulk ? '/bulk' : ''}/${verifyInstallModal.id}/verify-install`, { action });
      showMsg('success', action === 'approve' ? 'Pemasangan diverifikasi & selesai.' : 'Pemasangan ditolak, operator perlu foto ulang.');
      setVerifyInstallModal(null); clearModalError(); loadData();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal verifikasi pemasangan.'); }
  };

  /* ── Kembalikan Barang (Individual) ── */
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
      showMsg('success', 'Pengembalian berhasil dicatat.');
      setReturnIndModal(null); clearModalError(); loadData();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal memproses pengembalian.'); }
  };

  /* ── Kembalikan Barang (Bulk) ── */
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
      showMsg('success', 'Pengembalian berhasil dicatat.');
      setReturnBulkModal(null); clearModalError(); loadData();
    } catch (err) { showModalError(err.response?.data?.error || 'Gagal memproses pengembalian.'); }
  };

  const resetCheckoutForm = () => {
    setCheckoutForm({
      jenis_transaksi: 'peminjaman', tujuan_peminjaman: '',
      lokasi_pemasangan_id: '', catatan_lokasi_detail: ''
    });
  };

  // Update foto checkout (admin only)
  const handleUpdateFotoBooking = async (file, bookingId) => {
    try {
      const fd = new FormData();
      fd.append('foto_checkout', file);
      const res = await api.put(`/bookings/${bookingId}/foto`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, foto_checkout: res.data.foto_checkout } : b));
      if (fotoBookingModal?.id === bookingId) setFotoBookingModal(prev => ({ ...prev, foto_checkout: res.data.foto_checkout }));
      showMsg('success', 'Foto serah terima berhasil diganti.');
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal mengganti foto.');
    }
  };

  const formatDate = (val) =>
    new Date(val).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

  const isToday = (tanggal_mulai) => {
    const t = new Date(tanggal_mulai);
    const n = new Date();
    return t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
  };
  const isOverdue = (tanggal_mulai) => new Date(tanggal_mulai) < new Date(new Date().setHours(0, 0, 0, 0));

  const canCheckout = (b) => b.status === 'aktif' && (isToday(b.tanggal_mulai) || isOverdue(b.tanggal_mulai));

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>event</span> Pengajuan Penggunaan Aset
          </h2>
        </div>
        {user?.role_kode !== 'manajemen' && (
          <button
            className="btn-outline"
            onClick={() => setCreateModal(true)}
          >
            <Plus size={16} style={{ color: 'var(--primary)' }} /> Buat Pengajuan Penggunaan
          </button>
        )}
      </div>



      {/* ── Search & Filter ── */}
      <div className="filter-bar">
        <div className="filter-bar-row">
          <div className="search-input-wrap">
            <Search size={18} />
            <input
              type="text" className="form-control"
              placeholder="Cari berdasarkan nama aset, pemohon, atau keperluan..."
              value={search} onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="filter-pills">
            {[
              { id: 'aktif_terjadwal', label: 'Aktif & Terjadwal' },
              { id: 'diajukan',        label: 'Menunggu Persetujuan' },
              { id: 'siap_diambil',   label: 'Siap Diambil' },
              { id: 'kadaluarsa',     label: 'Dibatalkan / Ditolak' },
            ].map(f => (
              <button key={f.id} onClick={() => setFilterStatus(f.id)}
                className={`filter-pill-btn ${filterStatus === f.id ? 'active' : ''}`}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>



      {/* ── Tabel Booking ── */}
      <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nama Aset</th>
              <th>PEMOHON</th>
              <th>Keperluan</th>
              <th>JADWAL</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filteredBookings.length === 0 ? (
              <tr><td colSpan={6} className="empty-state">
                {bookings.length === 0 ? 'Belum ada booking.' : 'Tidak ada hasil yang cocok.'}
              </td></tr>
            ) : filteredBookings.map(b => (
              <tr key={b.id}>
                {/* Nama Aset + Kode Aset */}
                <td>
                  <div style={{ fontWeight: '600', fontSize: '14px' }}>{b.nama_aset}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {b.kode_aset || '—'}
                    {b.tipe_aset === 'bulk' && <span style={{ marginLeft: '6px' }}>· {b.jumlah_bulk} unit</span>}
                  </div>
                </td>
                {/* PIC */}
                <td>
                  <strong style={{ fontSize: '14px' }}>{b.nama_pic}</strong><br />
                  <span style={{ fontSize: '12px', color: '#666' }}>{b.departemen_pic || '-'}</span>
                </td>
                {/* Keperluan */}
                <td style={{ maxWidth: '180px', fontSize: '13px', color: 'var(--text-secondary)' }}>{b.keperluan}</td>
                {/* Tanggal */}
                <td style={{ fontSize: '13px', whiteSpace: 'nowrap' }}>
                  <strong>{formatDate(b.tanggal_mulai)}</strong><br />
                  <span style={{ color: '#888' }}>s/d {formatDate(b.tanggal_selesai)}</span>
                </td>
                {/* Status */}
                <td>
                  <Badge kode={statusConfig[b.status]?.kode || 'neutral'} label={statusConfig[b.status]?.label || b.status} />
                  {b.status === 'aktif' && canCheckout(b) && (
                    <div style={{ marginTop: '4px', fontSize: '11px', color: '#ea580c', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                      <Clock size={10} /> Siap diambil
                    </div>
                  )}
                </td>
                {/* Aksi */}
                <td>
                  <div className="btn-group">
                    <button className="btn btn-sm btn-action-view tooltip" data-tooltip="Lihat Detail"
                      onClick={() => setDetailModal(b)}>
                      <Eye size={14} />
                    </button>
                    {/* Ambil Barang — hanya aktif + canCheckout + canManage atau operator divisi sama */}
                    {canCheckoutBooking(b) && b.status === 'aktif' && canCheckout(b) && (
                      <button className="btn btn-sm btn-action-primary tooltip" data-tooltip="Ambil Barang"
                        onClick={() => { setCheckoutModal(b); setCheckoutForm(prev => ({ ...prev, tujuan_peminjaman: b.keperluan })); }}>
                        <ShoppingCart size={14} />
                      </button>
                    )}
                    {/* Aksi untuk booking DIGUNAKAN — beda antara peminjaman & pemasangan */}
                    {b.status === 'digunakan' && loanByBookingId[String(b.id)] && (() => {
                      const loan = loanByBookingId[String(b.id)];
                      const isPemasangan = loan.jenis_transaksi === 'pemasangan';

                      // Operator / pemilik: tombol Selesaikan Pemasangan (status aktif)
                      if (isPemasangan && loan.status === 'aktif') {
                        return (
                          <button className="btn btn-sm btn-action-primary tooltip" data-tooltip="Selesaikan Pemasangan"
                            onClick={() => { setFinishInstallModal(loan); setFinishInstallFoto(null); clearModalError(); }}>
                            <Camera size={14} />
                          </button>
                        );
                      }
                      // Admin: tombol Verifikasi Pemasangan (status menunggu_verifikasi)
                      if (isPemasangan && loan.status === 'menunggu_verifikasi' && canManage) {
                        return (
                          <button className="btn btn-sm btn-action-success tooltip" data-tooltip="Verifikasi Pemasangan"
                            onClick={() => { setVerifyInstallModal(loan); clearModalError(); }}>
                            <CheckCircle size={14} />
                          </button>
                        );
                      }
                      // Peminjaman biasa: tombol Kembalikan
                      if (!isPemasangan) {
                        return (
                          <button className="btn btn-sm btn-action-warning tooltip" data-tooltip="Kembalikan Barang"
                            onClick={() => {
                              if (loan._tipe === 'individual') {
                                setReturnIndModal(loan);
                                setReturnIndForm({ kondisi_kembali_id: '', catatan_kondisi: '', status_setelah_kembali_id: '', foto: null });
                              } else {
                                setReturnBulkModal(loan);
                                setReturnBulkForm({ jumlah_kembali: loan.jumlah_dipinjam, catatan: '', foto: null });
                              }
                            }}>
                            <RotateCcw size={14} />
                          </button>
                        );
                      }
                      return null;
                    })()}
                    {/* Batalkan — hanya status aktif + canManage */}
                    {canManage && b.status === 'aktif' && (
                      <button className="btn btn-sm btn-action-delete tooltip" data-tooltip="Batalkan Booking"
                        onClick={() => setCancelModal(b)}>
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── MOBILE CARD VIEW ── */}
      <div className="asset-card-view">
        {filteredBookings.length === 0 ? (
          <div className="empty-state">
            <p>{bookings.length === 0 ? 'Belum ada booking.' : 'Tidak ada hasil yang cocok.'}</p>
          </div>
        ) : filteredBookings.map(b => (
          <div key={`mc-book-${b.id}`} className="mc-card">
            <div className="mc-card-header">
              <div className="mc-card-title-wrap">
                <div style={{ width: '24px', height: '24px', borderRadius: '6px', background: 'rgba(0,103,99,0.1)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Calendar size={14} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="mc-card-title">{b.nama_aset}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {b.kode_aset || '—'} {b.tipe_aset === 'bulk' && <span style={{ marginLeft: '4px', fontWeight: 'bold' }}>· {b.jumlah_bulk} unit</span>}
                  </span>
                </div>
              </div>
              
              <KebabMenu actions={[
                { label: 'Lihat Detail', icon: <Eye size={14} />, variant: 'view', onClick: () => setDetailModal(b) },
                { label: 'Ambil Barang', icon: <ShoppingCart size={14} />, variant: 'primary', show: canCheckoutBooking(b) && b.status === 'aktif' && canCheckout(b), onClick: () => { setCheckoutModal(b); setCheckoutForm(prev => ({ ...prev, tujuan_peminjaman: b.keperluan })); } },
                { label: 'Selesaikan Pemasangan', icon: <Camera size={14} />, variant: 'primary',
                  show: b.status === 'digunakan' && !!loanByBookingId[String(b.id)] && loanByBookingId[String(b.id)].jenis_transaksi === 'pemasangan' && loanByBookingId[String(b.id)].status === 'aktif',
                  onClick: () => { const loan = loanByBookingId[String(b.id)]; setFinishInstallModal(loan); setFinishInstallFoto(null); clearModalError(); } },
                { label: 'Verifikasi Pemasangan', icon: <CheckCircle size={14} />, variant: 'success',
                  show: canManage && b.status === 'digunakan' && !!loanByBookingId[String(b.id)] && loanByBookingId[String(b.id)].jenis_transaksi === 'pemasangan' && loanByBookingId[String(b.id)].status === 'menunggu_verifikasi',
                  onClick: () => { const loan = loanByBookingId[String(b.id)]; setVerifyInstallModal(loan); clearModalError(); } },
                { label: 'Kembalikan Barang', icon: <RotateCcw size={14} />, variant: 'warning',
                  show: b.status === 'digunakan' && !!loanByBookingId[String(b.id)] && loanByBookingId[String(b.id)].jenis_transaksi !== 'pemasangan',
                  onClick: () => {
                  const loan = loanByBookingId[String(b.id)];
                  if (!loan) return;
                  if (loan._tipe === 'individual') {
                    setReturnIndModal(loan);
                    setReturnIndForm({ kondisi_kembali_id: '', catatan_kondisi: '', status_setelah_kembali_id: '', foto: null });
                  } else {
                    setReturnBulkModal(loan);
                    setReturnBulkForm({ jumlah_kembali: loan.jumlah_dipinjam, catatan: '', foto: null });
                  }
                }},
                { label: 'Batalkan', icon: <X size={14} />, variant: 'delete', show: canManage && b.status === 'aktif', onClick: () => setCancelModal(b) },
              ]} />
            </div>
            
            <div className="mc-card-meta">
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{b.nama_pic}</span>
                <span>{b.departemen_pic || '-'}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', textAlign: 'right' }}>
                <span style={{ fontWeight: '600' }}>{formatDate(b.tanggal_mulai)}</span>
                <span>s/d {formatDate(b.tanggal_selesai)}</span>
              </div>
            </div>
            
            <div className="mc-card-footer">
              <Badge kode={statusConfig[b.status]?.kode || 'neutral'} label={statusConfig[b.status]?.label || b.status} />
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '140px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {b.keperluan}
              </span>
            </div>
            {b.status === 'aktif' && canCheckout(b) && (
              <div style={{ padding: '0 4px', marginTop: '4px', fontSize: '11px', color: '#ea580c', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={10} /> Siap diambil
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ─── Modal Buat Pengajuan ─────────────────────────────────── */}
      <Modal isOpen={createModal} onClose={() => { setCreateModal(false); resetForm(); }}
        title="Form Pengajuan Penggunaan Aset" size="xl"
        errorMsg={modalError}
        footer={
          submitResults.length > 0 && !submitting ? (
            <button className="btn btn-secondary" onClick={() => { setCreateModal(false); resetForm(); }}>Selesai &amp; Tutup</button>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: '500', textAlign: 'center', flex: '1 1 100%' }} className="booking-footer-text">
                <span style={{ background: 'var(--surface-container)', padding: '4px 12px', borderRadius: '12px' }}>{cart.length} Aset Akan Diajukan</span>
              </div>
              <div style={{ display: 'flex', gap: '8px', flex: '1 1 100%' }} className="booking-footer-buttons">
                <button className="btn btn-secondary" onClick={() => { setCreateModal(false); resetForm(); }} disabled={submitting} style={{ flex: 1 }}>Batal</button>
                <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting || cart.length === 0}
                  style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }}>
                  {submitting ? <><Loader size={15} style={{ animation: 'spin 1s linear infinite' }} /> Menyimpan…</> : <><CalendarCheck size={15} /> Simpan Pengajuan</>}
                </button>
              </div>
            </div>
          )
        }
      >
        {submitResults.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <p style={{ fontWeight: '600', marginBottom: '8px' }}>Hasil Proses:</p>
            {submitResults.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', borderRadius: '6px', marginBottom: '4px', background: r.ok ? '#f0fdf4' : '#fef2f2', color: r.ok ? '#166534' : '#991b1b', fontSize: '16px' }}>
                {r.ok ? <CheckCircle size={14} /> : <X size={14} />}
                <strong>{r.label}:</strong> {r.msg}
              </div>
            ))}
          </div>
        )}

        {submitResults.length === 0 && (
          <div className="booking-form-grid">
            {/* Kolom Kiri: Keranjang */}
            <div>
              <p style={{ fontWeight: '700', marginBottom: '10px', color: 'var(--text-primary)', fontSize: '16px' }}>
                🛒 Keranjang ({cart.length} item)
              </p>

              {/* Search box — seragam dengan halaman lain */}
              <div className="search-input-wrap" style={{ marginBottom: '12px' }}>
                <Search size={18} />
                <input
                  type="text" className="form-control"
                  placeholder="Ketik nama / kode / SN aset apa saja…"
                  style={{ paddingLeft: '40px', paddingRight: assetSearch ? '36px' : '12px' }}
                  value={assetSearch} onChange={e => setAssetSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && searchResults.length > 0) {
                      e.preventDefault();
                      addToCart(searchResults[0]);
                    }
                  }}
                />
                {assetSearch && (
                  <button onClick={() => setAssetSearch('')}
                    style={{ position: 'absolute', right: '10px', top: '10px', border: 'none', background: 'none', cursor: 'pointer', color: '#9ca3af', padding: 0 }}>
                    <X size={16} />
                  </button>
                )}

                {/* Dropdown hasil pencarian */}
                {searchResults.length > 0 && (
                  <div style={{ position: 'absolute', top: '110%', left: 0, right: 0, zIndex: 200, background: 'var(--surface-container-lowest)', border: '1px solid var(--border-color)', borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,.15)', maxHeight: '280px', overflowY: 'auto' }}>
                    {searchResults.map(asset => (
                      <button key={`${asset._tipe}-${asset.id}`} onClick={() => addToCart(asset)}
                        style={{ width: '100%', padding: '10px 14px', border: 'none', cursor: 'pointer', textAlign: 'left', background: 'none', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '10px' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container-high)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'none'}
                      >
                        {asset._tipe === 'individual'
                          ? <Package size={15} style={{ color: 'var(--icon-primary)', flexShrink: 0 }} />
                          : <Layers size={15} style={{ color: 'var(--icon-secondary)', flexShrink: 0 }} />
                        }
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: '600', fontSize: '14px', color: 'var(--on-surface)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{asset.nama_aset}</div>
                          <div style={{ fontSize: '12px', color: 'var(--on-surface-variant)', marginTop: '2px' }}>
                            {asset._tipe === 'individual'
                              ? `${asset.serial_number ? `SN: ${asset.serial_number}` : (asset.kode_aset ? `Kode: ${asset.kode_aset}` : 'Tanpa SN/Kode')} • Kondisi: ${asset.kondisi_nama}`
                              : `Sisa: ${asset.stok_tersedia} ${asset.satuan_nama}`
                            }
                          </div>
                        </div>
                        <span style={{ fontSize: '16px', background: asset._tipe === 'individual' ? 'rgba(0,103,99,0.10)' : 'rgba(57,102,99,0.10)', color: asset._tipe === 'individual' ? 'var(--icon-primary)' : 'var(--icon-secondary)', padding: '2px 6px', borderRadius: '4px', flexShrink: 0 }}>
                          {asset._tipe === 'individual' ? 'Satuan' : 'Massal'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {assetSearch.length > 1 && searchResults.length === 0 && (
                  <div style={{ position: 'absolute', top: '110%', left: 0, right: 0, zIndex: 200, background: 'var(--surface-container-lowest)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '14px', textAlign: 'center', fontSize: '16px', color: '#999' }}>
                    Tidak ada aset tersedia yang cocok dengan "{assetSearch}"
                  </div>
                )}
              </div>

              {/* Cart list */}
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px 0', color: '#999', fontSize: '16px', border: '2px dashed var(--border-color)', borderRadius: '8px' }}>
                  <ShoppingCart size={28} style={{ opacity: 0.3, marginBottom: '8px' }} /><br />
                  Cari dan tambahkan aset di atas
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '320px', overflowY: 'auto' }}>
                  <div style={{ fontSize: '16px', color: 'var(--primary)', fontStyle: 'italic', marginBottom: '4px' }}>
                    * Gunakan kotak pencarian di atas untuk menambah aset lainnya.
                  </div>
                  {cart.map((item, idx) => (
                    <div key={idx} style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '10px 12px', background: 'var(--surface-container-high)', position: 'relative' }}>
                      <button onClick={() => removeFromCartIdx(idx)} style={{ position: 'absolute', top: '6px', right: '6px', border: 'none', background: 'none', cursor: 'pointer', color: '#999' }}><X size={13} /></button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                        {item.asset._tipe === 'individual'
                          ? <Package size={13} style={{ color: 'var(--icon-primary)' }} />
                          : <Layers size={13} style={{ color: 'var(--icon-secondary)' }} />
                        }
                        <span style={{ fontWeight: '600', fontSize: '16px', paddingRight: '20px' }}>{item.asset.nama_aset}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <label style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Jenis:</label>
                          <select className="form-control" style={{ height: '28px', fontSize: '13px', padding: '0 8px', width: 'auto' }}
                            value={item.jenis_transaksi} onChange={e => updateCartJenis(idx, e.target.value)}>
                            <option value="peminjaman">Peminjaman</option>
                            <option value="pemasangan">Pemasangan</option>
                          </select>
                        </div>
                        {item.asset._tipe === 'bulk' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <label style={{ fontSize: '13px', color: 'var(--text-secondary)', marginLeft: '8px' }}>Jml:</label>
                            <input type="number" step="1" min="1" max={item.asset.stok_tersedia} className="form-control" style={{ height: '28px', fontSize: '13px', width: '60px', padding: '0 8px' }}
                              value={item.qty || ''}
                              onKeyDown={e => ['-', '+', '.', 'e'].includes(e.key) && e.preventDefault()}
                              onChange={e => updateCartQty(idx, Math.max(1, Math.floor(Number(e.target.value))) || '')} placeholder="0" />
                            <span style={{ fontSize: '13px', color: '#999' }}>{item.asset.satuan_nama}</span>
                            <span style={{ fontSize: '12px', color: '#999', marginLeft: 'auto' }}>(Maks: {item.asset.stok_tersedia})</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Kolom Kanan: Data Booking */}
            <div>
              <p style={{ fontWeight: '700', margin: '0 0 10px', color: 'var(--text-primary)', fontSize: '16px' }}>
                📅 Data Booking &amp; PIC
              </p>

              {/* ── Shortcut pills ── */}
              {(() => {
                const todayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
                const toggleHariIni = () => {
                  if (hariIniSaja) {
                    setHariIniSaja(false);
                    setPic(p => ({ ...p, tanggal_mulai: '', tanggal_selesai: '' }));
                  } else {
                    setHariIniSaja(true);
                    setPic(p => ({ ...p, tanggal_mulai: todayStr, tanggal_selesai: todayStr }));
                  }
                };
                const isDataAkunAktif = !!(user?.nama_lengkap) && pic.nama_pic === user.nama_lengkap;
                const toggleDataAkun = () => {
                  if (isDataAkunAktif) {
                    setPic(p => ({ ...p, nama_pic: '', departemen_pic: '', kontak_pic: '' }));
                  } else {
                    setPic(p => ({ ...p, nama_pic: user?.nama_lengkap || '', departemen_pic: user?.divisi_nama || user?.departemen || '', kontak_pic: user?.no_telepon || '' }));
                  }
                };
                const pillStyle = (active) => ({
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '5px 12px', borderRadius: '99px', fontSize: '13px',
                  fontWeight: '600', cursor: 'pointer', marginBottom: '10px',
                  border: active ? 'none' : '1px dashed var(--primary)',
                  background: active ? 'var(--primary)' : 'rgba(0,103,99,0.06)',
                  color: active ? '#fff' : 'var(--primary)',
                  transition: 'all 0.15s',
                });
                return (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }} className="booking-pill-row">
                    <button type="button" onClick={toggleHariIni} style={pillStyle(hariIniSaja)}>
                      <Clock size={13} />
                      {hariIniSaja ? '✓ Hari Ini Saja (aktif)' : 'Pinjam Hari Ini Saja'}
                    </button>
                    <button type="button" onClick={toggleDataAkun} style={pillStyle(isDataAkunAktif)}>
                      <UserCircle size={13} />
                      {isDataAkunAktif ? '✓ Data Akun (aktif)' : 'Sama dengan data akun'}
                    </button>
                  </div>
                );
              })()}

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Tanggal Mulai *</label>
                  <input type="date" className="form-control" value={pic.tanggal_mulai}
                    min={new Date(new Date().getTime() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]}
                    disabled={hariIniSaja}
                    style={hariIniSaja ? { background: 'var(--surface-container)', cursor: 'not-allowed', opacity: 0.7 } : {}}
                    onChange={e => setPic({ ...pic, tanggal_mulai: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Tanggal Selesai *</label>
                  <input type="date" className="form-control" value={pic.tanggal_selesai}
                    min={pic.tanggal_mulai || new Date(new Date().getTime() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]}
                    disabled={hariIniSaja}
                    style={hariIniSaja ? { background: 'var(--surface-container)', cursor: 'not-allowed', opacity: 0.7 } : {}}
                    onChange={e => setPic({ ...pic, tanggal_selesai: e.target.value })} required />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nama PIC / Peminjam *</label>
                  <input type="text" className="form-control" value={pic.nama_pic}
                    onChange={e => setPic({ ...pic, nama_pic: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Instansi / Departemen PIC *</label>
                  <input type="text" className="form-control" value={pic.departemen_pic}
                    onChange={e => setPic({ ...pic, departemen_pic: e.target.value })} required />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">No. Handphone PIC *</label>
                <input type="text" className="form-control" value={pic.kontak_pic}
                  onChange={e => setPic({ ...pic, kontak_pic: e.target.value.replace(/\D/g, '') })}
                  placeholder="Cth: 08123456789" required />
              </div>

              <div className="form-group">
                <label className="form-label">Tujuan Penggunaan *</label>
                <textarea className="form-control" rows="2" value={pic.keperluan}
                  onChange={e => setPic({ ...pic, keperluan: e.target.value })}
                  placeholder="Cth: Maintenance bulanan GI..." required />
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ─── Modal Checkout: Ambil Barang ──────────────────────── */}
      <Modal isOpen={!!checkoutModal} onClose={() => { setCheckoutModal(null); resetCheckoutForm(); clearModalError(); }}
        title={`Ambil Barang — ${checkoutModal?.nama_aset || ''}`} size="md"
        errorMsg={modalError}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setCheckoutModal(null); resetCheckoutForm(); clearModalError(); }}>Batal</button>
          <button className="btn btn-primary" onClick={handleCheckout}>
            <ShoppingCart size={14} /> Konfirmasi Ambil Barang
          </button>
        </>}>

        <div style={{ background: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px', fontSize: '16px', color: '#1e40af' }}>
          <strong>Info Booking:</strong> PIC: <strong>{checkoutModal?.nama_pic}</strong>
          {checkoutModal?.tipe_aset === 'bulk' && ` · Jumlah: ${checkoutModal?.jumlah_bulk} unit`}
          <br />Booking aktif s/d <strong>{checkoutModal ? formatDate(checkoutModal.tanggal_selesai) : ''}</strong>
        </div>

        <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', fontSize: '16px', color: '#713f12' }}>
          ⚠️ Menekan konfirmasi akan otomatis membuat catatan <strong>Pergerakan Aset</strong> dan mengubah status booking menjadi <em>"Sedang Digunakan"</em>.
          {checkoutModal?.tipe_aset === 'bulk' && ' Stok tidak dikurangi lagi karena sudah ditahan saat booking dibuat.'}
        </div>

        <div className="form-group">
          <label className="form-label">Jenis Transaksi</label>
          <select className="form-control" value={checkoutForm.jenis_transaksi}
            onChange={e => setCheckoutForm({ ...checkoutForm, jenis_transaksi: e.target.value })}>
            <option value="peminjaman">Peminjaman Sementara</option>
            <option value="pemasangan">Pemasangan Permanen</option>
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Tujuan Penggunaan *</label>
          <input type="text" className="form-control" value={checkoutForm.tujuan_peminjaman}
            onChange={e => setCheckoutForm({ ...checkoutForm, tujuan_peminjaman: e.target.value })}
            placeholder="Isi tujuan penggunaan..." required />
        </div>

        {checkoutModal?.tipe_aset === 'individual' && (
          <>
            <div className="form-group">
              <label className="form-label">Lokasi Penggunaan *</label>
              <select className="form-control" value={checkoutForm.lokasi_pemasangan_id}
                onChange={e => setCheckoutForm({ ...checkoutForm, lokasi_pemasangan_id: e.target.value })} required>
                <option value="">-- Pilih Lokasi Penggunaan --</option>
                {lokasi.map(l => <option key={l.id} value={l.id}>{l.nama_lokasi}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Detail Lokasi</label>
              <input type="text" className="form-control" value={checkoutForm.catatan_lokasi_detail}
                onChange={e => setCheckoutForm({ ...checkoutForm, catatan_lokasi_detail: e.target.value })}
                placeholder="Cth: Rack 3 baris 2..." />
            </div>
          </>
        )}
        

        <div className="form-group">
          <PhotoUploadInput
            label="Foto Serah Terima Barang"
            required
            value={fotoCheckout}
            onChange={setFotoCheckout}
          />
        </div>
      </Modal>

      {/* ─── Modal Batalkan Booking ─────────────────────────────── */}
      <Modal isOpen={!!cancelModal} onClose={() => { setCancelModal(null); clearModalError(); }}
        title="Batalkan Booking?"
        errorMsg={modalError}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setCancelModal(null); clearModalError(); }}>Tidak</button>
          <button className="btn btn-danger" onClick={handleCancel}>Ya, Batalkan</button>
        </>}>
        <p>Anda yakin ingin <strong>membatalkan</strong> reservasi aset <strong>{cancelModal?.nama_aset}</strong> untuk PIC <strong>{cancelModal?.nama_pic}</strong>?</p>
        <div className="alert alert-warning" style={{ marginTop: '10px', fontSize: '16px' }}>
          ⚠️ Stok yang ditahan / status kondisi aset akan <strong>dipulihkan secara otomatis</strong>.
        </div>
      </Modal>

      {/* ─── Modal Detail Booking ─────────────────────────────── */}
      <Modal isOpen={!!detailModal} onClose={() => setDetailModal(null)}
        title="Detail Booking" size="lg"
        footer={<button className="btn btn-secondary" onClick={() => setDetailModal(null)}>Tutup</button>}>
        {detailModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* ── Bagian 1: Data Aset ── */}
            <div style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Package size={18} /> Data Aset
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Nama Aset</div>
                <div style={{ fontWeight: '600' }}>{detailModal.nama_aset}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Kode Aset</div>
                <div>{detailModal.kode_aset || '—'}</div>
                {detailModal.serial_number && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Serial Number</div>
                    <div>{detailModal.serial_number}</div>
                  </>
                )}
                <div style={{ color: 'var(--text-secondary)' }}>Kategori</div>
                <div>{detailModal.nama_kategori || '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Tipe Aset</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Badge kode={detailModal.tipe_aset === 'individual' ? 'neutral' : 'warning'} label={detailModal.tipe_aset === 'individual' ? 'Satuan' : 'Massal'} />
                  {detailModal.tipe_aset === 'bulk' && <span style={{ fontSize: '13px' }}>{detailModal.jumlah_bulk} unit dibooking</span>}
                </div>
                {detailModal.kondisi_nama && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Kondisi Aset</div>
                    <div>{detailModal.kondisi_nama}</div>
                  </>
                )}
              </div>
            </div>

            {/* ── Bagian 2: Data Booking & PIC ── */}
            <div style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ClipboardList size={18} /> Data Booking
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Status</div>
                <div><Badge kode={statusConfig[detailModal.status]?.kode || 'neutral'} label={statusConfig[detailModal.status]?.label || detailModal.status} /></div>
                <div style={{ color: 'var(--text-secondary)' }}>Tanggal Booking</div>
                <div>{detailModal.tanggal_mulai ? formatDate(detailModal.tanggal_mulai) : '—'} <span style={{ color: '#888', fontSize: '12px' }}>s/d {detailModal.tanggal_selesai ? formatDate(detailModal.tanggal_selesai) : '—'}</span></div>
                <div style={{ color: 'var(--text-secondary)' }}>Keperluan</div>
                <div>{detailModal.keperluan || '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>PIC</div>
                <div style={{ fontWeight: '600' }}>{detailModal.nama_pic || '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Instansi / Dept. PIC</div>
                <div>{detailModal.departemen_pic || '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>No. Handphone PIC</div>
                <div>{detailModal.kontak_pic || '—'}</div>
              </div>
            </div>

            {/* ── Bagian 3: Riwayat Proses ── */}
            <div style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <User size={18} /> Riwayat Proses
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Dibuat Oleh</div>
                <div>
                  <span style={{ fontWeight: '600' }}>{detailModal.nama_pembuat || 'Sistem'}</span>
                  {detailModal.departemen_pembuat && <span style={{ color: '#888', fontSize: '12px', marginLeft: '6px' }}>({detailModal.departemen_pembuat})</span>}
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>Tanggal Pengajuan</div>
                <div>{detailModal.created_at ? new Date(detailModal.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</div>
                {detailModal.disetujui_oleh && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Diproses / Disetujui Oleh</div>
                    <div style={{ fontWeight: '600' }}>{detailModal.nama_disetujui_oleh || '—'}</div>
                    <div style={{ color: 'var(--text-secondary)' }}>Tanggal Keputusan</div>
                    <div>{detailModal.tanggal_disetujui ? new Date(detailModal.tanggal_disetujui).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</div>
                  </>
                )}
                {detailModal.checkout_oleh && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Ambil Barang Oleh</div>
                    <div style={{ fontWeight: '600' }}>{detailModal.nama_checkout_oleh || '—'}</div>
                    <div style={{ color: 'var(--text-secondary)' }}>Tanggal Checkout</div>
                    <div>{detailModal.tanggal_checkout ? new Date(detailModal.tanggal_checkout).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</div>
                    {detailModal.catatan_lokasi_detail && (
                      <>
                        <div style={{ color: 'var(--text-secondary)' }}>Detail Lokasi Penggunaan</div>
                        <div>{detailModal.catatan_lokasi_detail}</div>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* ── Foto Serah Terima ── */}
            {detailModal.foto_checkout && (
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <p style={{ fontWeight: '700', fontSize: '13px', marginBottom: '12px', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Dokumentasi (Audit Trail)</p>
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ background: 'rgba(0,103,99,0.08)', padding: '8px 12px', fontSize: '12px', fontWeight: '700', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Camera size={14} /> Foto Serah Terima (Peminjaman)
                  </div>
                  <div style={{ padding: '16px', background: 'var(--surface-container-lowest)' }}>
                    <FotoViewer
                  src={detailModal.foto_checkout}
                  label=""
                  onEdit={canManage ? (file) => { handleUpdateFotoBooking(file, detailModal.id); setDetailModal(prev => prev ? { ...prev } : null); } : undefined}
                  editLabel="Ganti Foto"
                />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ─── Modal Kembalikan (Individual) ─────────────────────── */}
      <Modal isOpen={!!returnIndModal} onClose={() => { setReturnIndModal(null); clearModalError(); }}
        title={`Kembalikan Barang — ${returnIndModal?.nama_aset || ''}`} size="md"
        errorMsg={modalError}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setReturnIndModal(null); clearModalError(); }}>Batal</button>
          <button className="btn btn-primary" onClick={handleReturnInd}>
            <RotateCcw size={14} /> Konfirmasi Pengembalian
          </button>
        </>}>
        <div className="form-group">
          <label className="form-label">Kondisi Fisik Saat Kembali *</label>
          <select className="form-control" value={returnIndForm.kondisi_kembali_id}
            onChange={e => setReturnIndForm(f => ({ ...f, kondisi_kembali_id: e.target.value }))} required>
            <option value="">-- Pilih Kondisi --</option>
            {kondisiK.map(k => <option key={k.id} value={k.id}>{k.nilai}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Status Aset Setelah Kembali *</label>
          <select className="form-control" value={returnIndForm.status_setelah_kembali_id}
            onChange={e => setReturnIndForm(f => ({ ...f, status_setelah_kembali_id: e.target.value }))} required>
            <option value="">-- Pilih Status --</option>
            {kondisiA.map(k => <option key={k.id} value={k.id}>{k.nilai}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Catatan Kondisi</label>
          <textarea className="form-control" rows="2" value={returnIndForm.catatan_kondisi}
            onChange={e => setReturnIndForm(f => ({ ...f, catatan_kondisi: e.target.value }))}
            placeholder="Cth: Ada goresan di sudut kanan..." />
        </div>
        <div className="form-group">
          <PhotoUploadInput label="Foto Bukti Pengembalian *" required value={returnIndForm.foto}
            onChange={foto => setReturnIndForm(f => ({ ...f, foto }))} />
        </div>
      </Modal>

      {/* ─── Modal Kembalikan (Bulk) ─────────────────────────────── */}
      <Modal isOpen={!!returnBulkModal} onClose={() => { setReturnBulkModal(null); clearModalError(); }}
        title={`Kembalikan Barang — ${returnBulkModal?.nama_aset || ''}`} size="md"
        errorMsg={modalError}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setReturnBulkModal(null); clearModalError(); }}>Batal</button>
          <button className="btn btn-primary" onClick={handleReturnBulk}>
            <RotateCcw size={14} /> Konfirmasi Pengembalian
          </button>
        </>}>
        <div className="form-group">
          <label className="form-label">Jumlah yang Dikembalikan *</label>
          <input type="number" className="form-control" min="1" max={returnBulkModal?.jumlah_dipinjam}
            value={returnBulkForm.jumlah_kembali}
            onChange={e => setReturnBulkForm(f => ({ ...f, jumlah_kembali: e.target.value }))} />
          <small style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>Total dipinjam: {returnBulkModal?.jumlah_dipinjam} {returnBulkModal?.satuan_nama}</small>
        </div>
        <div className="form-group">
          <label className="form-label">Catatan</label>
          <textarea className="form-control" rows="2" value={returnBulkForm.catatan}
            onChange={e => setReturnBulkForm(f => ({ ...f, catatan: e.target.value }))}
            placeholder="Catatan kondisi pengembalian..." />
        </div>
        <div className="form-group">
          <PhotoUploadInput label="Foto Bukti Pengembalian *" required value={returnBulkForm.foto}
            onChange={foto => setReturnBulkForm(f => ({ ...f, foto }))} />
        </div>
      </Modal>

      {/* ─── Modal Selesaikan Pemasangan (Operator) ───────────────── */}
      <Modal isOpen={!!finishInstallModal} onClose={() => { setFinishInstallModal(null); setFinishInstallFoto(null); clearModalError(); }}
        title={`Selesaikan Pemasangan: ${finishInstallModal?.kode_peminjaman || ''}`} size="md"
        errorMsg={modalError}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setFinishInstallModal(null); setFinishInstallFoto(null); clearModalError(); }}>Batal</button>
          <button className="btn btn-primary" onClick={handleFinishInstall}>
            <Camera size={14} /> Kirim Bukti Terpasang
          </button>
        </>}>
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '14px' }}>
          <strong>📸 Pemasangan Selesai?</strong><br />
          Silakan foto barang yang telah berhasil dipasang di lokasi, lalu unggah fotonya di sini sebagai bukti pemasangan.
          Foto akan diverifikasi oleh Admin sebelum transaksi dinyatakan selesai.
        </div>
        <div className="form-group">
          <PhotoUploadInput label="Foto Bukti Barang Terpasang *" required value={finishInstallFoto}
            onChange={foto => setFinishInstallFoto(foto)} />
        </div>
      </Modal>

      {/* ─── Modal Verifikasi Pemasangan (Admin) ──────────────────── */}
      <Modal isOpen={!!verifyInstallModal} onClose={() => { setVerifyInstallModal(null); clearModalError(); }}
        title={`Verifikasi Pemasangan: ${verifyInstallModal?.kode_peminjaman || ''}`} size="md"
        errorMsg={modalError}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setVerifyInstallModal(null); clearModalError(); }}>Tutup</button>
          <button className="btn btn-danger" onClick={() => handleVerifyInstall('reject')}>
            <X size={14} /> Tolak (Foto Ulang)
          </button>
          <button className="btn btn-action-success" onClick={() => handleVerifyInstall('approve')}>
            <CheckCircle size={14} /> Verifikasi & Selesaikan
          </button>
        </>}>
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '14px' }}>
          <strong>✅ Operator telah mengunggah bukti pemasangan.</strong><br />
          Periksa foto di bawah. Jika disetujui, transaksi akan selesai dan kondisi aset diperbarui menjadi <em>Terpasang</em>.
        </div>
        {verifyInstallModal?.foto_pengembalian && (
          <div style={{ marginBottom: '16px', textAlign: 'center' }}>
            <img
              src={verifyInstallModal.foto_pengembalian.startsWith('http')
                ? verifyInstallModal.foto_pengembalian
                : `${import.meta.env.VITE_API_URL?.replace('/api', '') || ''}${verifyInstallModal.foto_pengembalian}`}
              alt="Bukti Pemasangan"
              style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', objectFit: 'contain', border: '1px solid var(--border-color)' }}
              onError={e => { e.target.style.display = 'none'; }}
            />
          </div>
        )}
        {!verifyInstallModal?.foto_pengembalian && (
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', textAlign: 'center' }}>Foto bukti pemasangan belum tersedia.</p>
        )}
      </Modal>

    </div>
  );
}

