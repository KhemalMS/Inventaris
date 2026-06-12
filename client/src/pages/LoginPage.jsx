import { useState, useEffect } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';
import { LogIn, UserPlus, ArrowLeft, CheckCircle, Eye, EyeOff, KeyRound, PhoneCall } from 'lucide-react';

function PasswordInput({ value, onChange, placeholder, required, minLength, disabled }) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <input
        type={show ? 'text' : 'password'}
        className="form-control"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        minLength={minLength}
        disabled={disabled}
        style={{ paddingRight: '42px' }}
      />
      <button
        type="button"
        onClick={() => setShow(s => !s)}
        disabled={disabled}
        tabIndex={-1}
        style={{
          position: 'absolute', right: '10px', top: '50%',
          transform: 'translateY(-50%)', background: 'none',
          border: 'none', cursor: 'pointer',
          color: 'var(--on-surface-variant)', padding: '2px', display: 'flex'
        }}
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

const errStyle = { fontSize: '16px', color: 'var(--error)', marginTop: '4px', textAlign: 'left' };

const REQ = <span style={{ color: 'var(--error)' }}>*</span>;

const validators = {
  nama_lengkap: v => !v.trim() ? 'Nama lengkap wajib diisi.' : v.trim().length < 2 ? 'Nama minimal 2 karakter.' : '',
  username:     v => !v ? 'Username wajib diisi.' : !/^[a-z0-9_.]+$/.test(v) ? 'Hanya huruf kecil, angka, titik, dan garis bawah.' : v.length < 3 ? 'Username minimal 3 karakter.' : '',
  email:        v => !v ? 'Email wajib diisi.' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'Format email tidak valid. Contoh: nama@email.com' : '',
  nomor_induk:  v => !v ? 'Nomor induk wajib diisi.' : !/^\d+$/.test(v) ? 'Hanya boleh berisi angka.' : v.length < 5 ? 'Nomor induk minimal 5 digit.' : '',
  departemen:   v => v && /[<>{}[\]]/.test(v) ? 'Mengandung karakter tidak valid.' : '',
  no_telepon:   v => v && !/^\d+$/.test(v) ? 'Format tidak valid. Hanya angka yang diperbolehkan.' : '',
  password:     v => !v ? 'Password wajib diisi.' : v.length < 6 ? 'Password minimal 6 karakter.' : !/(?=.*[a-zA-Z])/.test(v) ? 'Harus mengandung minimal satu huruf.' : '',
  konfirmasi_password: (v, form) => !v ? 'Konfirmasi password wajib diisi.' : v !== form.password ? 'Password tidak cocok.' : '',
};

export default function LoginPage() {
  const { user, login, setSession } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [isAccountLocked, setIsAccountLocked] = useState(false); // kunci permanen oleh admin
  const [lockoutUntil, setLockoutUntil] = useState(null); // kunci sementara (waktu berakhir)
  const [lockoutRemaining, setLockoutRemaining] = useState(0);

  useEffect(() => {
    let interval;
    if (lockoutUntil) {
      // Immediate calculation
      const calc = () => {
        const rem = Math.max(0, Math.ceil((new Date(lockoutUntil) - new Date()) / 1000));
        setLockoutRemaining(rem);
        if (rem === 0) setLockoutUntil(null);
      };
      calc();
      interval = setInterval(calc, 1000);
    } else {
      setLockoutRemaining(0);
    }
    return () => clearInterval(interval);
  }, [lockoutUntil]);

  // Apakah form sedang dalam kondisi terkunci (waktu belum habis DAN username tidak berubah)
  const isFormLocked = isAccountLocked || lockoutRemaining > 0;

  // Register state
  const [reg, setReg] = useState({
    username: '', email: '', nomor_induk: '', nama_lengkap: '',
    no_telepon: '', password: '', konfirmasi_password: ''
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [regError, setRegError] = useState('');
  const [regLoading, setRegLoading] = useState(false);

  // Force change password state
  const [forceChange, setForceChange] = useState(null); // { tempToken, namaLengkap }
  const [fcForm, setFcForm] = useState({ new_password: '', confirm_password: '' });
  const [fcError, setFcError] = useState('');
  const [fcLoading, setFcLoading] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const validateField = (name, value) => {
    const fn = validators[name];
    return fn ? fn(value, reg) : '';
  };

  const handleBlur = name => {
    const err = validateField(name, reg[name]);
    setFieldErrors(prev => ({ ...prev, [name]: err }));
  };

  const setField = (name, value) => {
    setReg(prev => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) setFieldErrors(prev => ({ ...prev, [name]: '' }));
  };

  const switchMode = target => {
    setLoginError(''); setRegError(''); setFieldErrors({});
    setMode(target);
  };

  // Tentukan halaman tujuan setelah login berdasarkan role
  const getRedirectPath = (userData) => {
    if (userData?.role_kode === 'super_admin') return '/';
    if (userData?.allowed_paths && userData.allowed_paths.length > 0) {
      if (!userData.allowed_paths.includes('/')) {
        return userData.allowed_paths[0];
      }
    }
    return '/';
  };

  const handleLogin = async e => {
    e.preventDefault();
    // Reset hanya saat submit (bukan saat mengetik)
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await api.post('/auth/login', { username, password });
      // --- Deteksi force change password ---
      if (res.data.requires_password_change) {
        setForceChange({ tempToken: res.data.temp_token, namaLengkap: res.data.nama_lengkap });
        setFcForm({ new_password: '', confirm_password: '' });
        setFcError('');
        setMode('force_change');
        setLoginLoading(false);
        return;
      }
      // --- Normal login flow: set session from response directly ---
      setSession(res.data.token, res.data.user);
      navigate(getRedirectPath(res.data.user));
    } catch (err) {
      const data = err.response?.data;
      // Kunci permanen oleh admin
      if (data?.is_locked) {
        setIsAccountLocked(true);
      } else {
        // Jika bukan kunci permanen, pastikan flag dikosongkan
        setIsAccountLocked(false);
      }
      // Penangguhan sementara — catat kapan bisa coba lagi
      if (err.response?.status === 429 && data?.lockout_until) {
        setLockoutUntil(data.lockout_until);
      }
      setLoginError(data?.error || 'Username atau password salah.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleForceChange = async e => {
    e.preventDefault();
    setFcError('');
    if (fcForm.new_password !== fcForm.confirm_password) {
      setFcError('Password baru dan konfirmasi tidak cocok.');
      return;
    }
    if (fcForm.new_password.length < 8) {
      setFcError('Password baru minimal 8 karakter.');
      return;
    }
    setFcLoading(true);
    try {
      await api.post('/auth/force-change-password', {
        temp_token: forceChange.tempToken,
        new_password: fcForm.new_password,
        confirm_password: fcForm.confirm_password
      });
      // Login ulang dengan password baru, lalu set session
      const loginRes = await api.post('/auth/login', { username, password: fcForm.new_password });
      setSession(loginRes.data.token, loginRes.data.user);
      navigate(getRedirectPath(loginRes.data.user));
    } catch (err) {
      setFcError(err.response?.data?.error || 'Gagal mengganti password.');
    } finally {
      setFcLoading(false);
    }
  };

  const handleRegister = async e => {
    e.preventDefault();
    setRegError('');
    const allErrors = {};
    Object.keys(validators).forEach(name => {
      const err = validateField(name, reg[name]);
      if (err) allErrors[name] = err;
    });
    if (Object.keys(allErrors).length > 0) {
      setFieldErrors(allErrors);
      setRegError('Perbaiki kesalahan di atas sebelum melanjutkan.');
      return;
    }
    setRegLoading(true);
    try {
      await api.post('/auth/register', {
        username: reg.username, email: reg.email, nomor_induk: reg.nomor_induk,
        nama_lengkap: reg.nama_lengkap,
        no_telepon: reg.no_telepon, password: reg.password
      });
      setMode('success');
    } catch (err) {
      setRegError(err.response?.data?.error || 'Gagal mendaftar. Coba lagi.');
    } finally {
      setRegLoading(false);
    }
  };

  // helper render field error
  const FErr = ({ name }) => fieldErrors[name] ? <p style={errStyle}>{fieldErrors[name]}</p> : null;
  const errBorder = name => fieldErrors[name] ? { borderColor: 'var(--error)' } : {};

  return (
    <div className="login-page">
      <div className="login-left">
        <div style={{ textAlign: 'center', zIndex: 1, width: '100%', maxWidth: '600px' }}>
          <img src="/logo-inventrack-white.png" alt="Logo InvenTrack" style={{ width: '75%', height: 'auto', marginBottom: '32px', objectFit: 'contain' }} />
          <h1 style={{ fontSize: '36px', fontWeight: '800', marginBottom: '16px', letterSpacing: '-0.02em', lineHeight: 1.2, color: 'white' }}>Sistem Manajemen Inventaris</h1>
          <p style={{ fontSize: '18px', opacity: 0.85, maxWidth: '450px', margin: '0 auto' }}>
            Platform terpusat untuk mengelola, memantau, dan melacak infrastruktur IT secara real-time.
          </p>
        </div>
      </div>
      
      <div className="login-right">
        <div className="login-card" style={mode === 'register' ? { maxWidth: '500px', margin: '0 auto' } : {}}>

        <div className="mobile-logo-container">
          <img src="/logo-inventrack.png" alt="Logo InvenTrack" style={{ height: '72px', marginBottom: '12px', objectFit: 'contain' }} />
          <div style={{ fontSize: '20px', fontWeight: '700', color: '#006763', marginBottom: '0', lineHeight: 1.2 }}>
            Sistem Manajemen Inventaris 
          </div>
        </div>

        {/* ── SUKSES ───────────────────────────────────────────────── */}
        {mode === 'success' && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <CheckCircle size={52} color="var(--primary)" style={{ marginBottom: '14px' }} />
            <h3 style={{ fontSize: '16px', fontWeight: '700', marginBottom: '10px' }}>Pendaftaran Berhasil!</h3>
            <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', lineHeight: 1.7, marginBottom: '20px' }}>
              Akun Anda telah didaftarkan dan <strong>menunggu persetujuan admin</strong>.<br />
              Hubungi Admin IT atau Manajemen untuk mengaktifkan akun.
            </p>
            <button className="btn btn-primary"
              style={{ width: '100%', padding: '12px', borderRadius: '12px' }}
              onClick={() => switchMode('login')}>
              <LogIn size={15} /> Kembali ke Login
            </button>
          </div>
        )}

        {/* ── LOGIN ────────────────────────────────────────────────── */}
        {mode === 'login' && (
          <>
            {loginError && (
              <div className="alert alert-error" style={{ marginBottom: '14px', fontSize: '15px', fontWeight: '500' }}>
                ⚠️ {loginError}
              </div>
            )}
            <form onSubmit={handleLogin} noValidate>
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Username</label>
                <input type="text" className="form-control"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Ketik username Anda" required autoFocus autoComplete="username"
                  disabled={isAccountLocked}
                  style={{ padding: '11px 14px' }} />
              </div>
              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Password</label>
                <PasswordInput value={password} onChange={e => setPassword(e.target.value)}
                  placeholder="Ketik password Anda" required disabled={isFormLocked || loginLoading} />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loginLoading || isFormLocked}
                style={{ width: '100%', padding: '12px', borderRadius: '12px', fontSize: '16px', fontWeight: '600' }}>
                <LogIn size={17} /> {loginLoading ? 'Memproses...' : isAccountLocked ? 'Akun Dikunci' : (lockoutRemaining > 0 ? `Coba lagi dalam ${lockoutRemaining}s` : 'Masuk')}
              </button>
            </form>
            <div style={{ marginTop: '20px', textAlign: 'center' }}>
              <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', marginBottom: '10px' }}>Belum memiliki akses?</p>
              <button className="btn btn-secondary"
                style={{ width: '100%', padding: '11px', borderRadius: '12px' }}
                onClick={() => switchMode('register')}>
                <UserPlus size={15} /> Daftar Akun Baru
              </button>
              <div style={{ marginTop: '16px', padding: '12px 14px', borderRadius: '10px', background: 'var(--surface-container)', textAlign: 'left', fontSize: '16px', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600', marginBottom: '4px', color: 'var(--text-primary)' }}>
                  <PhoneCall size={13} /> Lupa Password?
                </div>
                Kendala akses atau lupa kata sandi? Silakan hubungi Administrator IT untuk pemulihan akun.
              </div>
            </div>
          </>
        )}

        {/* ── REGISTER ─────────────────────────────────────────────── */}
        {mode === 'register' && (
          <div style={{ textAlign: 'left', width: '100%' }}>
            <button onClick={() => switchMode('login')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)', fontSize: '15px', marginBottom: '24px', padding: 0, fontWeight: '600' }}>
              <ArrowLeft size={16} /> Kembali ke Login
            </button>

            <div style={{ marginBottom: '20px' }}>
              <h3 style={{ fontSize: '20px', fontWeight: '700', margin: 0, color: 'var(--on-surface)' }}>Daftar Akun Baru</h3>
            </div>

            {regError && <div className="alert alert-error" style={{ marginBottom: '16px', fontSize: '15px' }}>{regError}</div>}

            <form onSubmit={handleRegister} noValidate>
                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    Nama Lengkap {REQ}
                  </label>
                  <input type="text" className="form-control"
                    value={reg.nama_lengkap}
                    onChange={e => setField('nama_lengkap', e.target.value)}
                    onBlur={() => handleBlur('nama_lengkap')}
                    placeholder="Sesuai kartu identitas"
                    autoComplete="name"
                    style={errBorder('nama_lengkap')} />
                  <FErr name="nama_lengkap" />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    Username {REQ}
                  </label>
                  <input type="text" className="form-control"
                    value={reg.username}
                    onChange={e => setField('username', e.target.value.toLowerCase().replace(/\s/g, ''))}
                    onBlur={() => handleBlur('username')}
                    placeholder="Huruf kecil, angka, titik, _"
                    autoComplete="username"
                    style={errBorder('username')} />
                  <FErr name="username" />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    Email {REQ}
                  </label>
                  <input type="email" className="form-control"
                    value={reg.email}
                    onChange={e => setField('email', e.target.value)}
                    onBlur={() => handleBlur('email')}
                    placeholder="Contoh: nama@email.com"
                    autoComplete="email"
                    inputMode="email"
                    style={errBorder('email')} />
                  <FErr name="email" />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    Nomor Induk Pegawai {REQ}
                  </label>
                  <input type="text" className="form-control"
                    value={reg.nomor_induk}
                    onChange={e => setField('nomor_induk', e.target.value.replace(/\D/g, ''))}
                    onBlur={() => handleBlur('nomor_induk')}
                    placeholder="Hanya angka, min. 5 digit"
                    inputMode="numeric"
                    maxLength={20}
                    style={errBorder('nomor_induk')} />
                  <FErr name="nomor_induk" />
                </div>

                <div className="form-group">
                  <label className="form-label">Nomor Handphone</label>
                  <input type="tel" className="form-control"
                    value={reg.no_telepon}
                    onChange={e => setField('no_telepon', e.target.value.replace(/\D/g, ''))}
                    onBlur={() => handleBlur('no_telepon')}
                    placeholder="Contoh: 08123456789"
                    autoComplete="tel"
                    inputMode="numeric"
                    style={errBorder('no_telepon')} />
                  <FErr name="no_telepon" />
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    Password {REQ}
                  </label>
                  <PasswordInput
                    value={reg.password}
                    onChange={e => setField('password', e.target.value)}
                    placeholder="Min. 6 karakter + huruf"
                    required minLength={6} />
                  <FErr name="password" />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    Konfirmasi Password {REQ}
                  </label>
                  <PasswordInput
                    value={reg.konfirmasi_password}
                    onChange={e => setField('konfirmasi_password', e.target.value)}
                    placeholder="Ulangi password"
                    required minLength={6} />
                  <FErr name="konfirmasi_password" />
                </div>

              <button type="submit" className="btn btn-primary" disabled={regLoading}
                style={{ width: '100%', padding: '14px', borderRadius: '12px', fontSize: '16px', fontWeight: '700', marginTop: '12px' }}>
                <UserPlus size={18} style={{ marginRight: '6px' }} /> {regLoading ? 'Mendaftar...' : 'Daftar Sekarang'}
              </button>
            </form>
          </div>
        )}

        {/* ── FORCE CHANGE PASSWORD ───────────────────────────────── */}
        {mode === 'force_change' && forceChange && (
          <>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'rgba(245,158,11,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                <KeyRound size={24} style={{ color: '#f59e0b' }} />
              </div>
              <h3 style={{ fontSize: '16px', fontWeight: '700', marginBottom: '4px' }}>Ganti Password Anda</h3>
              <p style={{ fontSize: '16px', color: 'var(--text-secondary)' }}>Halo, <strong>{forceChange.namaLengkap}</strong>! Password Anda telah direset oleh Admin. Wajib mengganti sekarang sebelum bisa melanjutkan.</p>
            </div>
            {fcError && <div className="alert alert-error" style={{ marginBottom: '14px', fontSize: '16px' }}>{fcError}</div>}
            <form onSubmit={handleForceChange} noValidate>
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Password Baru *</label>
                <PasswordInput value={fcForm.new_password} onChange={e => setFcForm({ ...fcForm, new_password: e.target.value })}
                  placeholder="Minimal 8 karakter" required minLength={8} />
              </div>
              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Konfirmasi Password Baru *</label>
                <PasswordInput value={fcForm.confirm_password} onChange={e => setFcForm({ ...fcForm, confirm_password: e.target.value })}
                  placeholder="Ulangi password baru" required minLength={8} />
              </div>
              <button type="submit" className="btn btn-primary" disabled={fcLoading}
                style={{ width: '100%', padding: '12px', borderRadius: '12px', fontSize: '16px', fontWeight: '600' }}>
                <KeyRound size={16} /> {fcLoading ? 'Menyimpan...' : 'Simpan & Masuk'}
              </button>
            </form>
          </>
        )}

        <p style={{ marginTop: '20px', fontSize: '16px', color: 'var(--on-surface-variant)', textAlign: 'center' }}>
          © InvenTrack Corp {new Date().getFullYear()}
        </p>
      </div>
      </div>
    </div>
  );
}

