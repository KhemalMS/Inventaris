import { useState, useEffect, useCallback } from 'react';
import api from '../utils/api';
import { Shield, RefreshCw, CheckCircle, Info } from 'lucide-react';

// Daftar semua menu/halaman yang dapat dikonfigurasi aksesnya
const ALL_MENUS = [
  { section: 'Utama',       path: '/',                    label: 'Beranda / Dashboard' },
  { section: 'Operasional', path: '/aset',                label: 'Daftar Aset' },
  { section: 'Operasional', path: '/mutasi',              label: 'Pergerakan Aset' },
  { section: 'Operasional', path: '/booking',             label: 'Booking Aset' },
  { section: 'Operasional', path: '/perbaikan',           label: 'Perbaikan Aset' },
  { section: 'Operasional', path: '/disposal',            label: 'Pelepasan Aset (Disposal)' },
  { section: 'Laporan',     path: '/riwayat-pergerakan',  label: 'Riwayat Pergerakan' },
  { section: 'Laporan',     path: '/audit-trail',         label: 'Riwayat Aktivitas' },
  { section: 'Laporan',     path: '/import',              label: 'Impor Data' },
  { section: 'Master Data', path: '/kategori',            label: 'Kelola Kategori' },
  { section: 'Master Data', path: '/lokasi',              label: 'Kelola Lokasi' },
  { section: 'Master Data', path: '/users',               label: 'Kelola Pengguna' },
  { section: 'Konfigurasi', path: '/config/dropdown',     label: 'Opsi Dropdown' },
  { section: 'Konfigurasi', path: '/config/approval',     label: 'Hak Persetujuan' },
  { section: 'Konfigurasi', path: '/config/divisi',       label: 'Kelola Divisi' },
  { section: 'Konfigurasi', path: '/config/access',       label: 'Hak Akses Halaman' },
];

// Kelompokkan menu berdasarkan section
const MENU_SECTIONS = [...new Set(ALL_MENUS.map(m => m.section))];

export default function ConfigAccessPage() {
  const [roles, setRoles]           = useState([]);
  const [accessMap, setAccessMap]   = useState({}); // { role_kode: Set<path> }
  const [loading, setLoading]       = useState(true);
  const [toggling, setToggling]     = useState(null); // "role_kode|path"
  const [message, setMessage]       = useState({ type: '', text: '' });

  const showMsg = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage({ type: '', text: '' }), 4000);
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [rolesRes, accessRes] = await Promise.all([
        api.get('/config/roles'),
        api.get('/config/page-access'),
      ]);

      setRoles(rolesRes.data.data.filter(r => r.kode !== 'super_admin'));

      // Bangun map: { role_kode: Set<menu_path> }
      const map = {};
      for (const row of accessRes.data.data) {
        if (!map[row.role_kode]) map[row.role_kode] = new Set();
        map[row.role_kode].add(row.menu_path);
      }
      setAccessMap(map);
    } catch (err) {
      console.error(err);
      showMsg('error', 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const hasAccess = (role_kode, path) => accessMap[role_kode]?.has(path) ?? false;

  const handleToggle = async (role_kode, path, currently_has) => {
    const key = `${role_kode}|${path}`;
    setToggling(key);
    try {
      if (currently_has) {
        await api.delete('/config/page-access', { data: { role_kode, menu_path: path } });
        setAccessMap(prev => {
          const next = { ...prev };
          next[role_kode] = new Set(prev[role_kode]);
          next[role_kode].delete(path);
          return next;
        });
      } else {
        await api.post('/config/page-access', { role_kode, menu_path: path });
        setAccessMap(prev => {
          const next = { ...prev };
          next[role_kode] = new Set(prev[role_kode] || []);
          next[role_kode].add(path);
          return next;
        });
      }
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal memperbarui akses.');
    } finally {
      setToggling(null);
    }
  };


  const ROLE_COLORS = ['#6366f1', '#0891b2', '#d97706', '#7c3aed', '#db2777', '#059669'];

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>security</span> Hak Akses Halaman
          </h2>
        </div>
        <button className="btn btn-secondary" onClick={loadData} style={{ gap: '6px' }}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {message.text && (
        <div className={`alert alert-${message.type}`} style={{ marginBottom: '16px' }}>
          {message.text}
        </div>
      )}

      {/* Info Banner */}
      <div style={{
        display: 'flex', gap: '10px', alignItems: 'flex-start',
        background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px',
        padding: '12px 16px', marginBottom: '20px', fontSize: '13px', color: '#1e40af'
      }}>
        <Info size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
        <span>
          Perubahan akses berlaku setelah user <strong>login ulang</strong> atau sesi mereka diperbarui.
          Jabatan baru yang ditambahkan di <strong>Opsi Dropdown</strong> akan otomatis muncul di sini.
        </span>
      </div>

      {loading ? (
        <div className="loading-spinner"><div className="spinner" /></div>
      ) : roles.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-secondary)' }}>
          <Shield size={40} style={{ opacity: 0.3, marginBottom: '8px' }} />
          <p>Tidak ada role tersedia selain Super Admin.</p>
        </div>
      ) : (
        <div className="data-table-wrapper" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: `${260 + roles.length * 130}px` }}>
            <thead>
              <tr>
                <th style={{ minWidth: '220px' }}>Menu / Halaman</th>
                {roles.map((role, idx) => (
                  <th key={role.kode} style={{ textAlign: 'center', minWidth: '120px' }}>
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
              {MENU_SECTIONS.map(section => {
                const sectionMenus = ALL_MENUS.filter(m => m.section === section);
                return [
                  // Section header — label saja, tanpa tombol
                  <tr key={`section-${section}`} style={{ background: 'var(--surface-container)' }}>
                    <td colSpan={roles.length + 1} style={{ padding: '6px 16px', fontWeight: '700', fontSize: '11px', color: 'var(--text-secondary)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                      {section}
                    </td>
                  </tr>,
                  // Menu rows
                  ...sectionMenus.map(menu => (
                    <tr key={menu.path}>
                      <td>
                        <div>
                          <span style={{ fontSize: '14px' }}>{menu.label}</span>
                          <code style={{ marginLeft: '8px', fontSize: '11px', color: 'var(--text-secondary)', background: 'var(--surface-container)', padding: '1px 5px', borderRadius: '3px' }}>
                            {menu.path}
                          </code>
                        </div>
                      </td>
                      {roles.map((role) => {
                        const granted = hasAccess(role.kode, menu.path);
                        const key = `${role.kode}|${menu.path}`;
                        const isLoading = toggling === key;
                        return (
                          <td key={role.kode} style={{ textAlign: 'center' }}>
                            <button
                              onClick={() => !isLoading && handleToggle(role.kode, menu.path, granted)}
                              disabled={isLoading}
                              style={{
                                width: '32px', height: '32px', borderRadius: '50%', border: 'none',
                                cursor: isLoading ? 'wait' : 'pointer',
                                background: granted ? '#dcfce7' : '#f3f4f6',
                                color: granted ? '#16a34a' : '#d1d5db',
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'all 0.15s ease',
                                boxShadow: granted ? '0 0 0 2px #16a34a33' : 'none'
                              }}
                              title={granted ? `Cabut akses ${menu.label} dari ${role.nilai}` : `Beri akses ${menu.label} ke ${role.nilai}`}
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
                  ))
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
