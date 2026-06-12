import { useState, useEffect, useMemo, Fragment } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Badge from '../components/common/Badge';
import FotoViewer from '../components/common/FotoViewer';
import PhotoUploadInput from '../components/common/PhotoUploadInput';
import { Plus, Pencil, Trash2, Search, Package, Layers, ChevronDown, ChevronRight, Filter, Eye, FileDown, ChevronsUpDown, ChevronUp, X, ArrowUpDown, Info, MapPin, Clock, Activity, Box } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import * as XLSX from 'xlsx';
import KebabMenu from '../components/common/KebabMenu';

// ── Helper: badge status stok untuk aset massal ──────────────────────────────
// Gunakan CSS class badge aplikasi (badge-success/warning/neutral/error)
function getStokStatusBadge(aset) {
  const total    = parseInt(aset.total_stok    ?? 0);
  const tersedia = parseInt(aset.stok_tersedia ?? 0);
  const dipinjam = parseInt(aset.stok_dipinjam ?? 0);
  const dipasang = parseInt(aset.stok_dipasang ?? 0);

  if (total === 0)    return { label: 'Stok Kosong',    cssClass: 'badge-neutral' };
  if (tersedia > 0)   return { label: 'Tersedia',        cssClass: 'badge-success' };
  if (dipinjam > 0)   return { label: 'Dipinjam',        cssClass: 'badge-warning' };
  if (dipasang > 0)   return { label: 'Dipasang',        cssClass: 'badge-neutral' };
  return               { label: 'Tidak Tersedia',  cssClass: 'badge-error'   };
}

// ── Helper: filter dropdown kondisi berdasarkan tipe_kondisi kategori ────────
// Kondisi 'sistem' (dipesan/dipinjam/dilelang/dimusnahkan) tidak ditampilkan di form
const KONDISI_SISTEM  = ['dipesan', 'dipinjam', 'dilelang', 'dimusnahkan'];
const KONDISI_STANDAR = ['tersedia_baru', 'rusak_ringan', 'rusak_berat'];
const KONDISI_BERISI  = ['utuh', 'parsial', 'kosong'];

function getKondisiForKategori(kategoriId, allKategori, kondisiOptions) {
  const nonSistem = kondisiOptions.filter(o => !KONDISI_SISTEM.includes(o.kode));
  if (!kategoriId) return nonSistem;
  const kat = allKategori.find(k => String(k.id) === String(kategoriId));
  if (!kat) return nonSistem;
  const allowed = kat.tipe_kondisi === 'berisi' ? KONDISI_BERISI : KONDISI_STANDAR;
  return nonSistem.filter(o => allowed.includes(o.kode));
}

//  KONSTANTA 
const EMPTY_INDIVIDUAL = {
  kode_aset: '', serial_number: '', kategori_id: '', nama_aset: '',
  spesifikasi: '', asal_usul_id: '', tanggal_masuk: '',
  kondisi_id: '', catatan_kondisi: '', lokasi_gudang_id: ''
};
const EMPTY_BULK = {
  kode_aset: '', kategori_id: '', nama_aset: '', spesifikasi: '',
  asal_usul_id: '', tanggal_masuk: '',
  total_stok: '', satuan_id: '', lokasi_gudang_id: ''
};
const EMPTY_UNIFIED = {
  kode_aset: '', kategori_id: '', nama_aset: '', spesifikasi: '',
  asal_usul_id: '', tanggal_masuk: '',
  total_stok: '1', satuan_id: '', lokasi_gudang_id: '',
  kondisi_id: '', catatan_kondisi: '', serial_number: ''
};


//  HALAMAN UTAMA: Daftar Aset Terpadu 
export default function AssetsListPage() {
  const { hasRole, canDo } = useAuth();
  const canManage = hasRole('admin_gudang', 'super_admin');
  const canAdd    = canDo('tambah_aset');
  const location  = useLocation();

  //  Confirm Delete state 
  const [confirmDelete, setConfirmDelete] = useState(null); // { id, nama, tipe: 'individual'|'bulk' }

  //  Data state 
  const [individualAssets, setIndividualAssets] = useState([]);
  const [bulkAssets, setBulkAssets]             = useState([]);
  const [loading, setLoading]                   = useState(true);

  //  Filter/search state 
  const [search, setSearch]           = useState('');
  const [filterTipe, setFilterTipe]   = useState('semua'); // 'semua' | 'individual' | 'bulk'
  const statusArsip = false;
  const [filterKategoriIds, setFilterKategoriIds] = useState([]); // multi-select kategori
  const [filterKondisiIds, setFilterKondisiIds]   = useState([]); // multi-select kondisi
  const [filterKatOpen, setFilterKatOpen]   = useState(false);   // dropdown open
  const [filterKondOpen, setFilterKondOpen] = useState(false);

  // ——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
  const [sortKey, setSortKey] = useState('');    // 'nama_aset'|'serial_number'|'kategori'|'kondisi'
  const [sortDir, setSortDir] = useState('asc'); // 'asc'|'desc'
  const [mobileSortOpen, setMobileSortOpen] = useState(false); // mobile sort dropdown

  // ——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
  const [expandedCategories, setExpandedCategories] = useState(new Set(['__all__']));

  // ——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
  const [allKategori, setAllKategori]               = useState([]);
  const [kondisiOptions, setKondisiOptions]         = useState([]);
  const [asalUsulOptions, setAsalUsulOptions]       = useState([]);
  const [satuanOptions, setSatuanOptions]           = useState([]);
  const [locations, setLocations]                   = useState([]);

  // ——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
  const [modalTipe, setModalTipe]       = useState(null); // 'individual' | 'bulk' | null
  const [detailAsset, setDetailAsset]   = useState(null);
  const [expandedGroups, setExpandedGroups] = useState(new Set());


  // ── State Tambah Stok Massal ──
  const [addStokModal, setAddStokModal]     = useState(null);   // aset_bulk object atau null
  const [addStokJumlah, setAddStokJumlah]   = useState(1);
  const [addStokTanggal, setAddStokTanggal] = useState('');
  const [addStokCatatan, setAddStokCatatan] = useState('');
  const [addStokLoading, setAddStokLoading] = useState(false);
  const [riwayatStok, setRiwayatStok]       = useState([]);
  const [riwayatLoading, setRiwayatLoading] = useState(false);


  const [editingAsset, setEditingAsset] = useState(null);
  const [formI, setFormI]               = useState(EMPTY_INDIVIDUAL);
  const [formB, setFormB]               = useState(EMPTY_BULK);
  const [fotoI, setFotoI]               = useState(null); // file upload aset individual baru
  const [fotoB, setFotoB]               = useState(null); // file upload aset bulk baru
  const [message, setMessage]           = useState({ type: '', text: '', action: null });
  const { showToast } = useToast();
  const [addMenuOpen, setAddMenuOpen]   = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // ——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
  const [formU, setFormU]           = useState(EMPTY_UNIFIED);
  const [fotoU, setFotoU]           = useState(null);
  const [generateSN, setGenerateSN] = useState(false);
  const [confirmAddData, setConfirmAddData] = useState(null); // {formData, isUnit, fotoPreview, resolvedNames} | null
  const [confirmAddLoading, setConfirmAddLoading] = useState(false);
  const [confirmStokData, setConfirmStokData] = useState(null); // {asset, jumlah, tanggal, catatan} | null
  const [confirmStokLoading, setConfirmStokLoading] = useState(false);

  const toggleGroup = (key) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };


  // ── Fungsi Tambah Stok Massal ──
  const openTambahStok = (asset) => {
    setAddStokModal(asset);
    setAddStokJumlah(1);
    setAddStokTanggal(new Date().toISOString().split('T')[0]);
    setAddStokCatatan('');
    fetchRiwayatStok(asset.id);
  };

  const fetchRiwayatStok = async (assetId) => {
    if (!assetId) return;
    setRiwayatLoading(true);
    try {
      const res = await api.get(`/assets/bulk/${assetId}/riwayat-stok`);
      setRiwayatStok(res.data.data || []);
    } catch (e) { console.error('Gagal memuat riwayat stok:', e); }
    finally { setRiwayatLoading(false); }
  };

  // handleTambahStok: validasi → buka dialog konfirmasi
  const handleTambahStok = () => {
    if (!addStokModal) return;
    if (!addStokJumlah || addStokJumlah < 1) { showMsg('error', 'Jumlah harus lebih dari 0.'); return; }
    // Simpan data sementara ke state konfirmasi, lalu tutup modal input
    setConfirmStokData({
      asset: addStokModal,
      jumlah: addStokJumlah,
      tanggal: addStokTanggal,
      catatan: addStokCatatan,
    });
    setAddStokModal(null); // tutup modal input
  };

  // handleConfirmTambahStok: kirim ke server setelah user konfirmasi
  const handleConfirmTambahStok = async () => {
    if (!confirmStokData) return;
    setConfirmStokLoading(true);
    try {
      await api.post(`/assets/bulk/${confirmStokData.asset.id}/tambah-stok`, {
        jumlah: confirmStokData.jumlah,
        tanggal_penerimaan: confirmStokData.tanggal,
        catatan: confirmStokData.catatan,
      });
      showMsg('success', `Stok ${confirmStokData.asset.nama_aset} berhasil ditambahkan.`);
      setConfirmStokData(null);
      loadAssets();
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal menambahkan stok.');
    } finally { setConfirmStokLoading(false); }
  };


  const toggleCategory = (catKey) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(catKey)) next.delete(catKey); else next.add(catKey);
      return next;
    });
  };

  // By default all categories are expanded (true); toggle removes from set = collapsed
  const isCategoryExpanded = (catKey) => !expandedCategories.has('collapsed_' + catKey);

  //  Load on mount 
  useEffect(() => { loadMasterData(); }, []);
  useEffect(() => { loadAssets(); }, [statusArsip]);

  // Auto-open dari navigasi beranda (aset pending masuk)
  useEffect(() => {
    if (location.state?.openDetail && !loading) {
      const item = location.state.openDetail;
      // Cari aset yang cocok dari daftar yang sudah dimuat
      const allA = [...individualAssets, ...bulkAssets];
      const found = allA.find(a => String(a.id) === String(item.id) && (a.tipe === item.tipe || !item.tipe))
                    || allA.find(a => String(a.id) === String(item.id));
      if (found) setDetailAsset(found);
      else setDetailAsset(item); // fallback: data dari dashboard
      window.history.replaceState({}, '');
    }
  }, [location.state, loading, individualAssets, bulkAssets]);

  const showMsg = (type, text, action = null) => {
    showToast(type, text, action ? { label: action.label, onClick: () => window.location.href = action.url } : undefined);
  };

  const loadMasterData = async () => {
    try {
      const [catRes, kondisiRes, asalRes, sRes, locRes] = await Promise.all([
        api.get('/master/kategori'),
        api.get('/config/dropdown/kondisi_aset'),
        api.get('/config/dropdown/asal_usul'),
        api.get('/config/dropdown/satuan'),
        api.get('/master/lokasi'),
      ]);
      setAllKategori(catRes.data.data);
      setKondisiOptions(kondisiRes.data.data);
      setAsalUsulOptions(asalRes.data.data);
      setSatuanOptions(sRes.data.data);
      setLocations(locRes.data.data);
    } catch (err) { console.error(err); }
  };

  const loadAssets = async () => {
    try {
      setLoading(true);
      const [iRes, bRes] = await Promise.all([
        api.get(`/assets/individual?status_arsip=${statusArsip ? '1' : '0'}&limit=500`),
        api.get(`/assets/bulk?status_arsip=${statusArsip ? '1' : '0'}&limit=500`),
      ]);
      setIndividualAssets((iRes.data.data || []).map(a => ({ ...a, _tipe: 'individual' })));
      setBulkAssets((bRes.data.data || []).map(a => ({ ...a, _tipe: 'bulk' })));
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };


  // Helper sort untuk string
  const cmpStr = (a, b, dir) => {
    const r = (a || '').localeCompare(b || '', 'id', { sensitivity: 'base' });
    return dir === 'asc' ? r : -r;
  };

  //  Build nested: Category ’ NameGroup ’ Items 
  const { categoryRows, indGroups, filteredBulk, totalAllInd, totalAllBulk } = useMemo(() => {
    const q = search.toLowerCase();

    const totalAllInd = individualAssets.length;
    const totalAllBulk = bulkAssets.length;

    const includeInd  = filterTipe !== 'bulk';
    const includeBulk = filterTipe !== 'individual';

    const filterIndItem = (a) => {
      if (filterKategoriIds.length > 0 && !filterKategoriIds.includes(String(a.kategori_id))) return false;
      if (filterKondisiIds.length > 0 && !filterKondisiIds.includes(String(a.kondisi_id))) return false;
      return true;
    };
    const filterBulkItem = (a) => {
      if (filterKategoriIds.length > 0 && !filterKategoriIds.includes(String(a.kategori_id))) return false;
      // Aset massal secara alami berstatus "Tersedia" (tidak bisa rusak/berisi kondisi lain).
      // Jika ada filter kondisi aktif, massal hanya muncul jika "Tersedia" ikut dipilih.
      if (filterKondisiIds.length > 0) {
        const tersediaItem = kondisiOptions.find(k => k.kode === 'tersedia_baru');
        const tersediaSelected = tersediaItem && filterKondisiIds.includes(String(tersediaItem.id));
        if (!tersediaSelected) return false;
      }
      return true;
    };

    //  1. Build name-groups for individual assets 
    const nameGroupMap = {}; // key: `${kategori_id}|${nama_aset.lower}`
    if (includeInd) {
      individualAssets.filter(filterIndItem).forEach(a => {
        if (q) {
          const hit = (a.kode_aset||'').toLowerCase().includes(q) ||
                      a.nama_aset.toLowerCase().includes(q) ||
                      (a.serial_number||'').toLowerCase().includes(q) ||
                      (a.spesifikasi||'').toLowerCase().includes(q) ||
                      (a.nama_kategori||'').toLowerCase().includes(q);
          if (!hit) return;
        }
        const key = `${a.kategori_id}|${a.nama_aset.trim().toLowerCase()}`;
        if (!nameGroupMap[key]) {
          nameGroupMap[key] = { _key: key, nama_aset: a.nama_aset, nama_kategori: a.nama_kategori, kategori_id: a.kategori_id, items: [] };
        }
        nameGroupMap[key].items.push({ ...a, _tipe: 'individual' });
      });
    }

    //  2. Add bulk items as their own "name groups" 
    const bulkRows = [];
    if (includeBulk) {
      bulkAssets.filter(filterBulkItem).forEach(a => {
        if (q) {
          const hit = (a.kode_aset||'').toLowerCase().includes(q) ||
                      a.nama_aset.toLowerCase().includes(q) ||
                      (a.spesifikasi||'').toLowerCase().includes(q) ||
                      (a.nama_kategori||'').toLowerCase().includes(q);
          if (!hit) return;
        }
        // Bulk as flat row under category
        bulkRows.push({ ...a, _tipe: 'bulk', _rowType: 'bulk' });
      });
    }

    //  3. Build category map with name-groups + bulk inside 
    const catMap = {}; // key: kategori_id
    const addToCat = (katId, katName, entry) => {
      if (!catMap[katId]) {
        catMap[katId] = { _catKey: String(katId), nama_kategori: katName || 'Tanpa Kategori', nameGroups: [], bulkItems: [] };
      }
      if (entry._type === 'nameGroup') catMap[katId].nameGroups.push(entry.data);
      if (entry._type === 'bulk')      catMap[katId].bulkItems.push(entry.data);
    };

    Object.values(nameGroupMap).forEach(g => addToCat(g.kategori_id, g.nama_kategori, { _type: 'nameGroup', data: g }));
    bulkRows.forEach(b => addToCat(b.kategori_id, b.nama_kategori, { _type: 'bulk', data: b }));

    //  4. Sort name groups & bulk within each category 
    let categoryRows = Object.values(catMap);
    categoryRows.forEach(cat => {
      if (sortKey === 'nama_aset') {
        cat.nameGroups.sort((a, b) => cmpStr(a.nama_aset, b.nama_aset, sortDir));
        cat.bulkItems.sort((a, b) => cmpStr(a.nama_aset, b.nama_aset, sortDir));
      }
    });
    if (sortKey === 'kategori') {
      categoryRows.sort((a, b) => cmpStr(a.nama_kategori, b.nama_kategori, sortDir));
    } else {
      categoryRows.sort((a, b) => (a.nama_kategori || '').localeCompare(b.nama_kategori || '', 'id', { sensitivity: 'base' }));
    }

    // Build flat indGroups + filteredBulk for exports/counts
    const indGroups = Object.values(nameGroupMap);
    const filteredBulk = bulkRows;

    return { categoryRows, indGroups, filteredBulk, totalAllInd, totalAllBulk };
  }, [individualAssets, bulkAssets, search, filterTipe, filterKategoriIds, filterKondisiIds, kondisiOptions, sortKey, sortDir]);


  // Auto-expand groups where a specific item (SN/kode) directly matches search
  const autoExpanded = useMemo(() => {
    if (!search) return new Set();
    const q = search.toLowerCase();
    const expanded = new Set();
    indGroups.forEach(g => {
      const hit = g.items.some(a =>
        (a.kode_aset || '').toLowerCase().includes(q) ||
        (a.serial_number || '').toLowerCase().includes(q)
      );
      if (hit) expanded.add(g._key);
    });
    return expanded;
  }, [indGroups, search]);

  const isGroupExpanded = (key) => expandedGroups.has(key) || autoExpanded.has(key);

  //  CRUD: Individual 
  const handleAddIndividualFromItem = (item) => {
    const unitSatuan = satuanOptions.find(s =>
      s.nilai?.toLowerCase() === 'unit' || s.kode?.toLowerCase() === 'unit'
    );
    setFormU({
      ...EMPTY_UNIFIED,
      kategori_id: item.kategori_id,
      nama_aset: item.nama_aset,
      kode_aset: '',
      spesifikasi: item.spesifikasi || '',
      satuan_id: unitSatuan ? String(unitSatuan.id) : '',
      total_stok: '1',
    });
    setEditingAsset(null);
    setFotoU(null);
    setGenerateSN(false);
    setModalTipe('unified');
  };

  const handleSubmitIndividual = async (e) => {
    e.preventDefault();
    try {
      if (editingAsset) {
        await api.put(`/assets/individual/${editingAsset.id}`, formI);
        showMsg('success', 'Aset satuan berhasil diperbarui.');
      } else {
        if (!fotoI) { showMsg('error', 'Foto aset wajib diunggah.'); return; }
        const fd = new FormData();
        Object.entries(formI).forEach(([k, v]) => { if (v !== '') fd.append(k, v); });
        fd.append('foto_aset', fotoI);
        await api.post('/assets/individual', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        const action = !hasRole('super_admin') ? { url: '/mutasi', label: 'Lihat Antrean Persetujuan' } : null;
        showMsg('success', 'Aset satuan berhasil ditambahkan' + (!hasRole('super_admin') ? ' dan sedang menunggu persetujuan.' : '.'), action);
      }
      setModalTipe(null); setEditingAsset(null); setFormI(EMPTY_INDIVIDUAL); setFotoI(null);
      loadAssets();
    } catch (err) { showMsg('error', err.response?.data?.error || 'Terjadi kesalahan.'); }
  };

  const handleDeleteIndividual = (id) => {
    setConfirmDelete({ id, nama: 'aset ini', tipe: 'individual' });
  };

  //  CRUD: Bulk 
  const handleSubmitBulk = async (e) => {
    e.preventDefault();
    try {
      if (editingAsset) {
        await api.put(`/assets/bulk/${editingAsset.id}`, formB);
        showMsg('success', 'Aset massal berhasil diperbarui.');
      } else {
        if (!fotoB) { showMsg('error', 'Foto aset wajib diunggah.'); return; }
        const fd = new FormData();
        Object.entries(formB).forEach(([k, v]) => { if (v !== '') fd.append(k, v); });
        fd.append('foto_aset', fotoB);
        await api.post('/assets/bulk', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        showMsg('success', 'Aset massal berhasil ditambahkan ke inventaris.');
      }
      setModalTipe(null); setEditingAsset(null); setFormB(EMPTY_BULK); setFotoB(null);
      loadAssets();
    } catch (err) { showMsg('error', err.response?.data?.error || 'Terjadi kesalahan.'); }
  };

  //  CRUD: Unified (Tambah Baru) — buka dialog konfirmasi terlebih dahulu
  const handleSubmitUnified = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const _sat = satuanOptions.find(s => String(s.id) === String(formU.satuan_id));
    const isUnit = _sat?.nilai?.toLowerCase() === 'unit' || _sat?.kode?.toLowerCase() === 'unit';
    // Validasi awal
    if (!fotoU) { showMsg('error', 'Foto aset wajib diunggah.'); return; }
    if (!formU.kode_aset.trim()) { showMsg('error', 'Kode aset wajib diisi.'); return; }
    if (!formU.satuan_id) { showMsg('error', 'Satuan wajib dipilih.'); return; }
    if (isUnit && !formU.kondisi_id) { showMsg('error', 'Kondisi wajib dipilih untuk aset satuan.'); return; }
    // Resolve nama-nama untuk ditampilkan di dialog konfirmasi
    const kat = allKategori.find(k => String(k.id) === String(formU.kategori_id));
    const kond = kondisiOptions.find(k => String(k.id) === String(formU.kondisi_id));
    const lokasi = locations.find(l => String(l.id) === String(formU.lokasi_gudang_id));
    const fotoPreview = fotoU ? URL.createObjectURL(fotoU) : null;
    setConfirmAddData({
      formU: { ...formU },
      isUnit,
      fotoPreview,
      generateSN,
      resolvedNames: {
        kategori: kat?.nama_kategori || '-',
        kondisi: kond?.nilai || '-',
        lokasi: lokasi?.nama_lokasi || '-',
        satuan: _sat?.nilai || '-',
      }
    });
  };

  // Kirim data ke server setelah konfirmasi di dialog
  const handleConfirmAdd = async () => {
    if (!confirmAddData) return;
    const { formU: fu, isUnit } = confirmAddData;
    setConfirmAddLoading(true);
    try {
      const fd = new FormData();
      fd.append('kode_aset', fu.kode_aset.trim());
      fd.append('kategori_id', fu.kategori_id);
      fd.append('nama_aset', fu.nama_aset);
      fd.append('spesifikasi', fu.spesifikasi);
      fd.append('asal_usul_id', fu.asal_usul_id);
      fd.append('tanggal_masuk', fu.tanggal_masuk);
      if (fu.lokasi_gudang_id) fd.append('lokasi_gudang_id', fu.lokasi_gudang_id);
      fd.append('total_stok', fu.total_stok || '1');
      fd.append('foto_aset', fotoU);
      if (isUnit) {
        fd.append('kondisi_id', fu.kondisi_id);
        if (fu.catatan_kondisi) fd.append('catatan_kondisi', fu.catatan_kondisi);
        fd.append('generate_sn', generateSN ? 'true' : 'false');
        if (!generateSN && fu.serial_number.trim()) fd.append('serial_number', fu.serial_number.trim());
        await api.post('/assets/individual', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      } else {
        fd.append('satuan_id', fu.satuan_id);
        await api.post('/assets/bulk', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      }
      setConfirmAddData(null);
      setModalTipe(null); setFormU(EMPTY_UNIFIED); setFotoU(null); setGenerateSN(false);
      showMsg('success', `Aset ${isUnit ? 'satuan' : 'massal'} berhasil ditambahkan ke inventaris.`);
      loadAssets();
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Terjadi kesalahan.');
    } finally {
      setConfirmAddLoading(false);
    }
  };

  const handleDeleteBulk = (id, nama) => {
    setConfirmDelete({ id, nama, tipe: 'bulk' });
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.tipe === 'individual') {
        await api.delete(`/assets/individual/${confirmDelete.id}`);
      } else {
        await api.delete(`/assets/bulk/${confirmDelete.id}`);
      }
      showMsg('success', 'Aset berhasil dihapus.');
      setConfirmDelete(null);
      loadAssets();
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal menghapus.');
      setConfirmDelete(null);
    }
  };

  //  Open Edit 
  const openEdit = (asset) => {
    setEditingAsset(asset);
    if (asset._tipe === 'individual') {
      setFormI({
        kode_aset: asset.kode_aset || '', serial_number: asset.serial_number || '',
        kategori_id: asset.kategori_id, nama_aset: asset.nama_aset,
        spesifikasi: asset.spesifikasi || '', asal_usul_id: asset.asal_usul_id,
        tanggal_masuk: asset.tanggal_masuk?.split('T')[0] || '',
        kondisi_id: asset.kondisi_id,
        catatan_kondisi: asset.catatan_kondisi || '', lokasi_gudang_id: asset.lokasi_gudang_id || ''
      });
      setModalTipe('individual');
    } else {
      setFormB({
        kode_aset: asset.kode_aset || '', kategori_id: asset.kategori_id,
        nama_aset: asset.nama_aset, spesifikasi: asset.spesifikasi || '',
        asal_usul_id: asset.asal_usul_id,
        tanggal_masuk: asset.tanggal_masuk?.split('T')[0] || '',
        total_stok: asset.total_stok,
        satuan_id: asset.satuan_id, lokasi_gudang_id: asset.lokasi_gudang_id || ''
      });
      setModalTipe('bulk');
    }
  };

  //  Update Foto Aset (admin only) 
  const handleUpdateFotoAsset = async (file, asset) => {
    try {
      const fd = new FormData();
      fd.append('foto_aset', file);
      const endpoint = asset._tipe === 'individual'
        ? `/assets/individual/${asset.id}/foto`
        : `/assets/bulk/${asset.id}/foto`;
      const res = await api.put(endpoint, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      // Update local state agar UI langsung refresh tanpa reload
      if (detailAsset) setDetailAsset(prev => ({ ...prev, foto_aset: res.data.foto_aset }));
      if (editingAsset) setEditingAsset(prev => ({ ...prev, foto_aset: res.data.foto_aset }));
      loadAssets();
      showMsg('success', 'Foto aset berhasil diganti.');
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal mengganti foto.');
    }
  };

  const handleUpdateFotoUnitBulk = async (file, unit) => {
    try {
      const fd = new FormData();
      fd.append('foto_aset', file);
      const res = await api.put(`/assets/bulk/unit/${unit.id}/foto`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      if (detailUnitModal && detailUnitModal.id === unit.id) {
        setDetailUnitModal(prev => ({ ...prev, foto_aset: res.data.foto_aset }));
      }
      showMsg('success', 'Foto unit berhasil diganti.');
      // Refresh riwayat di modal Detail jika sedang terbuka
      if (detailAsset?.id === unit.aset_bulk_id) fetchDetailBulkUnits(unit.aset_bulk_id);
      loadAssets();
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal mengganti foto unit.');
    }
  };

  const countInd      = indGroups.reduce((acc, g) => acc + g.items.length, 0);
  const countBulk     = filteredBulk.length;
  const totalVisible  = countInd + countBulk;
  const totalAll      = (totalAllInd ?? 0) + (totalAllBulk ?? 0);
  const hasActiveFilter = filterKategoriIds.length > 0 || filterKondisiIds.length > 0;
  const totalCategories = categoryRows?.length ?? 0;

  // Toggle sort — klik kolom yang sama ’ balik arah; kolom baru ’ reset ke asc
  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  // Toggle multi-select filter
  const toggleKategori = (id) => setFilterKategoriIds(prev =>
    prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
  );
  const toggleKondisi = (id) => setFilterKondisiIds(prev =>
    prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
  );

  const clearAllFilters = () => { setFilterKategoriIds([]); setFilterKondisiIds([]); };

  //  Ekspor ke Excel (menghormati filter aktif) 
  const handleExportExcel = () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const fileName = `Data_Aset_InvenTrack_Batam_${dd}-${mm}-${yyyy}.xlsx`;

    // Flatten aset individual dari grup yang sedang ditampilkan
    const indRows = filterTipe !== 'bulk'
      ? indGroups.flatMap(g =>
          g.items.map(a => ({
            'Tipe Aset': 'Satuan',
            'Kode Aset': a.kode_aset || '-',
            'Nomor Seri (SN)': a.serial_number || '-',
            'Nama Aset': a.nama_aset,
            'Kategori': a.nama_kategori || '-',
            'Kondisi': a.kondisi_label || a.kondisi_kode || '-',
            'Jumlah / Kuantitas': 1,
            'Satuan': 'Unit',
            'Spesifikasi': a.spesifikasi || '-',
            'Lokasi Gudang': a.lokasi_gudang || '-',
            'Tanggal Registrasi': a.tanggal_masuk ? new Date(a.tanggal_masuk).toLocaleDateString('id-ID') : '-',
            'Asal Usul': a.asal_usul || '-',
          }))
        )
      : [];

    // Baris dari aset massal yang sedang ditampilkan
    const bulkRows = filterTipe !== 'individual'
      ? filteredBulk.map(a => ({
          'Tipe Aset': 'Massal',
          'Kode Aset': a.kode_aset || '-',
          'Nomor Seri (SN)': '-',
          'Nama Aset': a.nama_aset,
          'Kategori': a.nama_kategori || '-',
          'Kondisi': '-',
          'Jumlah / Kuantitas': Number(a.stok_tersedia) || 0,
          'Satuan': a.satuan_nama || 'Unit',
          'Spesifikasi': a.spesifikasi || '-',
          'Lokasi Gudang': a.lokasi_gudang || '-',
          'Tanggal Registrasi': a.tanggal_masuk ? new Date(a.tanggal_masuk).toLocaleDateString('id-ID') : '-',
          'Asal Usul': a.asal_usul || '-',
        }))
      : [];

    const allRows = [...indRows, ...bulkRows];
    if (allRows.length === 0) {
      showMsg('error', 'Tidak ada data untuk diekspor. Coba ubah filter pencarian Anda.');
      return;
    }

    const ws = XLSX.utils.json_to_sheet(allRows);

    // Atur lebar kolom agar rapi
    ws['!cols'] = [
      { wch: 10 }, { wch: 18 }, { wch: 22 }, { wch: 30 }, { wch: 18 },
      { wch: 16 }, { wch: 18 }, { wch: 10 }, { wch: 35 }, { wch: 22 },
      { wch: 20 }, { wch: 18 }, { wch: 22 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data Aset');
    XLSX.writeFile(wb, fileName);
  };

  const handleExportPdf = () => {
    window.print();
  };

  // Kondisi yang ditampilkan di filter dropdown (tanpa kondisi sistem)
  const filterKondisiOptions = kondisiOptions.filter(
    k => !KONDISI_SISTEM.includes(k.kode)
  );

  return (
    <div>
      {/*  Page Header  */}
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>inventory_2</span> Daftar Aset
          </h2>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {/* Tombol Tambah Aset (Kiri) */}
          {canAdd && (
            <div className="header-add-btn-wrapper" style={{ position: 'relative', flex: 1 }}>
              <button
                className="btn-outline"
                onClick={() => { setEditingAsset(null); setFormU(EMPTY_UNIFIED); setFotoU(null); setGenerateSN(false); setModalTipe('unified'); }}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Plus size={14} style={{ color: 'var(--primary)' }} /> Tambah Aset
                </div>
              </button>
            </div>
          )}

          {/* Tombol Ekspor (Kanan) */}
          {canManage && (
            <div className="header-export-btn-wrapper" style={{ position: 'relative', flex: 1 }}>
              <button
                className="btn-outline"
                onClick={() => { setExportMenuOpen(o => !o); setAddMenuOpen(false); }}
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
          )}
        </div>
      </div>



        {/*  ALAT PENCARIAN & FILTER  */}
      <div className="filter-bar-row" style={{ marginBottom: '14px' }}>
        {/* Search bar */}
        <div className="search-input-wrap">
          <Search size={16} />
          <input
            type="text" className="form-control"
            placeholder="Cari nama, kode, atau nomor seri..."
            value={search} onChange={e => setSearch(e.target.value)}
          />
        </div>

        {/* Tipe pills */}
        <div className="filter-pills">
          {[
            { id: 'semua',      label: 'Semua',  icon: Filter  },
            { id: 'individual', label: 'Satuan', icon: Package },
            { id: 'bulk',       label: 'Massal', icon: Layers  }
          ].map(f => (
            <button key={f.id} onClick={() => setFilterTipe(f.id)}
              className={`filter-pill-btn ${filterTipe === f.id ? 'active' : ''}`}>
              {f.icon && <f.icon size={13} />} {f.label}
            </button>
          ))}
        </div>

        {/* Advanced Filters Container */}
        <div style={{ display: 'flex', gap: '8px', flex: 1, minWidth: 0 }}>
          {/* Dropdown Filter Kategori */}
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <button
              onClick={() => { setFilterKatOpen(o => !o); setFilterKondOpen(false); }}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', height: '40px',
                border: `1.5px solid ${filterKategoriIds.length > 0 ? 'var(--primary)' : 'var(--outline-variant)'}`,
                borderRadius: '10px', background: filterKategoriIds.length > 0 ? 'rgba(0,103,99,0.07)' : 'var(--surface-container-lowest)',
                color: filterKategoriIds.length > 0 ? 'var(--primary)' : 'var(--text-secondary)',
                cursor: 'pointer', fontSize: '13.5px', fontWeight: '500', whiteSpace: 'nowrap',
                width: '100%', justifyContent: 'space-between', transition: 'all 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Filter size={13} />
                Kategori{filterKategoriIds.length > 0 && <span style={{ background: 'var(--primary)', color: '#fff', borderRadius: '99px', fontSize: '10px', padding: '1px 6px', fontWeight: '700' }}>{filterKategoriIds.length}</span>}
              </div>
              <ChevronDown size={12} />
            </button>
            {filterKatOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 200 }} onClick={() => setFilterKatOpen(false)} />
                <div style={{
                  position: 'absolute', top: '110%', left: 0, right: 0, zIndex: 201, minWidth: '220px',
                  background: 'var(--surface)', border: '1px solid var(--outline-variant)',
                  borderRadius: '12px', boxShadow: '0 12px 32px rgba(0,0,0,.14)', overflow: 'hidden', padding: '6px 0',
                }}>
                  <div style={{ padding: '5px 14px 7px', fontSize: '11px', fontWeight: '700', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.07em', borderBottom: '1px solid rgba(0,32,30,0.06)', marginBottom: '4px' }}>Pilih Kategori</div>
                  <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    {allKategori.map(k => (
                      <label key={k.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 14px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <input type="checkbox" checked={filterKategoriIds.includes(String(k.id))} onChange={() => toggleKategori(String(k.id))} style={{ accentColor: 'var(--primary)' }} />
                        {k.nama_kategori}
                      </label>
                    ))}
                  </div>
                  {filterKategoriIds.length > 0 && (
                    <div style={{ borderTop: '1px solid rgba(0,32,30,0.06)', padding: '6px 14px' }}>
                      <button onClick={() => setFilterKategoriIds([])} style={{ fontSize: '12px', color: 'var(--error)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>Hapus pilihan</button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Dropdown Filter Kondisi */}
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <button
              onClick={() => { setFilterKondOpen(o => !o); setFilterKatOpen(false); }}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', height: '40px',
                border: `1.5px solid ${filterKondisiIds.length > 0 ? 'var(--primary)' : 'var(--outline-variant)'}`,
                borderRadius: '10px', background: filterKondisiIds.length > 0 ? 'rgba(0,103,99,0.07)' : 'var(--surface-container-lowest)',
                color: filterKondisiIds.length > 0 ? 'var(--primary)' : 'var(--text-secondary)',
                cursor: 'pointer', fontSize: '13.5px', fontWeight: '500', whiteSpace: 'nowrap',
                width: '100%', justifyContent: 'space-between', transition: 'all 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Filter size={13} />
                Kondisi{filterKondisiIds.length > 0 && <span style={{ background: 'var(--primary)', color: '#fff', borderRadius: '99px', fontSize: '10px', padding: '1px 6px', fontWeight: '700' }}>{filterKondisiIds.length}</span>}
              </div>
              <ChevronDown size={12} />
            </button>
            {filterKondOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 200 }} onClick={() => setFilterKondOpen(false)} />
                <div style={{
                  position: 'absolute', top: '110%', left: 0, right: 0, zIndex: 201, minWidth: '200px',
                  background: 'var(--surface)', border: '1px solid var(--outline-variant)',
                  borderRadius: '12px', boxShadow: '0 12px 32px rgba(0,0,0,.14)', overflow: 'hidden', padding: '6px 0',
                }}>
                  <div style={{ padding: '5px 14px 7px', fontSize: '11px', fontWeight: '700', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.07em', borderBottom: '1px solid rgba(0,32,30,0.06)', marginBottom: '4px' }}>Pilih Kondisi</div>
                  <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    {filterKondisiOptions.map(k => (
                      <label key={k.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 14px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <input type="checkbox" checked={filterKondisiIds.includes(String(k.id))} onChange={() => toggleKondisi(String(k.id))} style={{ accentColor: 'var(--primary)', flexShrink: 0 }} />
                        <span style={{ flex: 1 }}>{k.nilai || k.kode}</span>
                      </label>
                    ))}
                  </div>
                  {filterKondisiIds.length > 0 && (
                    <div style={{ borderTop: '1px solid rgba(0,32,30,0.06)', padding: '6px 14px' }}>
                      <button onClick={() => setFilterKondisiIds([])} style={{ fontSize: '12px', color: 'var(--error)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>Hapus pilihan</button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/*  Active Filter Pills  */}
      {hasActiveFilter && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px', alignItems: 'center' }}>
          {filterKategoriIds.map(id => {
            const k = allKategori.find(c => String(c.id) === id);
            return k ? (
              <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: 'rgba(0,103,99,0.1)', color: 'var(--primary)', border: '1px solid rgba(0,103,99,0.25)', borderRadius: '99px', padding: '2px 10px 2px 12px', fontSize: '12px', fontWeight: '600' }}>
                Kategori: {k.nama_kategori}
                <button onClick={() => toggleKategori(id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)', padding: 0, display: 'flex' }}><X size={12} /></button>
              </span>
            ) : null;
          })}
          {filterKondisiIds.map(id => {
            const k = filterKondisiOptions.find(c => String(c.id) === id);
            return k ? (
              <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: 'rgba(0,103,99,0.1)', color: 'var(--primary)', border: '1px solid rgba(0,103,99,0.25)', borderRadius: '99px', padding: '2px 10px 2px 12px', fontSize: '12px', fontWeight: '600' }}>
                Kondisi: {k.nilai || k.kode}
                <button onClick={() => toggleKondisi(id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)', padding: 0, display: 'flex' }}><X size={12} /></button>
              </span>
            ) : null;
          })}
          <button onClick={clearAllFilters} style={{ fontSize: '12px', color: 'var(--error)', background: 'none', border: '1px solid rgba(220,38,38,0.3)', borderRadius: '99px', padding: '2px 11px', cursor: 'pointer', fontWeight: '500' }}>Batal Saring</button>
        </div>
      )}

      {/*  Tabel Terpadu  */}
      {loading ? (
        <div className="loading-spinner"><div className="spinner" /></div>
      ) : (
        <div className="asset-table-view data-table-wrapper">
          {/* Dynamic Counter */}
          <div className="asset-count-bar">
            {totalVisible < totalAll
              ? <><span style={{ fontWeight: '700', color: 'var(--primary)' }}>{totalVisible}</span> aset ditampilkan dari total <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{totalAll}</span> aset</>
              : <>Total: <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{totalAll}</span> aset &mdash; <span style={{ color: 'var(--text-secondary)' }}>{totalCategories} kategori</span></>
            }
            {(search || hasActiveFilter) && <span style={{ color: 'var(--primary)', fontStyle: 'italic', marginLeft: '2px' }}>— filter aktif</span>}
          </div>

          <table className="data-table">
            {/* === COLUMN CONTRACT — satu sumber kebenaran lebar kolom === */}
            <colgroup>
              <col className="col-name" />    {/* Nama Aset — mengambil sisa ruang */}
              <col className="col-serial" />  {/* Nomor Seri — 130px */}
              <col className="col-kondisi" /> {/* Kondisi   — 160px */}
              <col className="col-jumlah" />  {/* Jumlah    — 130px */}
              <col className="col-lokasi" />  {/* Lokasi    — 160px */}
              <col className="col-aksi" />    {/* Aksi      — 120px */}
            </colgroup>
            <thead>
              <tr>
                {[
                  { key: 'nama_aset',     label: 'Nama Aset',  align: 'left'   },
                  { key: 'serial_number', label: 'Nomor Seri', align: 'left'   },
                  { key: 'kondisi',       label: 'Kondisi / Status', align: 'center' },
                ].map(col => (
                  <th key={col.key} onClick={() => toggleSort(col.key)}
                    style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', justifyContent: col.align === 'center' ? 'center' : 'flex-start', width: '100%' }}>
                      {col.label}
                      {sortKey === col.key
                        ? (sortDir === 'asc' ? <ChevronUp size={13} style={{ color: 'var(--primary)' }} /> : <ChevronDown size={13} style={{ color: 'var(--primary)' }} />)
                        : <ChevronsUpDown size={13} style={{ opacity: 0.35 }} />
                      }
                    </span>
                  </th>
                ))}
                <th>Jumlah</th>
                <th>Lokasi</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {(categoryRows.length === 0) ? (
                <tr><td colSpan={6} className="empty-state" style={{ padding: '60px 16px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                    <Package size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
                    <p style={{ fontSize: '15px' }}>{search ? `Tidak ada aset yang cocok dengan "${search}"` : 'Belum ada aset'}</p>
                  </div>
                </td></tr>
              ) : (
                categoryRows.map(cat => {
                  const catExpanded = isCategoryExpanded(cat._catKey);
                  // Count total units in this category
                  const catUnitTotal = cat.nameGroups.reduce((acc, g) => acc + g.items.length, 0)
                    + cat.bulkItems.length;

                  return (
                    <Fragment key={cat._catKey}>
                      {/*  DEDICATED CATEGORY ROW (Level 1)  */}
                      <tr
                        className="cat-row"
                        onClick={() => {
                          const k = 'collapsed_' + cat._catKey;
                          setExpandedCategories(prev => {
                            const next = new Set(prev);
                            if (next.has(k)) next.delete(k); else next.add(k);
                            return next;
                          });
                        }}
                      >
                        <td colSpan={6}>
                          <div className="cat-row-inner">
                            <ChevronRight
                              size={14}
                              className={`cat-chevron ${catExpanded ? 'open' : ''}`}
                            />
                            <span className="material-symbols-outlined" style={{ fontSize: '16px', color: 'var(--primary)', opacity: 0.7 }}>folder</span>
                            <span className="cat-row-label">{cat.nama_kategori}</span>
                            <span className="cat-row-badge">{catUnitTotal}</span>
                          </div>
                        </td>
                      </tr>

                      {/*  CONTENT: Name Groups + Bulk rows (Level 2)  */}
                      {catExpanded && (
                        <>
                          {/* Individual name groups */}
                          {cat.nameGroups.map(group => {
                            /* Single-unit group — render flat */
                            if (group.items.length === 1) {
                              const item = group.items[0];
                              return (
                                <tr key={`ind-${item.id}`} className="asset-row">
                                  <td style={{ paddingLeft: '36px' }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                                      <Package size={13} style={{ flexShrink: 0, color: 'var(--primary)', marginTop: '3px', opacity: 0.8 }} />
                                      <div>
                                        <div style={{ fontWeight: '600', fontSize: '14px' }}>{item.nama_aset}</div>
                                        {item.kode_aset && <span className="asset-code-chip">{item.kode_aset}</span>}
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{ fontSize: '13px', color: 'var(--text-secondary)', fontFamily: 'ui-monospace, monospace' }}>{item.serial_number || '—'}</td>
                                  <td style={{ textAlign: 'center' }}><Badge kode={item.kondisi_kode} label={item.kondisi_nama} /></td>
                                  <td style={{ textAlign: 'center' }}><span style={{ fontWeight: '700' }}>1</span><span style={{ color: '#999', fontSize: '12px', marginLeft: '3px' }}>Unit</span></td>
                                  <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{item.nama_lokasi || '—'}</td>
                                  <td style={{ textAlign: 'center' }}>
                                    <div className="table-actions" style={{ justifyContent: 'center' }}>
                                      <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Detail" onClick={() => setDetailAsset(item)}><Eye size={13} /></button>
                                      {canManage && !statusArsip && (
                                        <>
                                          <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Tambah Serupa" onClick={() => handleAddIndividualFromItem(item)}><Plus size={13} /></button>
                                          <button className="btn btn-sm btn-icon-action btn-action-edit tooltip" data-tooltip="Edit" onClick={() => openEdit(item)}><Pencil size={13} /></button>
                                          <button className="btn btn-sm btn-icon-action btn-action-delete tooltip" data-tooltip="Hapus" onClick={() => handleDeleteIndividual(item.id)}><Trash2 size={13} /></button>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            }

                            /* Multi-unit group — collapsible (Level 2) */
                            const grpExpanded = isGroupExpanded(group._key);
                            const firstKode   = group.items[0]?.kode_aset;
                            const firstSN     = group.items[0]?.serial_number;
                            const firstKondisi = group.items[0];
                            const firstLokasi = group.items[0]?.nama_lokasi;
                            return (
                              <Fragment key={group._key}>
                                <tr
                                  className={`grp-row ${grpExpanded ? 'expanded' : ''}`}
                                  onClick={() => toggleGroup(group._key)}
                                >
                                  <td style={{ paddingLeft: '36px' }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                                      <ChevronRight size={13} style={{ flexShrink: 0, color: 'var(--primary)', transition: 'transform 0.2s', transform: grpExpanded ? 'rotate(90deg)' : 'none', marginTop: '3px' }} />
                                      <Package size={13} style={{ flexShrink: 0, color: 'var(--primary)', marginTop: '3px', opacity: 0.8 }} />
                                      <div>
                                        <div style={{ fontWeight: '600', fontSize: '14px' }}>{group.nama_aset}</div>
                                        {firstKode && <span className="asset-code-chip">{firstKode}</span>}
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{ fontSize: '13px', color: 'var(--text-secondary)', fontFamily: 'ui-monospace, monospace' }}>
                                    {firstSN || '-'}
                                  </td>
                                  <td style={{ textAlign: 'center' }}>
                                    {firstKondisi
                                      ? <><Badge kode={firstKondisi.kondisi_kode} label={firstKondisi.kondisi_nama} />{group.items.length > 1 && <span style={{ fontSize: '10px', color: 'var(--text-secondary)', marginLeft: '3px' }}>+{group.items.length - 1}</span>}
                                        </>
                                      : <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>-</span>}
                                  </td>
                                  <td style={{ textAlign: 'center' }}>
                                    <span style={{ fontWeight: '700' }}>{group.items.length}</span>
                                    <span style={{ color: '#999', fontSize: '12px', marginLeft: '3px' }}>Unit</span>
                                  </td>
                                  <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                                    {firstLokasi || '-'}
                                  </td>
                                  <td style={{ textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                                    <div className="table-actions" style={{ justifyContent: 'center' }}>
                                      <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Detail Umum" onClick={() => setDetailAsset({ ...group.items[0], isGroupDetail: true, groupCount: group.items.length })}><Eye size={13} /></button>
                                      {canManage && !statusArsip && (
                                        <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Tambah Unit Serupa" onClick={() => handleAddIndividualFromItem(group.items[0])}><Plus size={13} /></button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                {grpExpanded && group.items.map(item => (
                                  <tr key={`unit-${item.id}`} className="unit-row">
                                    <td style={{ paddingLeft: '64px' }}>
                                      <code className="unit-code">{item.kode_aset || '—'}</code>
                                    </td>
                                    <td style={{ fontSize: '13px', color: 'var(--text-secondary)', fontFamily: 'ui-monospace, monospace' }}>{item.serial_number || '—'}</td>
                                    <td style={{ textAlign: 'center' }}><Badge kode={item.kondisi_kode} label={item.kondisi_nama} /></td>
                                    <td style={{ textAlign: 'center' }}><span style={{ fontWeight: '700' }}>1</span><span style={{ color: '#999', fontSize: '12px', marginLeft: '3px' }}>Unit</span></td>
                                    <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{item.nama_lokasi || '—'}</td>
                                    <td style={{ textAlign: 'center' }}>
                                      <div className="table-actions" style={{ justifyContent: 'center' }}>
                                        <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Detail" onClick={e => { e.stopPropagation(); setDetailAsset(item); }}><Eye size={13} /></button>
                                        {canManage && !statusArsip && (
                                          <>
                                            <button className="btn btn-sm btn-icon-action btn-action-edit tooltip" data-tooltip="Edit" onClick={e => { e.stopPropagation(); openEdit(item); }}><Pencil size={13} /></button>
                                            <button className="btn btn-sm btn-icon-action btn-action-delete tooltip" data-tooltip="Hapus" onClick={e => { e.stopPropagation(); handleDeleteIndividual(item.id); }}><Trash2 size={13} /></button>
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                            ))}
                              </Fragment>
                            );
                          })}

                          {/* Bulk items */}
                          {cat.bulkItems.map(asset => {
                            const tot = parseInt(asset.total_stok || '0', 10);
                            return (
                              <tr key={`bulk-${asset.id}`} className="grp-row" style={{ cursor: 'pointer' }}
                                onClick={() => { setDetailAsset({ ...asset, isGroupDetail: true }); fetchDetailBulkUnits(asset.id); }}>
                                <td style={{ paddingLeft: '36px' }}>
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                                    <Layers size={13} style={{ flexShrink: 0, color: 'var(--primary)', marginTop: '3px', opacity: 0.8 }} />
                                    <div>
                                      <div style={{ fontWeight: '600', fontSize: '14px' }}>{asset.nama_aset}</div>
                                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Massal • {asset.nama_kategori}</div>
                                    </div>
                                  </div>
                                </td>
                                <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>—</td>
                                <td style={{ textAlign: 'center' }}>
                                  {(() => {
                                    const s = getStokStatusBadge(asset);
                                    return <span className={`badge ${s.cssClass}`}>{s.label}</span>;
                                  })()}
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <span style={{ fontWeight: '700', color: parseInt(asset.stok_tersedia ?? 0) === 0 ? 'var(--text-secondary)' : 'inherit' }}>
                                    {parseInt(asset.stok_tersedia ?? 0)}
                                  </span>
                                  <span style={{ color: '#999', fontSize: '12px', marginLeft: '3px' }}>{asset.satuan_nama || 'Unit'}</span>
                                </td>
                                <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{asset.nama_lokasi || '—'}</td>
                                <td style={{ textAlign: 'center' }}>
                                  <div className="table-actions" style={{ justifyContent: 'center' }}>
                                    <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Detail"
                                    onClick={(e) => { e.stopPropagation(); setDetailAsset({ ...asset, isGroupDetail: true }); }}>
                                      <Eye size={13} />
                                    </button>
                                    {canManage && !statusArsip && (
                                      <>
                                        <button className="btn btn-sm btn-icon-action btn-action-view tooltip" data-tooltip="Tambah Stok"
                                          onClick={(e) => { e.stopPropagation(); openTambahStok(asset); }}>
                                          <Plus size={13} />
                                        </button>
                                        <button className="btn btn-sm btn-icon-action btn-action-edit tooltip" data-tooltip="Edit"
                                          onClick={(e) => { e.stopPropagation(); openEdit(asset); }}>
                                          <Pencil size={13} />
                                        </button>
                                        <button className="btn btn-sm btn-icon-action btn-action-delete tooltip" data-tooltip="Hapus"
                                          onClick={(e) => { e.stopPropagation(); handleDeleteBulk(asset.id); }}>
                                          <Trash2 size={13} />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}

                        </>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/*  Mobile Card View  */}
      {!loading && (
        <div className="asset-card-view">
          {/* Mobile counter + sort row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 4px 10px', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              {totalVisible < totalAll
                ? <><span style={{ fontWeight: '700', color: 'var(--primary)' }}>{totalVisible}</span> dari {totalAll} aset</>  
                : <><span style={{ fontWeight: '700' }}>{totalAll}</span> aset</>}
            </span>
            {/* Mobile Sort Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setMobileSortOpen(o => !o)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '5px', padding: '6px 12px',
                  border: `1.5px solid ${sortKey ? 'var(--primary)' : 'var(--border-color)'}`,
                  borderRadius: '8px', background: sortKey ? 'rgba(0,103,99,0.07)' : 'var(--surface-container-lowest)',
                  color: sortKey ? 'var(--primary)' : 'var(--text-primary)',
                  fontSize: '13px', fontWeight: '500', cursor: 'pointer',
                }}
              >
                <ArrowUpDown size={13} />
                {sortKey
                  ? `${{'nama_aset':'Nama','serial_number':'No. Seri','kategori':'Kategori','kondisi':'Kondisi'}[sortKey]} ${sortDir==='asc'?'A’Z':'Z’A'}`
                  : 'Urutkan'}
                <ChevronDown size={12} />
              </button>
              {mobileSortOpen && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 200 }} onClick={() => setMobileSortOpen(false)} />
                  <div style={{
                    position: 'absolute', top: '110%', right: 0, zIndex: 201, minWidth: '180px',
                    background: 'var(--surface)', border: '1px solid var(--border-color)',
                    borderRadius: '10px', boxShadow: '0 8px 24px rgba(0,0,0,.15)', overflow: 'hidden', padding: '4px 0',
                  }}>
                    {[{key:'',label:'Urutan Default'},{key:'nama_aset',label:'Nama Aset'},{key:'serial_number',label:'Nomor Seri'},{key:'kategori',label:'Kategori'},{key:'kondisi',label:'Kondisi'}].map(opt => (
                      <div key={opt.key}>
                        {opt.key && ['asc','desc'].map(dir => (
                          <button key={dir} onClick={() => { setSortKey(opt.key); setSortDir(dir); setMobileSortOpen(false); }}
                            style={{
                              width:'100%', padding:'9px 14px', border:'none', background: sortKey===opt.key&&sortDir===dir ? 'rgba(0,103,99,0.08)' : 'none',
                              textAlign:'left', cursor:'pointer', fontSize:'13px',
                              color: sortKey===opt.key&&sortDir===dir ? 'var(--primary)' : 'var(--text-primary)', fontWeight: sortKey===opt.key&&sortDir===dir?'700':'400',
                            }}>
                            {opt.label} {dir==='asc'?'A’Z':'Z’A'}
                          </button>
                        ))}
                        {!opt.key && (
                          <button onClick={() => { setSortKey(''); setSortDir('asc'); setMobileSortOpen(false); }}
                            style={{ width:'100%', padding:'9px 14px', border:'none', background:'none', textAlign:'left', cursor:'pointer', fontSize:'13px', color:'var(--text-secondary)' }}>
                            Urutan Default
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Mobile: Category-based card list */}
          {categoryRows.length === 0 ? (
            <div style={{ padding: '60px 16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '15px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Package size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
              <p>{search ? `Tidak ada aset cocok dengan "${search}"` : 'Belum ada aset'}</p>
            </div>
          ) : categoryRows.map(cat => {
            const catExpanded = isCategoryExpanded(cat._catKey);
            const catUnitTotal = cat.nameGroups.reduce((acc, g) => acc + g.items.length, 0)
              + cat.bulkItems.length;

            return (
              <div key={`mcat-${cat._catKey}`}>
                {/* Category header row (mobile) */}
                <div
                  onClick={() => {
                    const k = 'collapsed_' + cat._catKey;
                    setExpandedCategories(prev => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; });
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px',
                    padding: '10px 4px', borderTop: '2px solid var(--border-color)',
                    background: 'var(--surface-container)', cursor: 'pointer', userSelect: 'none',
                  }}
                >
                  <ChevronRight size={14} style={{ color: 'var(--primary)', transition: 'transform 0.2s', transform: catExpanded ? 'rotate(90deg)' : 'none', flexShrink: 0 }} />
                  <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)', flex: 1 }}>{cat.nama_kategori}</span>
                  <span style={{ background: 'var(--primary)', color: '#fff', borderRadius: '99px', fontSize: '11px', padding: '1px 8px', fontWeight: '700' }}>
                    {catUnitTotal} Unit
                  </span>
                </div>

                {/* Expanded content */}
                {catExpanded && (
                  <div style={{ paddingLeft: '12px' }}>
                    {/* Individual name-groups */}
                    {cat.nameGroups.map(group => {
                      const grpExpanded = isGroupExpanded(group._key);
                      const singleItem = group.items.length === 1 ? group.items[0] : null;

                      if (singleItem) {
                        return (
                          <div key={`mc-ind-${singleItem.id}`} style={{ borderBottom: '1px solid var(--border-color)', padding: '12px 4px' }}>
                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                                <Package size={14} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                                <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{singleItem.nama_aset}</span>
                              </div>
                              <KebabMenu actions={[
                                { label: 'Lihat Detail', icon: <Eye size={13} />, variant: 'view', onClick: () => setDetailAsset(singleItem) },
                                { label: 'Tambah Unit Serupa', icon: <Plus size={13} />, variant: 'view', show: canManage && !statusArsip, onClick: () => handleAddIndividualFromItem(singleItem) },
                                { label: 'Edit', icon: <Pencil size={13} />, variant: 'edit', show: canManage && !statusArsip, onClick: () => openEdit(singleItem) },
                                { label: 'Hapus', icon: <Trash2 size={13} />, variant: 'delete', show: canManage && !statusArsip, onClick: () => handleDeleteIndividual(singleItem.id) },
                              ]} />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
                              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>SN: {singleItem.serial_number || '—'}</span>
                              <Badge kode={singleItem.kondisi_kode} label={singleItem.kondisi_nama} />
                            </div>
                            <div style={{ marginTop: '4px' }}>
                              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}> {singleItem.nama_lokasi || '—'}</span>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={`mc-grp-${group._key}`} style={{ borderBottom: '1px solid var(--border-color)', padding: '12px 4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                              <Package size={14} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                              <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.nama_aset}</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button onClick={() => toggleGroup(group._key)}
                                style={{ display: 'flex', alignItems: 'center', gap: '3px', padding: '4px 8px', border: '1px solid var(--border-color)', borderRadius: '6px', background: grpExpanded ? 'var(--surface-container)' : 'var(--surface-container-lowest)', fontSize: '12px', fontWeight: '600', color: 'var(--primary)', cursor: 'pointer', flexShrink: 0 }}>
                                {group.items.length} Unit {grpExpanded ? <ChevronUp size={11}/> : <ChevronDown size={11}/>}
                              </button>
                              <KebabMenu actions={[
                                { label: 'Detail Umum', icon: <Eye size={13} />, variant: 'view', onClick: () => setDetailAsset({ ...group.items[0], isGroupDetail: true, groupCount: group.items.length }) },
                                { label: 'Tambah Unit Serupa', icon: <Plus size={13} />, variant: 'view', show: canManage && !statusArsip, onClick: () => handleAddIndividualFromItem(group.items[0]) }
                              ]} />
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
                            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>SN: {group.items[0]?.serial_number || '—'}...</span>
                            <Badge kode={group.items[0]?.kondisi_kode} label={group.items[0]?.kondisi_nama} />
                          </div>
                          {grpExpanded && (
                            <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed var(--border-color)' }}>
                              {group.items.map(item => (
                                <div key={`mc-unit-${item.id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--surface-container)' }}>
                                  <div>
                                    <div style={{ fontSize: '13px', fontWeight: '600' }}>{item.kode_aset || '—'}</div>
                                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>SN: {item.serial_number || '—'}</div>
                                  </div>
                                  <KebabMenu actions={[
                                    { label: 'Lihat Detail', icon: <Eye size={12} />, variant: 'view', onClick: () => setDetailAsset(item) },
                                    { label: 'Edit', icon: <Pencil size={12} />, variant: 'edit', show: canManage && !statusArsip, onClick: () => openEdit(item) },
                                    { label: 'Hapus', icon: <Trash2 size={12} />, variant: 'delete', show: canManage && !statusArsip, onClick: () => handleDeleteIndividual(item.id) },
                                  ]} />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Bulk items */}
                    {cat.bulkItems.map(a => {
                      const tot = parseInt(a.total_stok || '0', 10);
                      return (
                        <div key={`mc-bulk-${a.id}`} style={{ borderBottom: '1px solid var(--border-color)', padding: '12px 4px', cursor: 'pointer' }}
                          onClick={() => { setDetailAsset({ ...a, isGroupDetail: true }); }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                              <Layers size={14} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                              <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.nama_aset}</span>
                            </div>
                            <KebabMenu actions={[
                              { label: 'Detail', icon: <Eye size={13} />, variant: 'view', onClick: (e) => { e?.stopPropagation(); setDetailAsset({ ...a, isGroupDetail: true }); } },
                              { label: 'Tambah Stok', icon: <Plus size={13} />, variant: 'view', show: canManage && !statusArsip, onClick: (e) => { e?.stopPropagation(); openTambahStok(a); } },
                              { label: 'Edit', icon: <Pencil size={13} />, variant: 'edit', show: canManage && !statusArsip, onClick: (e) => { e?.stopPropagation(); openEdit(a); } },
                              { label: 'Hapus', icon: <Trash2 size={13} />, variant: 'delete', show: canManage && !statusArsip, onClick: (e) => { e?.stopPropagation(); handleDeleteBulk(a.id); } },
                            ]} />
                          </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', alignItems: 'center' }}>
                              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Material / Massal</div>
                              {(() => {
                                const s = getStokStatusBadge(a);
                                return <span className={`badge ${s.cssClass}`}>{s.label}</span>;
                              })()}
                            </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
                            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}> {a.nama_lokasi || '—'}</span>
                            <span style={{ fontSize: '12px', fontWeight: '600' }}>{tot} <span style={{ fontWeight: '400', color: 'var(--text-secondary)' }}>{a.satuan_nama || 'Unit'}</span></span>
                          </div>
                        </div>
                      );
                    })}

                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/*  CSS: mobile card view / desktop table show-hide  */}
      <style>{`
        .asset-card-view  { display: none; }
        .asset-table-view { display: block; }
        @media (max-width: 768px) {
          .asset-table-view { display: none !important; }
          .asset-card-view  { display: block; }
          .header-actions   { width: 100%; }
        }
      `}</style>

      {/* ────────────────────────────────────────────────────────────────────────────────────────────────────
          MODAL: Tambah Aset Baru (Unified — auto-switch Satuan / Massal)
      ──────────────────────────────────────────────────────────────────────────────────────────────────── */}
      {(() => {
        const _sat = satuanOptions.find(s => String(s.id) === String(formU.satuan_id));
        const _isUnit = _sat?.nilai?.toLowerCase() === 'unit' || _sat?.kode?.toLowerCase() === 'unit';
        return (
          <Modal
            isOpen={modalTipe === 'unified'} size="lg"
            onClose={() => { setModalTipe(null); setFormU(EMPTY_UNIFIED); setFotoU(null); setGenerateSN(false); }}
            title={
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(0,103,99,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {_isUnit ? <Package size={16} style={{ color: 'var(--primary)' }} /> : <Layers size={16} style={{ color: 'var(--primary)' }} />}
                </div>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: '700' }}>Tambah Aset Baru</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '400' }}>
                    {_isUnit ? 'Mode: Aset Satuan (Unit)' : (formU.satuan_id ? `Mode: Aset Massal (${_sat?.nilai})` : 'Pilih satuan untuk menentukan jenis aset')}
                  </div>
                </div>
              </div>
            }
            footer={<>
              <button className="btn btn-secondary" onClick={() => { setModalTipe(null); setFormU(EMPTY_UNIFIED); setFotoU(null); setGenerateSN(false); }}>Batal</button>
              <button className="btn btn-primary" onClick={handleSubmitUnified}>Simpan Aset</button>
            </>}
          >
            <form onSubmit={handleSubmitUnified} style={{ padding: '24px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>Foto Aset</div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <PhotoUploadInput label="Foto Aset" required value={fotoU} onChange={setFotoU} />
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>Data Umum Aset</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div className="form-row" style={{ margin: 0 }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Kategori *</label>
                        <select className="form-control" value={formU.kategori_id} onChange={e => setFormU(p => ({ ...p, kategori_id: e.target.value }))} required>
                          <option value="">Pilih Kategori</option>
                          {allKategori.map(c => <option key={c.id} value={c.id}>{c.nama_kategori}</option>)}
                        </select>
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Nama Aset (Merek &amp; Tipe) *</label>
                        <input type="text" className="form-control" value={formU.nama_aset} onChange={e => setFormU(p => ({ ...p, nama_aset: e.target.value }))} placeholder="Contoh: Ubiquiti U6-Lite" required />
                      </div>
                    </div>
                    <div className="form-row" style={{ margin: 0 }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Kode Aset *</label>
                        <input type="text" className="form-control" value={formU.kode_aset} onChange={e => setFormU(p => ({ ...p, kode_aset: e.target.value }))} placeholder="Contoh: UBNT-AP-001" required />
                        {_isUnit && parseInt(formU.total_stok) > 1 && formU.kode_aset && (
                          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}> Contoh: {formU.kode_aset}-1, {formU.kode_aset}-2, ...</div>
                        )}
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Deskripsi / Spesifikasi *</label>
                        <input type="text" className="form-control" value={formU.spesifikasi} onChange={e => setFormU(p => ({ ...p, spesifikasi: e.target.value }))} placeholder="Kapasitas, RAM, kelengkapan..." required />
                      </div>
                    </div>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>Data Detail</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div className="form-row" style={{ margin: 0 }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Asal Usul *</label>
                        <select className="form-control" value={formU.asal_usul_id} onChange={e => setFormU(p => ({ ...p, asal_usul_id: e.target.value }))} required>
                          <option value="">Pilih Asal Usul</option>
                          {asalUsulOptions.map(o => <option key={o.id} value={o.id}>{o.nilai}</option>)}
                        </select>
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Tanggal Masuk *</label>
                        <input type="date" className="form-control" value={formU.tanggal_masuk} onChange={e => setFormU(p => ({ ...p, tanggal_masuk: e.target.value }))} required />
                      </div>
                    </div>
                    <div className="form-row" style={{ margin: 0 }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Lokasi Gudang *</label>
                        <select className="form-control" value={formU.lokasi_gudang_id} onChange={e => setFormU(p => ({ ...p, lokasi_gudang_id: e.target.value }))} required>
                          <option value="">Pilih Lokasi</option>
                          {locations.map(l => <option key={l.id} value={l.id}>{l.nama_lokasi}</option>)}
                        </select>
                      </div>
                      <div className="form-group" style={{ margin: 0 }} />
                    </div>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>Jumlah &amp; Satuan</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Total Stok *</label>
                      <input type="number" min="1" className="form-control" value={formU.total_stok}
                        onChange={e => setFormU(p => ({ ...p, total_stok: e.target.value }))} placeholder="1" required />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Satuan *</label>
                      <select className="form-control" value={formU.satuan_id}
                        onChange={e => {
                          const sid = e.target.value;
                          const sat = satuanOptions.find(s => String(s.id) === sid);
                          const isU = sat?.nilai?.toLowerCase() === 'unit' || sat?.kode?.toLowerCase() === 'unit';
                          setFormU(p => ({ ...p, satuan_id: sid, ...(!isU ? { kondisi_id: '', catatan_kondisi: '', serial_number: '' } : {}) }));
                          if (!isU) setGenerateSN(false);
                        }} required>
                        <option value="">Pilih Satuan</option>
                        {satuanOptions.map(s => <option key={s.id} value={s.id}>{s.nilai}</option>)}
                      </select>
                    </div>
                  </div>
                  {formU.satuan_id && (
                    <div style={{ marginTop: '10px', padding: '10px 14px', borderRadius: '8px', background: _isUnit ? 'rgba(0,103,99,0.07)' : 'rgba(57,102,99,0.07)', border: `1px solid ${_isUnit ? 'rgba(0,103,99,0.2)' : 'rgba(57,102,99,0.2)'}`, fontSize: '13px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                      {_isUnit ? <Package size={14} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '1px' }} /> : <Layers size={14} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '1px' }} />}
                      <span>{_isUnit
                        ? `Mode Aset Satuan — setiap unit dicatat secara individual.${parseInt(formU.total_stok) > 1 ? ` Kode aset akan diberi akhiran (-1, -2, ...)` : ''}`
                        : `Mode Aset Massal — satu entri dengan total stok ${formU.total_stok || '-'} ${_sat?.nilai || ''}.`}
                      </span>
                    </div>
                  )}
                </div>
                {_isUnit && (
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>Data Khusus Aset Satuan</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                          <label className="form-label" style={{ margin: 0 }}>Serial Number</label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--primary)', cursor: 'pointer', fontWeight: '500' }}>
                            <input type="checkbox" checked={generateSN}
                              onChange={e => { setGenerateSN(e.target.checked); if (e.target.checked) setFormU(p => ({ ...p, serial_number: '' })); }}
                              style={{ accentColor: 'var(--primary)', width: '15px', height: '15px' }} />
                            Generate otomatis
                          </label>
                        </div>
                        <input type="text" className="form-control"
                          value={generateSN ? '' : formU.serial_number}
                          onChange={e => setFormU(p => ({ ...p, serial_number: e.target.value }))}
                          placeholder={generateSN ? '(akan di-generate otomatis oleh sistem)' : 'Kosongkan jika tidak ada'}
                          disabled={generateSN}
                          style={generateSN ? { background: 'var(--surface-container)', color: 'var(--text-secondary)', fontStyle: 'italic' } : {}} />
                      </div>
                      <div className="form-row" style={{ margin: 0 }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">Kondisi *</label>
                          <select className="form-control" value={formU.kondisi_id} onChange={e => setFormU(p => ({ ...p, kondisi_id: e.target.value }))} required>
                            <option value="">Pilih Kondisi</option>
                            {getKondisiForKategori(formU.kategori_id, allKategori, kondisiOptions)
                              .map(o => <option key={o.id} value={o.id}>{o.nilai}</option>)}
                          </select>
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">Catatan Kondisi</label>
                          <input type="text" className="form-control" value={formU.catatan_kondisi} onChange={e => setFormU(p => ({ ...p, catatan_kondisi: e.target.value }))} placeholder="Opsional" />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </form>
          </Modal>
        );
      })()}

      {/* 
          MODAL: Edit Aset Satuan (edit-only)
       */}
      <Modal
        isOpen={modalTipe === 'individual' && !!editingAsset} size="lg"
        onClose={() => { setModalTipe(null); setEditingAsset(null); setFormI(EMPTY_INDIVIDUAL); }}
        title={editingAsset
          ? <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(0,103,99,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--icon-primary)', flexShrink: 0 }}>
                <Package size={16} />
              </div>
              <div>
                <div style={{ fontSize: '16px', fontWeight: '700' }}>{editingAsset.nama_aset}</div>
                {editingAsset.kode_aset && <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '400' }}>{editingAsset.kode_aset}</div>}
              </div>
            </div>
          : 'Edit Aset Satuan'}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setModalTipe(null); setEditingAsset(null); setFormI(EMPTY_INDIVIDUAL); }}>Batal</button>
          <button className="btn btn-primary" onClick={handleSubmitIndividual}>Perbarui</button>
        </>}
      >
        <form onSubmit={handleSubmitIndividual} style={{ padding: '24px' }}>
          {/* Layout 1-kolom bersusun */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>

            {/*  Foto Aset  */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                Foto Aset
              </div>
              
              {!editingAsset ? (
                <div className="form-group" style={{ margin: 0 }}>
                <PhotoUploadInput
                  label="Foto Aset"
                  required
                  value={fotoI}
                  onChange={setFotoI}
                />
              </div>
              ) : (
                <div style={{ width: '75%', margin: '0 auto' }}>
                  <FotoViewer
                    src={editingAsset.foto_aset}
                    label=""
                    onEdit={canManage ? (file) => handleUpdateFotoAsset(file, editingAsset) : undefined}
                  />
                </div>
              )}
            </div>

            {/*  Seksi 1: Data Umum Aset  */}
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                  Data Umum Aset
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="form-row" style={{ margin: 0 }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Kategori *</label>
                      <select className="form-control" value={formI.kategori_id} onChange={e => setFormI({ ...formI, kategori_id: e.target.value })} required>
                        <option value="">Pilih Kategori</option>
                        {allKategori.map(c => <option key={c.id} value={c.id}>{c.nama_kategori}</option>)}
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Nama Aset (Merek & Tipe) *</label>
                      <input type="text" className="form-control" value={formI.nama_aset} onChange={e => setFormI({ ...formI, nama_aset: e.target.value })} placeholder="Contoh: Ubiquiti U6-Lite" required />
                    </div>
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Kode Aset</label>
                      <input type="text" className="form-control" value={formI.kode_aset} onChange={e => setFormI({ ...formI, kode_aset: e.target.value })} placeholder="Opsional / Otomatis" />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Deskripsi Alat *</label>
                      <input type="text" className="form-control" value={formI.spesifikasi} onChange={e => setFormI({ ...formI, spesifikasi: e.target.value })} placeholder="Kapasitas, RAM, kelengkapan..." required />
                    </div>
                  </div>
                </div>
              </div>

              {/*  Seksi 2: Data Khusus Aset  */}
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                  Data Khusus Aset
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="form-row" style={{ margin: 0 }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Serial Number</label>
                      <input type="text" className="form-control" value={formI.serial_number} onChange={e => setFormI({ ...formI, serial_number: e.target.value })} placeholder="Opsional" />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Asal Usul *</label>
                      <select className="form-control" value={formI.asal_usul_id} onChange={e => setFormI({ ...formI, asal_usul_id: e.target.value })} required>
                        <option value="">Pilih Asal Usul</option>
                        {asalUsulOptions.map(o => <option key={o.id} value={o.id}>{o.nilai}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Tanggal Masuk *</label>
                      <input type="date" className="form-control" value={formI.tanggal_masuk} onChange={e => setFormI({ ...formI, tanggal_masuk: e.target.value })} required />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Kondisi *</label>
                      <select className="form-control" value={formI.kondisi_id}
                        onChange={e => setFormI({ ...formI, kondisi_id: e.target.value })} required>
                        <option value="">Pilih Kondisi</option>
                        {getKondisiForKategori(formI.kategori_id, allKategori, kondisiOptions)
                          .map(o => <option key={o.id} value={o.id}>{o.nilai}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Lokasi Gudang *</label>
                      <select className="form-control" value={formI.lokasi_gudang_id} onChange={e => setFormI({ ...formI, lokasi_gudang_id: e.target.value })} required>
                        <option value="">Pilih Lokasi</option>
                        {locations.map(l => <option key={l.id} value={l.id}>{l.nama_lokasi}</option>)}
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Catatan Kondisi</label>
                      <input type="text" className="form-control" value={formI.catatan_kondisi} onChange={e => setFormI({ ...formI, catatan_kondisi: e.target.value })} placeholder="Opsional" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
        </form>
      </Modal>

      {/* 
          MODAL: Tambah / Edit Aset Bulk
       */}
      <Modal
        isOpen={modalTipe === 'bulk' && !!editingAsset} size="lg"
        onClose={() => { setModalTipe(null); setEditingAsset(null); setFormB(EMPTY_BULK); }}
        title={editingAsset
          ? <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(57,102,99,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--icon-secondary)', flexShrink: 0 }}>
                <Layers size={16} />
              </div>
              <div>
                <div style={{ fontSize: '16px', fontWeight: '700' }}>{editingAsset.nama_aset}</div>
                {editingAsset.kode_aset && <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '400' }}>{editingAsset.kode_aset}</div>}
              </div>
            </div>
          : 'Edit Aset Massal'}
        footer={<>
          <button className="btn btn-secondary" onClick={() => { setModalTipe(null); setEditingAsset(null); setFormB(EMPTY_BULK); }}>Batal</button>
          <button className="btn btn-primary" onClick={handleSubmitBulk}>Perbarui</button>
        </>}
      >
        <form onSubmit={handleSubmitBulk} style={{ padding: '24px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>

            {/*  Foto Aset  */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                Foto Aset
              </div>
              {!editingAsset ? (
                <div className="form-group" style={{ margin: 0 }}>
                  <PhotoUploadInput label="Foto Aset" required value={fotoB} onChange={setFotoB} />
                </div>
              ) : (
                <div style={{ width: '75%', margin: '0 auto' }}>
                  <FotoViewer
                    src={editingAsset.foto_aset}
                    label=""
                    onEdit={canManage ? (file) => handleUpdateFotoAsset(file, editingAsset) : undefined}
                  />
                </div>
              )}
            </div>

            {/*  Seksi 1: Data Umum Aset  */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                Data Umum Aset
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-row" style={{ margin: 0 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Kategori *</label>
                    <select className="form-control" value={formB.kategori_id} onChange={e => setFormB({ ...formB, kategori_id: e.target.value })} required>
                      <option value="">Pilih Kategori</option>
                      {allKategori.map(c => <option key={c.id} value={c.id}>{c.nama_kategori}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Nama Aset (Merek & Tipe) *</label>
                    <input type="text" className="form-control" value={formB.nama_aset} onChange={e => setFormB({ ...formB, nama_aset: e.target.value })} placeholder="Contoh: Mouse Logitech M170" required />
                  </div>
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Kode Aset *</label>
                    <input type="text" className="form-control" value={formB.kode_aset} onChange={e => setFormB({ ...formB, kode_aset: e.target.value })} placeholder="Contoh: MOUSE-LOG-001" required />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Deskripsi / Spesifikasi *</label>
                    <input type="text" className="form-control" value={formB.spesifikasi} onChange={e => setFormB({ ...formB, spesifikasi: e.target.value })} placeholder="Warna, kapasitas, kelengkapan..." required />
                  </div>
                </div>
              </div>
            </div>

            {/*  Seksi 2: Jumlah & Satuan  */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                Jumlah & Satuan
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Total Stok *</label>
                  <input type="number" min="1" className="form-control" value={formB.total_stok} onChange={e => setFormB({ ...formB, total_stok: e.target.value })} required />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Satuan *</label>
                  <select className="form-control" value={formB.satuan_id} onChange={e => setFormB({ ...formB, satuan_id: e.target.value })} required>
                    <option value="">Pilih Satuan</option>
                    {satuanOptions.map(s => <option key={s.id} value={s.id}>{s.nilai}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/*  Seksi 3: Data Detail  */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '12px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                Data Detail
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-row" style={{ margin: 0 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Asal Usul *</label>
                    <select className="form-control" value={formB.asal_usul_id} onChange={e => setFormB({ ...formB, asal_usul_id: e.target.value })} required>
                      <option value="">Pilih Asal Usul</option>
                      {asalUsulOptions.map(o => <option key={o.id} value={o.id}>{o.nilai}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Tanggal Masuk *</label>
                    <input type="date" className="form-control" value={formB.tanggal_masuk} onChange={e => setFormB({ ...formB, tanggal_masuk: e.target.value })} required />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                  </div>
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Lokasi Gudang *</label>
                    <select className="form-control" value={formB.lokasi_gudang_id} onChange={e => setFormB({ ...formB, lokasi_gudang_id: e.target.value })} required>
                      <option value="">Pilih Lokasi</option>
                      {locations.map(l => <option key={l.id} value={l.id}>{l.nama_lokasi}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                  </div>
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Total Stok *</label>
                    <input type="number" className="form-control" value={formB.total_stok} onChange={e => setFormB({ ...formB, total_stok: e.target.value })} required />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Satuan *</label>
                    <select className="form-control" value={formB.satuan_id} onChange={e => setFormB({ ...formB, satuan_id: e.target.value })} required>
                      <option value="">Pilih Satuan</option>
                      {satuanOptions.map(s => <option key={s.id} value={s.id}>{s.nilai}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </form>
      </Modal>


      {/* 
          MODAL: Detail Aset
       */}
      <Modal
        isOpen={!!detailAsset} size="md"
        onClose={() => setDetailAsset(null)}
        title="Detail Aset"
        footer={<button className="btn btn-secondary" onClick={() => setDetailAsset(null)}>Tutup</button>}
      >
        {detailAsset && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* Header: Foto Aset & Nama */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ width: '100%', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)', background: 'var(--surface-container-low)' }}>
                <FotoViewer src={detailAsset.foto_aset} label="" />
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'var(--surface-container-highest)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: detailAsset._tipe === 'individual' ? 'var(--icon-primary)' : 'var(--icon-secondary)' }}>
                  {detailAsset._tipe === 'individual' ? <Package size={24} /> : <Layers size={24} />}
                </div>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: '700', margin: '0 0 4px 0' }}>{detailAsset.nama_aset}</h3>
                  <div style={{ fontSize: '14px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                    {detailAsset.kode_aset || 'Belum ada kode'}
                  </div>
                </div>
              </div>
            </div>

            {/* Informasi Umum */}
            <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Info size={18} /> {detailAsset.isGroupDetail ? 'Data Umum Aset' : 'Informasi Umum'}
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Kategori</div>
                <div style={{ fontWeight: '600' }}>{detailAsset.nama_kategori}</div>
                
                {detailAsset._tipe === 'individual' && !detailAsset.isGroupDetail && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Serial Number</div>
                    <div style={{ fontWeight: '600' }}>{detailAsset.serial_number || '—'}</div>
                  </>
                )}
                
                {detailAsset._tipe === 'bulk' && (
                  <>
                    <div style={{ color: 'var(--text-secondary)' }}>Total Unit</div>
                    <div style={{ fontWeight: '700' }}>
                      {detailAsset.satuan_nama?.toLowerCase() === 'pcs' ? parseInt(detailAsset.total_stok) : Number(detailAsset.total_stok)} {detailAsset.satuan_nama}
                    </div>
                  </>
                )}
                
                <div style={{ color: 'var(--text-secondary)' }}>Asal Usul</div>
                <div style={{ fontWeight: '600' }}>{detailAsset.asal_usul_nama || '—'}</div>
                
                <div style={{ color: 'var(--text-secondary)' }}>Deskripsi</div>
                <div style={{ fontWeight: '600' }}>{detailAsset.spesifikasi || '—'}</div>
              </div>
            </section>

            {/* Kondisi & Lokasi / Total Unit */}
            {detailAsset.isGroupDetail && detailAsset._tipe === 'individual' ? (
              <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Box size={18} /> Informasi Grup
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                  <div style={{ color: 'var(--text-secondary)' }}>Total Unit Serupa</div>
                  <div><strong style={{ fontSize: '15px', color: 'var(--primary)' }}>{detailAsset.groupCount}</strong> Unit</div>
                  <div style={{ gridColumn: '1/-1', color: 'var(--text-secondary)', fontSize: '12px', fontStyle: 'italic', marginTop: '4px' }}>
                    * Nomor Seri, Lokasi, dan Kondisi dapat dilihat pada masing-masing baris unit di dalam grup ini.
                  </div>
                </div>
              </section>
            ) : (
              <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <MapPin size={18} /> Kondisi & Lokasi
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                  {detailAsset._tipe === 'individual' ? (
                    <>
                      <div style={{ color: 'var(--text-secondary)' }}>Kondisi</div>
                      <div><Badge kode={detailAsset.kondisi_kode} label={detailAsset.kondisi_nama} /></div>
                      <div style={{ color: 'var(--text-secondary)' }}>Catatan Kondisi</div>
                      <div style={{ fontWeight: '600' }}>{detailAsset.catatan_kondisi || '—'}</div>
                      <div style={{ color: 'var(--text-secondary)' }}>Lokasi Gudang</div>
                      <div style={{ fontWeight: '600' }}>{detailAsset.nama_lokasi || '—'}</div>
                    </>
                  ) : (
                    <>
                      <div style={{ color: 'var(--text-secondary)' }}>Kondisi</div>
                      <div>
                        {(() => {
                          const s = getStokStatusBadge(detailAsset);
                          return <span className={`badge ${s.cssClass}`}>{s.label}</span>;
                        })()}
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>Lokasi Gudang</div>
                      <div style={{ fontWeight: '600' }}>{detailAsset.nama_lokasi || '—'}</div>
                    </>
                  )}
                </div>
              </section>
            )}



            {/* Waktu & Pencatat */}
            <section style={{ background: 'var(--surface-container-low)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <p style={{ fontWeight: '700', fontSize: '14px', marginBottom: '16px', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={18} /> Waktu Pencatatan
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '7px 12px', fontSize: '14px' }}>
                <div style={{ color: 'var(--text-secondary)' }}>Tanggal Masuk</div>
                <div style={{ fontWeight: '600' }}>{detailAsset.tanggal_masuk ? new Date(detailAsset.tanggal_masuk).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Ditambahkan Pada</div>
                <div style={{ fontWeight: '600' }}>{detailAsset.created_at ? new Date(detailAsset.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</div>
                <div style={{ color: 'var(--text-secondary)' }}>Ditambahkan Oleh</div>
                <div style={{ fontWeight: '600' }}>{detailAsset.created_by_nama || 'Sistem / Anonim'}</div>
              </div>
            </section>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!confirmDelete}
        variant="danger"
        title="Hapus Aset?"
        message={`Aset "${confirmDelete?.nama}" akan dihapus permanen. Data yang sudah dihapus tidak dapat dikembalikan.`}
        confirmText="Ya, Hapus"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(null)}
      />

      
      {/* ── Modal: Tambah Stok Massal ── */}
      <Modal
        isOpen={!!addStokModal}
        size="sm"
        onClose={() => setAddStokModal(null)}
        title="Tambah Stok Material"
        footer={<>
          <button className="btn btn-secondary" onClick={() => setAddStokModal(null)} disabled={addStokLoading}>Batal</button>
          <button className="btn btn-primary" onClick={handleTambahStok} disabled={addStokLoading}>
            {addStokLoading ? 'Menyimpan...' : 'Simpan Penambahan'}
          </button>
        </>}
      >
        {addStokModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

            {/* Banner konteks aset */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', background: 'rgba(0,103,99,0.07)', borderLeft: '3px solid var(--primary)', borderRadius: '8px' }}>
              <Layers size={20} style={{ color: 'var(--primary)', flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)' }}>{addStokModal.nama_aset}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Kode: <code style={{ fontSize: '11px' }}>{addStokModal.kode_aset || '—'}</code>
                  &nbsp;•&nbsp;Stok saat ini: <strong>{addStokModal.stok_tersedia} {addStokModal.satuan_nama || 'unit'}</strong>
                </div>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Jumlah yang Ditambahkan *</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="number" className="form-control" min={1}
                  value={addStokJumlah}
                  onChange={e => setAddStokJumlah(parseInt(e.target.value) || 1)}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{addStokModal.satuan_nama || 'unit'}</span>
              </div>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Tanggal Penerimaan *</label>
              <input
                type="date" className="form-control"
                value={addStokTanggal}
                onChange={e => setAddStokTanggal(e.target.value)}
              />
            </div>

            {/* Preview stok setelah penambahan */}
            <div style={{ padding: '10px 14px', background: 'rgba(0,103,99,0.06)', borderRadius: '8px', fontSize: '13px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Stok setelah penambahan:</span>
              <span style={{ fontWeight: '700', color: 'var(--primary)', fontSize: '15px' }}>
                {parseInt(addStokModal.stok_tersedia || 0) + parseInt(addStokJumlah || 0)} {addStokModal.satuan_nama || 'unit'}
              </span>
            </div>

            {/* Catatan */}
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Catatan (opsional)</label>
              <input
                type="text" className="form-control"
                value={addStokCatatan}
                onChange={e => setAddStokCatatan(e.target.value)}
                placeholder="Contoh: Pembelian batch Juni 2025 — PO #12345"
              />
            </div>



            {/* Riwayat penambahan sebelumnya */}
            {riwayatLoading ? (
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontStyle: 'italic' }}>Memuat riwayat...</div>
            ) : riwayatStok.length > 0 && (
              <div>
                <div style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>Riwayat Penambahan Sebelumnya</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {riwayatStok.map((r, idx) => (
                    <div key={r.id} style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: idx % 2 === 0 ? 'var(--surface-container-lowest)' : 'transparent',
                      border: '1px solid var(--border-color)',
                      fontSize: '12px',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <span style={{ fontWeight: '700', color: 'var(--primary)', fontSize: '14px' }}>+{r.jumlah_ditambah} <span style={{ fontSize: '11px', fontWeight: '400' }}>{addStokModal?.satuan_nama || 'unit'}</span></span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          {r.tanggal_penerimaan
                            ? new Date(r.tanggal_penerimaan).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
                            : new Date(r.tanggal_dicatat).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <span>👤 {r.ditambahkan_oleh}</span>
                        {r.catatan && <span style={{ fontStyle: 'italic' }}>📝 {r.catatan}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Dialog Konfirmasi Penambahan Aset ── */}
      {confirmAddData && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 10000,
          background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
        }}>
          <div style={{
            background: 'var(--surface)', borderRadius: '16px',
            boxShadow: '0 24px 60px rgba(0,0,0,0.25)',
            width: '100%', maxWidth: '480px',
            overflow: 'hidden', animation: 'fadeInScale 0.18s ease'
          }}>
            {/* Header */}
            <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(0,103,99,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '20px', color: 'var(--primary)' }}>fact_check</span>
                </div>
                <div>
                  <div style={{ fontWeight: '700', fontSize: '16px', color: 'var(--text-primary)' }}>Konfirmasi Penambahan Aset</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Periksa data sebelum ditambahkan ke inventaris</div>
                </div>
              </div>
            </div>

            {/* Body — ringkasan data */}
            <div style={{ padding: '16px 24px', display: 'flex', gap: '16px' }}>
              {/* Foto thumbnail */}
              {confirmAddData.fotoPreview && (
                <div style={{ flexShrink: 0 }}>
                  <img
                    src={confirmAddData.fotoPreview} alt="Foto aset"
                    style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '10px', border: '1px solid var(--border-color)' }}
                  />
                </div>
              )}
              {/* Data */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '13.5px' }}>
                {[
                  { label: 'Jenis Aset',     value: confirmAddData.isUnit ? 'Aset Satuan' : 'Aset Massal' },
                  { label: 'Nama Aset',      value: confirmAddData.formU.nama_aset || '—' },
                  { label: 'Kode Aset',      value: confirmAddData.formU.kode_aset || '—' },
                  { label: 'Kategori',       value: confirmAddData.resolvedNames.kategori },
                  confirmAddData.isUnit && { label: 'Kondisi',       value: confirmAddData.resolvedNames.kondisi },
                  confirmAddData.isUnit && { label: 'Serial Number', value: confirmAddData.generateSN ? 'Generate otomatis' : (confirmAddData.formU.serial_number || '—') },
                  { label: confirmAddData.isUnit ? 'Jumlah Unit' : 'Jumlah Stok',
                    value: `${confirmAddData.formU.total_stok || 1} ${confirmAddData.isUnit ? 'Unit' : confirmAddData.resolvedNames.satuan}` },
                  { label: 'Lokasi',         value: confirmAddData.resolvedNames.lokasi },
                  { label: 'Tanggal Masuk',  value: confirmAddData.formU.tanggal_masuk
                    ? new Date(confirmAddData.formU.tanggal_masuk).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
                    : '—' },
                ].filter(Boolean).map(({ label, value }) => (
                  <div key={label} style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ color: 'var(--text-secondary)', minWidth: '110px', flexShrink: 0 }}>{label}</span>
                    <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer — tombol */}
            <div style={{ padding: '12px 24px 20px', display: 'flex', gap: '10px', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color)' }}>
              <button
                onClick={() => setConfirmAddData(null)}
                disabled={confirmAddLoading}
                style={{ padding: '10px 20px', borderRadius: '10px', border: '1.5px solid var(--border-color)', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', fontWeight: '600', fontSize: '14px' }}
              >
                Periksa Kembali
              </button>
              <button
                onClick={handleConfirmAdd}
                disabled={confirmAddLoading}
                style={{ padding: '10px 22px', borderRadius: '10px', border: 'none', background: 'var(--primary)', color: '#fff', cursor: confirmAddLoading ? 'not-allowed' : 'pointer', fontWeight: '700', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '7px', opacity: confirmAddLoading ? 0.7 : 1 }}
              >
                {confirmAddLoading
                  ? <><span className="material-symbols-outlined" style={{ fontSize: '16px', animation: 'spin 1s linear infinite' }}>progress_activity</span> Menyimpan...</>
                  : <><span className="material-symbols-outlined" style={{ fontSize: '16px' }}>check_circle</span> Ya, Tambahkan</>
                }
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Dialog Konfirmasi Tambah Stok ── */}
      {confirmStokData && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 10000,
          background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
        }}>
          <div style={{
            background: 'var(--surface)', borderRadius: '16px',
            boxShadow: '0 24px 60px rgba(0,0,0,0.25)',
            width: '100%', maxWidth: '420px',
            overflow: 'hidden', animation: 'fadeInScale 0.18s ease'
          }}>
            {/* Header */}
            <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(0,103,99,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '20px', color: 'var(--primary)' }}>inventory_2</span>
                </div>
                <div>
                  <div style={{ fontWeight: '700', fontSize: '16px', color: 'var(--text-primary)' }}>Konfirmasi Penambahan Stok</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Periksa data sebelum stok ditambahkan</div>
                </div>
              </div>
            </div>

            {/* Body */}
            <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13.5px' }}>
              {[
                { label: 'Aset',               value: confirmStokData.asset.nama_aset },
                { label: 'Kode Aset',          value: confirmStokData.asset.kode_aset || '—' },
                { label: 'Jumlah Ditambahkan', value: <strong style={{ color: 'var(--primary)', fontSize: '15px' }}>+{confirmStokData.jumlah} {confirmStokData.asset.satuan_nama || 'unit'}</strong> },
                { label: 'Stok Setelah',       value: `${parseInt(confirmStokData.asset.stok_tersedia || 0) + parseInt(confirmStokData.jumlah || 0)} ${confirmStokData.asset.satuan_nama || 'unit'}` },
                { label: 'Tanggal Terima',     value: confirmStokData.tanggal ? new Date(confirmStokData.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '—' },
                { label: 'Catatan',            value: confirmStokData.catatan || <em style={{ color: 'var(--text-secondary)' }}>Tidak ada catatan</em> },
              ].map(({ label, value }) => (
                <div key={label} style={{ display: 'flex', gap: '8px', paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--text-secondary)', minWidth: '130px', flexShrink: 0 }}>{label}</span>
                  <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{value}</span>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div style={{ padding: '12px 24px 20px', display: 'flex', gap: '10px', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color)' }}>
              <button
                onClick={() => {
                  // Kembali ke modal input dengan data yang sudah diisi
                  setAddStokModal(confirmStokData.asset);
                  setAddStokJumlah(confirmStokData.jumlah);
                  setAddStokTanggal(confirmStokData.tanggal);
                  setAddStokCatatan(confirmStokData.catatan);
                  setConfirmStokData(null);
                }}
                disabled={confirmStokLoading}
                style={{ padding: '10px 20px', borderRadius: '10px', border: '1.5px solid var(--border-color)', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', fontWeight: '600', fontSize: '14px' }}
              >
                Periksa Kembali
              </button>
              <button
                onClick={handleConfirmTambahStok}
                disabled={confirmStokLoading}
                style={{ padding: '10px 22px', borderRadius: '10px', border: 'none', background: 'var(--primary)', color: '#fff', cursor: confirmStokLoading ? 'not-allowed' : 'pointer', fontWeight: '700', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '7px', opacity: confirmStokLoading ? 0.7 : 1 }}
              >
                {confirmStokLoading
                  ? <><span className="material-symbols-outlined" style={{ fontSize: '16px', animation: 'spin 1s linear infinite' }}>progress_activity</span> Menyimpan...</>
                  : <><span className="material-symbols-outlined" style={{ fontSize: '16px' }}>check_circle</span> Ya, Tambahkan</>
                }
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}


