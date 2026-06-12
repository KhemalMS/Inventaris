import { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../utils/api';
import { Shield, Monitor, Zap, CheckCircle, RefreshCw, Info } from 'lucide-react';

// ─── Definisi halaman yang bisa dikontrol ────────────────────────────────────
const ALL_MENUS = [
  { section: 'Utama',       path: '/',                   label: 'Beranda / Dashboard' },
  { section: 'Operasional', path: '/aset',               label: 'Daftar Aset' },
  { section: 'Operasional', path: '/mutasi',             label: 'Pergerakan Aset' },
  { section: 'Operasional', path: '/booking',            label: 'Booking Aset' },
  { section: 'Operasional', path: '/perbaikan',          label: 'Perbaikan Aset' },
  { section: 'Operasional', path: '/disposal',           label: 'Pelepasan Aset' },
  { section: 'Laporan',     path: '/riwayat-pergerakan', label: 'Riwayat Pergerakan' },
  { section: 'Laporan',     path: '/audit-trail',        label: 'Riwayat Aktivitas' },
  { section: 'Laporan',     path: '/import',             label: 'Impor Data' },
  { section: 'Master Data', path: '/kategori',           label: 'Kelola Kategori' },
  { section: 'Master Data', path: '/lokasi',             label: 'Kelola Lokasi' },
  { section: 'Master Data', path: '/users',              label: 'Kelola Pengguna' },
  { section: 'Master Data', path: '/roles',              label: 'Kelola Jabatan' },
  { section: 'Konfigurasi', path: '/config/dropdown',    label: 'Opsi Dropdown' },
  { section: 'Konfigurasi', path: '/config/divisi',      label: 'Kelola Divisi' },
];
const MENU_SECTIONS = [...new Set(ALL_MENUS.map(m => m.section))];

// ─── Definisi fitur/aksi yang bisa dikontrol ─────────────────────────────────
const ALL_FEATURES = [
  // Manajemen Data Aset (CRUD)
  { section: 'Manajemen Aset', key: 'tambah_aset',      label: 'Tambah / Input Aset Baru' },
  { section: 'Manajemen Aset', key: 'edit_aset',        label: 'Edit / Ubah Data Aset' },
  { section: 'Manajemen Aset', key: 'hapus_aset',       label: 'Hapus / Nonaktifkan Aset' },
  // Pengajuan Transaksi (siapa yang bisa mengajukan)
  { section: 'Pengajuan Transaksi', key: 'ajukan_peminjaman', label: 'Mengajukan Peminjaman Aset' },
  { section: 'Pengajuan Transaksi', key: 'ajukan_booking',    label: 'Mengajukan Booking Aset' },
  { section: 'Pengajuan Transaksi', key: 'ajukan_perbaikan',  label: 'Mengajukan Perbaikan Aset' },
  { section: 'Pengajuan Transaksi', key: 'ajukan_disposal',   label: 'Mengajukan Pelepasan Aset (Disposal)' },
];

const ROLE_COLORS = ['#6366f1', '#0891b2', '#d97706', '#7c3aed', '#db2777', '#059669'];

// ─── Sub-komponen: Matriks Centang ───────────────────────────────────────────
function AccessMatrix({ rows, sections, roles, getKey, getLabel, hasAccess, onToggle, toggling }) {
  return (
    <div className="data-table-wrapper" style={{ overflowX: 'auto', border: '1px solid var(--outline-variant)', borderRadius: '8px' }}>
      <table className="data-table" style={{ minWidth: `${220 + roles.length * 130}px`, margin: 0 }}>
        <thead>
          <tr>
            <th style={{ minWidth: '200px', background: 'var(--surface)' }}>Nama Akses</th>
            {roles.map((role, idx) => (
              <th key={role.kode} style={{ textAlign: 'center', minWidth: '120px', background: 'var(--surface)' }}>
                <span style={{
                  display: 'inline-block', padding: '3px 10px', borderRadius: '20px',
                  background: ROLE_COLORS[idx % ROLE_COLORS.length] + '1a',
                  color: ROLE_COLORS[idx % ROLE_COLORS.length],
                  fontWeight: '600', fontSize: '12px',
                  border: `1px solid ${ROLE_COLORS[idx % ROLE_COLORS.length]}44`
                }}>
                  {role.nilai}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sections.map(section => {
            const sectionRows = rows.filter(r => r.section === section);
            if (sectionRows.length === 0) return null;
            return [
              <tr key={`s-${section}`} style={{ background: 'var(--surface-container)' }}>
                <td colSpan={roles.length + 1} style={{ padding: '8px 16px', fontWeight: '700', fontSize: '12px', color: 'var(--text-secondary)', letterSpacing: '0.05em', textTransform: 'uppercase', borderTop: '2px solid var(--outline-variant)' }}>
                  {section}
                </td>
              </tr>,
              ...sectionRows.map(row => {
                const rowKey = getKey(row);
                return (
                  <tr key={rowKey}>
                    <td>
                      <span style={{ fontSize: '14px', fontWeight: '500' }}>{getLabel(row)}</span>
                      <code style={{ display: 'block', marginTop: '4px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {rowKey}
                      </code>
                    </td>
                    {roles.map(role => {
                      const granted = hasAccess(role.kode, rowKey);
                      const tKey = `${role.kode}|${rowKey}`;
                      const isLoading = toggling === tKey;
                      return (
                        <td key={role.kode} style={{ textAlign: 'center' }}>
                          <button
                            onClick={() => !isLoading && onToggle(role.kode, rowKey, granted, row)}
                            disabled={isLoading}
                            title={granted ? `Cabut dari ${role.nilai}` : `Beri ke ${role.nilai}`}
                            style={{
                              width: '32px', height: '32px', borderRadius: '50%', border: 'none',
                              cursor: isLoading ? 'wait' : 'pointer',
                              background: granted ? '#dcfce7' : '#f3f4f6',
                              color: granted ? '#16a34a' : '#d1d5db',
                              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                              transition: 'all 0.15s ease',
                              boxShadow: granted ? '0 0 0 2px #16a34a33' : 'none'
                            }}
                          >
                            {isLoading
                              ? <span style={{ width: '14px', height: '14px', border: '2px solid currentColor', borderTop: '2px solid transparent', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.6s linear infinite' }} />
                              : <CheckCircle size={16} />
                            }
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Halaman Utama: RolesPage ───────────────────────────────────────────────
export default function RolesPage() {
  const [activeTab, setActiveTab]   = useState('halaman');
  const [roles, setRoles]           = useState([]);
  
  // Data State
  const [pageMap, setPageMap]       = useState({});  // { role_kode: Set<path> }
  const [featMap, setFeatMap]       = useState({});  // { role_kode: Set<fitur_key> }
  const [apprMap, setApprMap]       = useState({});  // { role_kode: Set<jenis_persetujuan> }
  const [jenisAppr, setJenisAppr]   = useState([]);  // List opsi jenis_persetujuan dari database
  
  const [loading, setLoading]       = useState(true);
  const [toggling, setToggling]     = useState(null);
  const [msg, setMsg]               = useState({ type: '', text: '' });

  const showMsg = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg({ type: '', text: '' }), 4000); };

  const buildMap = (rows, keyField) => {
    const map = {};
    for (const row of rows) {
      if (!map[row.role_kode]) map[row.role_kode] = new Set();
      map[row.role_kode].add(row[keyField]);
    }
    return map;
  };

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [rolesRes, pageRes, featRes, apprRes, jenisRes] = await Promise.all([
        api.get('/config/roles'),
        api.get('/config/page-access'),
        api.get('/config/feature-access'),
        api.get('/config/approval-rights'),
        api.get('/config/jenis-persetujuan')
      ]);
      setRoles(rolesRes.data.data.filter(r => r.kode !== 'super_admin'));
      setPageMap(buildMap(pageRes.data.data, 'menu_path'));
      setFeatMap(buildMap(featRes.data.data, 'fitur_key'));
      setApprMap(buildMap(apprRes.data.data, 'jenis_persetujuan'));
      setJenisAppr(jenisRes.data.data);
    } catch (err) { showMsg('error', 'Gagal memuat data konfigurasi hak akses.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Combine Features and Approvals for the second tab
  const combinedFeatures = useMemo(() => {
    const approvals = jenisAppr.map(j => ({
      section: 'Hak Persetujuan',
      key: j.kode,
      label: `Persetujuan: ${j.nilai}`,
      isApproval: true
    }));
    return [...ALL_FEATURES, ...approvals];
  }, [jenisAppr]);
  const combinedSections = ['Manajemen Aset', 'Pengajuan Transaksi', 'Hak Persetujuan'];

  // Universal toggle handler
  const makeToggle = (endpoint, mapSetter, rowKey) => async (role_kode, key, currently) => {
    const tKey = `${role_kode}|${key}`;
    setToggling(tKey);
    try {
      if (currently) {
        await api.delete(`/config/${endpoint}`, { data: { role_kode, [rowKey]: key } });
        mapSetter(prev => { const n = { ...prev }; n[role_kode] = new Set(prev[role_kode]); n[role_kode].delete(key); return n; });
      } else {
        await api.post(`/config/${endpoint}`, { role_kode, [rowKey]: key });
        mapSetter(prev => { const n = { ...prev }; n[role_kode] = new Set(prev[role_kode] || []); n[role_kode].add(key); return n; });
      }
    } catch (err) { showMsg('error', err.response?.data?.error || 'Gagal memperbarui.'); }
    finally { setToggling(null); }
  };

  const handlePageToggle = makeToggle('page-access', setPageMap, 'menu_path');
  const _handleFeatToggle = makeToggle('feature-access', setFeatMap, 'fitur_key');
  const _handleApprToggle = makeToggle('approval-rights', setApprMap, 'jenis_persetujuan');

  // Router for the combined tab
  const handleCombinedToggle = (role_kode, key, currently, row) => {
    if (row.isApproval) {
      _handleApprToggle(role_kode, key, currently);
    } else {
      _handleFeatToggle(role_kode, key, currently);
    }
  };

  const TABS = [
    { key: 'halaman', label: 'Hak Akses Halaman',        icon: <Monitor size={18} /> },
    { key: 'fitur',   label: 'Hak Aksi & Persetujuan', icon: <Zap size={18} /> },
  ];

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '24px' }}>
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>security</span> Kelola Jabatan & Hak Akses
          </h2>
        </div>
      </div>

      {msg.text && <div className={`alert alert-${msg.type}`} style={{ marginBottom: '24px' }}>{msg.text}</div>}

      {/* Tab Navigation */}
      <div className="filter-bar" style={{ marginBottom: '24px' }}>
        <div className="filter-bar-row">
          <div className="filter-pills">
            {TABS.map(tab => (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`filter-pill-btn ${activeTab === tab.key ? 'active' : ''}`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Body */}
      <div>
        {roles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '64px 0', color: 'var(--text-secondary)', background: 'var(--surface-container)', borderRadius: '12px' }}>
            <Shield size={48} style={{ opacity: 0.2, marginBottom: '16px' }} />
            <p style={{ fontSize: '16px' }}>Tidak ada jabatan yang dapat dikonfigurasi.<br />Silakan tambahkan jabatan baru di Opsi Dropdown.</p>
          </div>
        ) : activeTab === 'halaman' ? (
          <AccessMatrix
            rows={ALL_MENUS} sections={MENU_SECTIONS} roles={roles}
            getKey={m => m.path} getLabel={m => m.label}
            hasAccess={(kode, path) => pageMap[kode]?.has(path) ?? false}
            onToggle={handlePageToggle} toggling={toggling}
          />
        ) : (
          <AccessMatrix
            rows={combinedFeatures} sections={combinedSections} roles={roles}
            getKey={f => f.key} getLabel={f => f.label}
            hasAccess={(kode, key) => {
              const row = combinedFeatures.find(r => r.key === key);
              if (row?.isApproval) return apprMap[kode]?.has(key) ?? false;
              return featMap[kode]?.has(key) ?? false;
            }}
            onToggle={handleCombinedToggle} toggling={toggling}
          />
        )}
      </div>
    </div>
  );
}
