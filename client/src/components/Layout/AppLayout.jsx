import { Outlet, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useIdleTimer } from '../../hooks/useIdleTimer';
import { useEffect, useState } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';
import IdleWarningModal from '../common/IdleWarningModal';
import SessionReplacedModal from '../common/SessionReplacedModal';

export default function AppLayout() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const [sessionReplaced, setSessionReplaced] = useState(false);
  
  // Shared Layout State
  const [mobileOpen, setMobileOpen] = useState(false);

  // Auto-logout setelah 3 menit tidak aktif (peringatan 30 detik sebelum)
  const { showWarning, secondsLeft, resetTimer } = useIdleTimer(logout);

  // Dengarkan event 'session-replaced' dari api.js interceptor
  useEffect(() => {
    const handleSessionReplaced = () => {
      setSessionReplaced(true);
    };
    window.addEventListener('session-replaced', handleSessionReplaced);
    return () => window.removeEventListener('session-replaced', handleSessionReplaced);
  }, []);

  const handleSessionReplacedClose = () => {
    setSessionReplaced(false);
    logout();
    navigate('/login', { replace: true });
  };

  if (loading) {
    return (
      <div className="loading-spinner" style={{ height: '100vh' }}>
        <div className="spinner"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="app-layout">
      <Sidebar 
        mobileOpen={mobileOpen} 
        setMobileOpen={setMobileOpen} 
      />
      <div className="app-main">
        <Header 
          setMobileOpen={setMobileOpen} 
        />
        <div className="app-content">
          <div className="content-wrapper">
            <Outlet />
          </div>
          <footer className="footer">
            Copyright &copy; InvenTrack {new Date().getFullYear()}
          </footer>
        </div>
      </div>

      {/* Modal: Sesi tergeser oleh device lain */}
      {sessionReplaced && (
        <SessionReplacedModal onClose={handleSessionReplacedClose} />
      )}

      {/* Modal: Peringatan idle (auto-logout) */}
      {showWarning && !sessionReplaced && (
        <IdleWarningModal
          secondsLeft={secondsLeft}
          onStayLoggedIn={resetTimer}
        />
      )}
    </div>
  );
}

