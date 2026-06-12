import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useState, useEffect } from 'react';
import { Menu, X, ChevronDown, ChevronUp } from 'lucide-react';

const menuConfig = [
  {
    section: null,
    items: [
      { path: '/', label: 'Beranda', icon: 'dashboard' }
    ]
  },
  {
    section: 'OPERASIONAL',
    items: [
      { path: '/aset',     label: 'Daftar Aset',                icon: 'inventory_2' },
      { path: '/booking',  label: 'Pengajuan Penggunaan Aset',  icon: 'event' },
      { path: '/mutasi',   label: 'Pergerakan Aset',            icon: 'swap_horiz' },
      { path: '/perbaikan',label: 'Perbaikan Aset',             icon: 'build' },
      { path: '/disposal', label: 'Pelepasan Aset',             icon: 'delete_forever' }
    ]
  },
  {
    section: 'MASTER DATA',
    items: [
      { path: '/users',         label: 'Kelola Pengguna', icon: 'group' },
      { path: '/roles',         label: 'Kelola Jabatan',  icon: 'security' },
      { path: '/config/divisi', label: 'Kelola Divisi',   icon: 'corporate_fare' },
      { path: '/kategori',      label: 'Kelola Kategori', icon: 'sell' },
      { path: '/lokasi',        label: 'Kelola Lokasi',   icon: 'location_on' }
    ]
  },
  {
    section: 'LAPORAN',
    items: [
      { path: '/riwayat-pergerakan', label: 'Riwayat Pergerakan', icon: 'history' },
      { path: '/audit-trail',        label: 'Riwayat Aktivitas',  icon: 'receipt_long' }
    ]
  },
  {
    section: 'KONFIGURASI',
    items: [
      { path: '/import',           label: 'Impor Data Massal',  icon: 'upload_file' },
      { path: '/config/dropdown',  label: 'Opsi Dropdown',      icon: 'tune' },
      { path: '/settings',         label: 'Pengaturan Sistem',  icon: 'settings' }
    ]
  }
];

export default function Sidebar({ mobileOpen, setMobileOpen }) {
  const { user, canAccess, logout } = useAuth();
  const location = useLocation();
  const [collapsedSections, setCollapsedSections] = useState({});

  const toggleSection = (sectionName) => {
    if (!sectionName) return;
    setCollapsedSections(prev => ({
      ...prev,
      [sectionName]: !prev[sectionName]
    }));
  };

  // Close sidebar when route changes (mobile)
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Prevent body scroll when sidebar open on mobile
  useEffect(() => {
    if (mobileOpen) {
      document.documentElement.classList.add('no-scroll');
      document.body.classList.add('no-scroll');
      document.getElementById('root')?.classList.add('no-scroll');
    } else {
      document.documentElement.classList.remove('no-scroll');
      document.body.classList.remove('no-scroll');
      document.getElementById('root')?.classList.remove('no-scroll');
    }
    return () => { 
      document.documentElement.classList.remove('no-scroll');
      document.body.classList.remove('no-scroll');
      document.getElementById('root')?.classList.remove('no-scroll');
    };
  }, [mobileOpen]);

  // Tampilkan menu hanya berdasarkan allowed_paths dari server (via Kelola Jabatan)
  // super_admin selalu mendapat semua menu (canAccess mengembalikan true untuk semua path)
  const filteredMenu = menuConfig.map(group => ({
    ...group,
    items: group.items.filter(item => canAccess(item.path))
  })).filter(group => group.items.length > 0);

  return (
    <>
      {/* Backdrop overlay */}
      {mobileOpen && (
        <div
          className="sidebar-backdrop visible"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        {/* Brand + Close Button (mobile) */}
        <div className="sidebar-brand">
          {/* Logo kiri */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
            <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <img
                src="/logo-inventrack.png"
                alt="InvenTrack"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                onError={e => { e.target.style.display = 'none'; e.target.parentNode.innerHTML = '<span style="font-size:24px">⚡</span>'; }}
              />
            </div>
            <div className="sidebar-brand-text">
              <h2>InvenTrack</h2>
            </div>
          </div>

          {/* Tombol X — hanya tampil di mobile saat sidebar terbuka */}
          <button
            className="sidebar-close-btn"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu"
          >
            <X size={20} />
          </button>
        </div>

        {/* Nav */}
        <nav className="sidebar-nav">
          {filteredMenu.map((group, gi) => (
            <div key={gi}>
              {group.section && (
                <div 
                  className="sidebar-section" 
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', paddingRight: '8px' }}
                  onClick={() => toggleSection(group.section)}
                >
                  <span>{group.section}</span>
                  {collapsedSections[group.section] ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                </div>
              )}
              
              <div style={{
                transition: 'max-height 0.3s ease-in-out, opacity 0.3s ease-in-out',
                maxHeight: collapsedSections[group.section] ? '0px' : '500px',
                opacity: collapsedSections[group.section] ? 0 : 1,
                overflow: 'hidden'
              }}>
                {group.items.map((item) => {
                  const isActive = item.path === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.path);
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                    >
                      <span
                        className="material-symbols-outlined"
                        style={{ fontVariationSettings: isActive ? "'FILL' 1" : "'FILL' 0" }}
                      >
                        {item.icon}
                      </span>
                      {item.label}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}


