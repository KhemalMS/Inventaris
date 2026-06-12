import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import NotificationDropdown from '../common/NotificationDropdown';
import ConfirmDialog from '../common/ConfirmDialog';
import { User, LogOut, ChevronDown, Menu, X } from 'lucide-react';

function getInitials(name) {
  if (!name) return '?';
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

const ROLE_LABELS = {
  super_admin:  'Super Admin',
  admin_gudang: 'Admin Gudang',
  manajemen:    'Manajemen',
  operator:     'Operator',
};

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return isMobile;
}

export default function Header({ setMobileOpen }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const menuRef = useRef(null);
  const isMobile = useIsMobile();

  // Tutup dropdown saat klik di luar (hanya desktop)
  useEffect(() => {
    if (isMobile) return;
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isMobile]);

  // Cegah scroll body saat modal profil mobile terbuka
  useEffect(() => {
    if (isMobile && menuOpen) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => { document.body.style.overflow = ''; };
  }, [isMobile, menuOpen]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleToggleSidebar = () => {
    setMobileOpen(prev => !prev);
  };

  const roleLabel = ROLE_LABELS[user?.role_kode] || user?.role_nama || '—';

  return (
    <header className="header">

      {/* ══ ZONA KIRI: Brand Identity ══ */}
      <div className="header-left">
        {/* Toggle Sidebar Button */}
        <button
          className="header-sidebar-toggle"
          onClick={handleToggleSidebar}
          aria-label="Toggle sidebar"
        >
          <Menu size={20} />
        </button>

        {/* Brand — hanya tampil di desktop */}
        <div className="header-brand">
          <div className="header-brand-logo">
            <img
              src="/logo-inventrack.png"
              alt="InvenTrack"
              style={{ width: '26px', height: '26px', objectFit: 'contain' }}
              onError={e => {
                e.target.style.display = 'none';
                e.target.parentNode.innerHTML = '<span style="font-size:18px;color:white">⚡</span>';
              }}
            />
          </div>
          <div className="header-brand-text">
            <span className="header-brand-title">Sistem Manajemen Inventaris</span>
          </div>
        </div>
      </div>

      {/* ══ ZONA KANAN: Notifikasi + Profil ══ */}
      <div className="header-right">

        {/* Notifikasi */}
        <NotificationDropdown />

        {/* Divider — hanya desktop */}
        <div className="header-divider" />

        {/* User dropdown */}
        <div className="header-user" ref={menuRef}>
          <button
            id="header-user-btn"
            onClick={() => setMenuOpen(o => !o)}
            className="header-user-btn"
            aria-haspopup="true"
            aria-expanded={menuOpen}
          >
            {/* Avatar */}
            <div className="header-avatar">
              {getInitials(user?.nama_lengkap)}
            </div>

            {/* Nama + Badge Jabatan — hanya desktop */}
            <div className="header-user-info">
              <span className="header-user-name">{user?.nama_lengkap}</span>
              <span className="header-role-badge">{roleLabel}</span>
            </div>

            <ChevronDown
              size={14}
              className="header-chevron"
              style={{
                transition: 'transform 0.2s',
                transform: menuOpen ? 'rotate(180deg)' : 'rotate(0)',
              }}
            />
          </button>

          {/* ── DESKTOP: Dropdown biasa ── */}
          {!isMobile && menuOpen && (
            <div className="header-dropdown">
              <div className="header-dropdown-header">
                <div className="header-dropdown-name">{user?.nama_lengkap}</div>
                <div className="header-dropdown-role">{roleLabel}</div>
                {user?.divisi_nama && (
                  <div className="header-dropdown-divisi">{user.divisi_nama}</div>
                )}
              </div>
              <div className="header-dropdown-body">
                <button
                  className="header-dropdown-item"
                  onClick={() => { setMenuOpen(false); navigate('/profil'); }}
                >
                  <User size={15} style={{ color: 'var(--primary)' }} />
                  Profil Saya
                </button>
                <div className="header-dropdown-sep" />
                <button
                  className="header-dropdown-item header-dropdown-item--danger"
                  onClick={() => { setMenuOpen(false); setConfirmLogout(true); }}
                >
                  <LogOut size={15} />
                  Keluar
                </button>
              </div>
            </div>
          )}

          {/* ── MOBILE: Modal di tengah layar ── */}
          {isMobile && menuOpen && createPortal(
            <div className="profile-modal-backdrop" onClick={() => setMenuOpen(false)}>
              <div className="profile-modal" onClick={e => e.stopPropagation()}>
                {/* Tombol tutup */}
                <button className="notif-modal-close" onClick={() => setMenuOpen(false)}>
                  <X size={18} />
                </button>

                {/* Info user */}
                <div className="profile-modal-header">
                  <div className="profile-modal-avatar">{getInitials(user?.nama_lengkap)}</div>
                  <div>
                    <div className="header-dropdown-name">{user?.nama_lengkap}</div>
                    <div className="header-dropdown-role">{roleLabel}</div>
                    {user?.divisi_nama && (
                      <div className="header-dropdown-divisi">{user.divisi_nama}</div>
                    )}
                  </div>
                </div>

                <div className="header-dropdown-sep" style={{ margin: '0 0 8px' }} />

                <div className="header-dropdown-body">
                  <button
                    className="header-dropdown-item"
                    onClick={() => { setMenuOpen(false); navigate('/profil'); }}
                  >
                    <User size={16} style={{ color: 'var(--primary)' }} />
                    Profil Saya
                  </button>
                  <div className="header-dropdown-sep" />
                  <button
                    className="header-dropdown-item header-dropdown-item--danger"
                    onClick={() => { setMenuOpen(false); setConfirmLogout(true); }}
                  >
                    <LogOut size={16} />
                    Keluar
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
        </div>
      </div>

      {/* Konfirmasi Logout — dirender via Portal ke document.body agar keluar dari
          stacking context header (yang punya backdrop-filter: blur) sehingga tidak glitch */}
      {confirmLogout && createPortal(
        <ConfirmDialog
          isOpen={confirmLogout}
          variant="logout"
          title="Keluar dari Sistem?"
          message="Sesi Anda akan diakhiri. Anda perlu login kembali untuk mengakses aplikasi."
          confirmText="Ya, Keluar"
          onConfirm={handleLogout}
          onCancel={() => setConfirmLogout(false)}
        />,
        document.body
      )}
    </header>
  );
}

