import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bell, X, RefreshCw } from 'lucide-react';
import api from '../../utils/api';

const COLOR_MAP = {
  green:  { bg: '#d4edda', color: '#1a6b2e' },
  red:    { bg: '#fce8e8', color: '#ba1a1a' },
  yellow: { bg: '#fef3c7', color: '#92400e' },
  blue:   { bg: '#dbeafe', color: '#1d4ed8' },
  orange: { bg: '#ffedd5', color: '#c2410c' },
  purple: { bg: '#ede9fe', color: '#6d28d9' },
};

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

/** Hook: cek apakah layar <= 768px (mobile) */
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

/** Panel konten notifikasi — dipakai di dropdown & modal */
function NotificationPanel({ notifications, loading, unreadCount, isNavigating, onRefresh, onNotificationClick }) {
  return (
    <>
      {/* Progress bar navigasi */}
      {isNavigating && (
        <div className="notif-progress-bar">
          <div className="notif-progress-fill" />
        </div>
      )}

      {/* Header */}
      <div className="notif-panel-header">
        <div className="notif-panel-title-row">
          <span className="notif-panel-title">Notifikasi</span>
          {unreadCount > 0 && (
            <span className="badge badge-error">{unreadCount}</span>
          )}
        </div>
        <button className="notif-refresh-btn" onClick={onRefresh} title="Perbarui">
          <RefreshCw size={16} />
        </button>
      </div>

      {/* List */}
      <div className="notif-list">
        {loading ? (
          <div className="notif-state-center">
            <div className="spinner" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="notif-state-center">
            <span className="material-symbols-outlined notif-empty-icon">notifications_off</span>
            <p className="notif-empty-text">Tidak ada notifikasi</p>
          </div>
        ) : (
          notifications.map((n) => {
            const clr = COLOR_MAP[n.color] || COLOR_MAP.blue;
            let title = n.message;
            let desc = '';
            const colonIdx = n.message.indexOf(':');
            if (colonIdx !== -1) {
              title = n.message.substring(0, colonIdx);
              desc = n.message.substring(colonIdx + 1).trim();
            }
            return (
              <div
                key={n.id}
                className={`notif-item${n.is_read ? ' notif-item--read' : ''}`}
                onClick={() => onNotificationClick(n)}
                style={{ cursor: n.link ? 'pointer' : 'default' }}
              >
                {!n.is_read && <span className="notif-unread-dot" />}
                <div className="notif-icon-wrap" style={{ background: clr.bg, color: clr.color }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '20px', fontVariationSettings: "'FILL' 1" }}>
                    {n.icon}
                  </span>
                </div>
                <div className="notif-content">
                  <p className="notif-title" style={{ fontWeight: n.is_read ? 500 : 700 }}>{title}</p>
                  {desc && <p className="notif-desc">{desc}</p>}
                  <span className="notif-time">{timeAgo(n.time)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      {notifications.length > 0 && (
        <div className="notif-panel-footer">
          Menampilkan {notifications.length} notifikasi terbaru
        </div>
      )}
    </>
  );
}

export default function NotificationDropdown() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/notifications');
      setNotifications(res.data.data || []);
    } catch (err) {
      console.error('Error fetching notifications:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleNotificationClick = useCallback(async (n) => {
    if (!n.is_read) {
      setNotifications(prev => prev.map(notif => notif.id === n.id ? { ...notif, is_read: true } : notif));
      try { await api.post(`/notifications/${n.id}/read`); } catch { /* silent */ }
    }
    if (n.link) {
      setIsNavigating(true);
      setTimeout(() => { navigate(n.link); setOpen(false); setIsNavigating(false); }, 400);
    }
  }, [navigate]);

  // ✅ OPTIMASI: Pause polling saat tab tidak aktif, resume saat kembali
  // Menghindari DB queries sia-sia saat user tidak sedang memakai tab ini
  useEffect(() => {
    const POLL_INTERVAL = 60000; // 60 detik
    let interval = null;

    const startPolling = () => {
      if (interval) return; // Hindari duplikasi
      interval = setInterval(fetchNotifications, POLL_INTERVAL);
    };

    const stopPolling = () => {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        fetchNotifications(); // Langsung fetch saat tab kembali aktif
        startPolling();
      }
    };

    // Fetch pertama kali dan mulai polling
    fetchNotifications();
    startPolling();

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);


  // Tutup saat klik di luar (hanya berlaku di desktop)
  useEffect(() => {
    if (isMobile) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isMobile]);

  // Cegah scroll body saat modal mobile terbuka
  useEffect(() => {
    if (isMobile && open) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => { document.body.style.overflow = ''; };
  }, [isMobile, open]);

  const unreadCount = notifications.filter(n => !n.is_read).length;

  const panelProps = {
    notifications, loading, unreadCount, isNavigating,
    onRefresh: fetchNotifications,
    onNotificationClick: handleNotificationClick,
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {/* Tombol lonceng */}
      <button
        className="header-icon-btn"
        title="Notifikasi"
        onClick={() => setOpen(o => !o)}
        style={{ position: 'relative' }}
      >
        <Bell size={18} />
        {unreadCount > 0 && <span className="notif-badge-dot" />}
      </button>

      {/* ── DESKTOP: dropdown biasa ── */}
      {!isMobile && open && (
        <div className="notif-dropdown">
          <div className="notif-dropdown-caret" />
          <NotificationPanel {...panelProps} />
        </div>
      )}

      {/* ── MOBILE: modal di tengah layar via Portal ── */}
      {isMobile && open && createPortal(
        <div className="notif-modal-backdrop" onClick={() => setOpen(false)}>
          <div className="notif-modal" onClick={e => e.stopPropagation()}>
            {/* Tombol tutup */}
            <button className="notif-modal-close" onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
            <NotificationPanel {...panelProps} />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
