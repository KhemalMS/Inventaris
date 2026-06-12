import { lazy, Suspense, Component } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import AppLayout from './components/Layout/AppLayout';
import './index.css';

// ── Error Boundary: Menangkap runtime crash dan menampilkan pesan jelas ──
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Runtime error:', error, info);
    this.setState({ info });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '32px', fontFamily: 'sans-serif', maxWidth: '800px', margin: '0 auto' }}>
          <h2 style={{ color: '#c0392b' }}>⚠️ Halaman tidak dapat dimuat</h2>
          <p style={{ color: '#555' }}>Terjadi error pada halaman ini. Berikut detailnya untuk dilaporkan:</p>
          <pre style={{ background: '#fdf2f2', border: '1px solid #e74c3c', borderRadius: '8px', padding: '16px', fontSize: '13px', overflowX: 'auto', color: '#c0392b' }}>
            {this.state.error?.toString()}
            {'\n\n'}
            {this.state.info?.componentStack}
          </pre>
          <button onClick={() => window.location.reload()} style={{ marginTop: '16px', padding: '10px 24px', background: '#006763', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '14px' }}>
            🔄 Muat Ulang Halaman
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}


// ✅ OPTIMASI: Lazy loading semua halaman untuk code splitting
// Bundle awal ~40-60% lebih kecil — halaman dimuat hanya saat dibutuhkan
const LoginPage         = lazy(() => import('./pages/LoginPage'));
const DashboardPage     = lazy(() => import('./pages/DashboardPage'));
const AssetsListPage    = lazy(() => import('./pages/AssetsListPage'));
const MutasiPage        = lazy(() => import('./pages/MutasiPage'));
const DisposalPage      = lazy(() => import('./pages/DisposalPage'));
const RepairPage        = lazy(() => import('./pages/RepairPage'));
const BookingPage       = lazy(() => import('./pages/BookingPage'));
const CategoriesPage    = lazy(() => import('./pages/CategoriesPage'));
const LocationsPage     = lazy(() => import('./pages/LocationsPage'));
const UsersPage         = lazy(() => import('./pages/UsersPage'));
const AuditTrailPage    = lazy(() => import('./pages/AuditTrailPage'));
const ConfigDropdownPage = lazy(() => import('./pages/ConfigDropdownPage'));
const RolesPage         = lazy(() => import('./pages/RolesPage'));
const DivisiPage        = lazy(() => import('./pages/DivisiPage'));
const BulkImportPage    = lazy(() => import('./pages/BulkImportPage'));
const ProfilePage       = lazy(() => import('./pages/ProfilePage'));
const HistoryPage       = lazy(() => import('./pages/HistoryPage'));
const SettingsPage      = lazy(() => import('./pages/SettingsPage'));


// Komponen loading fallback untuk Suspense
function PageLoader() {
  return (
    <div className="loading-spinner" style={{ height: '60vh' }}>
      <div className="spinner" />
    </div>
  );
}

function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading, canAccess } = useAuth();
  const location = useLocation();

  if (loading) return <div className="loading-spinner" style={{ height: '100vh' }}><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;

  // Super admin melewati semua cek
  if (user.role_kode === 'super_admin') return children;

  // Cek role eksplisit jika ada
  if (allowedRoles && !allowedRoles.includes(user.role_kode)) {
    return (
      <div className="content-wrapper">
        <div className="alert alert-error" style={{ marginTop: '24px' }}>
          <strong>Akses Ditolak.</strong> Jabatan Anda (<em>{user.role_nama}</em>) tidak memiliki izin untuk mengakses halaman ini.
          Hubungi Super Admin untuk mengatur hak akses Anda.
        </div>
      </div>
    );
  }

  // Cek apakah path saat ini diizinkan
  if (!canAccess(location.pathname)) {
    // Jika mengakses root '/' tapi tidak diizinkan, coba arahkan ke halaman pertama yang diizinkan
    if (location.pathname === '/' && user.allowed_paths && user.allowed_paths.length > 0) {
      return <Navigate to={user.allowed_paths[0]} replace />;
    }
    // Tampilkan pesan akses ditolak
    return (
      <div className="content-wrapper">
        <div className="alert alert-error" style={{ marginTop: '24px' }}>
          <strong>Akses Ditolak.</strong> Jabatan Anda (<em>{user.role_nama}</em>) tidak memiliki izin untuk mengakses halaman ini.
          Hubungi Super Admin untuk mengatur hak akses Anda.
        </div>
      </div>
    );
  }

  return children;
}

function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <AuthProvider>
          <ToastProvider>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<AppLayout />}>
                  <Route path="/"                    element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
                  <Route path="/aset"                element={<ProtectedRoute><ErrorBoundary><AssetsListPage /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/mutasi"              element={<ProtectedRoute><MutasiPage /></ProtectedRoute>} />
                  <Route path="/booking"             element={<ProtectedRoute><BookingPage /></ProtectedRoute>} />
                  {/* Legacy redirects */}
                  <Route path="/aset-bulk"           element={<Navigate to="/aset" replace />} />
                  <Route path="/peminjaman"          element={<Navigate to="/mutasi" replace />} />
                  <Route path="/peminjaman-bulk"     element={<Navigate to="/mutasi" replace />} />
                  <Route path="/disposal"            element={<ProtectedRoute><DisposalPage /></ProtectedRoute>} />
                  <Route path="/perbaikan"           element={<ProtectedRoute><RepairPage /></ProtectedRoute>} />
                  <Route path="/kategori"            element={<ProtectedRoute><CategoriesPage /></ProtectedRoute>} />
                  <Route path="/lokasi"              element={<ProtectedRoute><LocationsPage /></ProtectedRoute>} />
                  <Route path="/users"               element={<ProtectedRoute><UsersPage /></ProtectedRoute>} />
                  <Route path="/roles"               element={<ProtectedRoute><RolesPage /></ProtectedRoute>} />
                  <Route path="/audit-trail"         element={<ProtectedRoute><AuditTrailPage /></ProtectedRoute>} />
                  <Route path="/import"              element={<ProtectedRoute><BulkImportPage /></ProtectedRoute>} />
                  <Route path="/riwayat-pergerakan"  element={<ProtectedRoute><HistoryPage /></ProtectedRoute>} />
                  <Route path="/config/dropdown"     element={<ProtectedRoute><ConfigDropdownPage /></ProtectedRoute>} />
                  <Route path="/config/divisi"       element={<ProtectedRoute><DivisiPage /></ProtectedRoute>} />
                  <Route path="/settings"            element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
                  <Route path="/profil"              element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />

                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ToastProvider>
        </AuthProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
