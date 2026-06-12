import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';
import { User, Lock, Save, Eye, EyeOff, IdCard, Phone, Mail, Building2, Shield } from 'lucide-react';

export default function ProfilePage() {
  const { user, setSession } = useAuth();
  const [activeTab, setActiveTab] = useState('profil');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  // Form data diri
  const [profileForm, setProfileForm] = useState({
    nama_lengkap: '', email: '', no_telepon: ''
  });

  // Form ganti password
  const [pwForm, setPwForm] = useState({ password_lama: '', password_baru: '', konfirmasi_password: '' });
  const [showPw, setShowPw] = useState({ lama: false, baru: false, konfirmasi: false });

  // Info read-only
  const [profileInfo, setProfileInfo] = useState(null);

  useEffect(() => { loadProfile(); }, []);

  const loadProfile = async () => {
    try {
      const res = await api.get('/profile');
      const data = res.data.data;
      setProfileInfo(data);
      setProfileForm({
        nama_lengkap: data.nama_lengkap || '',
        email: data.email || '',
        no_telepon: data.no_telepon || ''
      });
    } catch (err) {
      setMessage({ type: 'error', text: 'Gagal memuat data profil.' });
    } finally {
      setLoading(false);
    }
  };

  const showMsg = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage({ type: '', text: '' }), 4000);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/profile', profileForm);
      // Perbarui session/localStorage agar nama di header ikut berubah
      const token = localStorage.getItem('token');
      setSession(token, { ...user, ...res.data.data });
      setProfileInfo(res.data.data);
      showMsg('success', res.data.message);
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal menyimpan profil.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/profile/change-password', pwForm);
      showMsg('success', res.data.message);
      setPwForm({ password_lama: '', password_baru: '', konfirmasi_password: '' });
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal mengganti password.');
    } finally {
      setSaving(false);
    }
  };

  function getInitials(name) {
    if (!name) return '?';
    return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  }

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  return (
    <div className="content-wrapper" style={{ maxWidth: '860px', margin: '0 auto' }}>
      {/* ── Page Header ── */}
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>account_circle</span> Profil Pengguna
          </h2>
        </div>
      </div>

      {message.text && (
        <div className={`alert alert-${message.type}`} style={{ marginBottom: '20px' }}>
          {message.text}
        </div>
      )}

      {/* ── Avatar + Info Card ── */}
      <div style={{
        background: 'var(--surface-container-lowest)',
        border: '1px solid var(--outline-variant)',
        borderRadius: 'var(--radius-lg)',
        padding: '28px 32px',
        marginBottom: '24px',
        display: 'flex',
        alignItems: 'center',
        gap: '24px',
        flexWrap: 'wrap'
      }}>
        <div style={{
          width: '80px', height: '80px', borderRadius: '50%',
          background: 'var(--primary)', color: 'white',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '28px', fontWeight: '700', flexShrink: 0,
          boxShadow: '0 4px 16px rgba(0,103,99,0.3)'
        }}>
          {getInitials(profileInfo?.nama_lengkap)}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '22px', fontWeight: '700', color: 'var(--on-surface)', marginBottom: '4px' }}>
            {profileInfo?.nama_lengkap}
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '16px', color: 'var(--on-surface-variant)' }}>
              <IdCard size={15} /> {profileInfo?.nomor_induk || '-'}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '16px', color: 'var(--on-surface-variant)' }}>
              <Shield size={15} /> {profileInfo?.role_nama}
            </span>
            {profileInfo?.divisi_nama && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '16px', color: 'var(--on-surface-variant)' }}>
                <Building2 size={15} /> {profileInfo?.divisi_nama}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '2px solid var(--outline-variant)', paddingBottom: '0' }}>
        {[
          { key: 'profil', label: 'Data Diri', icon: <User size={16} /> },
          { key: 'password', label: 'Ganti Password', icon: <Lock size={16} /> }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => { setActiveTab(tab.key); setMessage({ type: '', text: '' }); }}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '10px 20px',
              border: 'none', borderRadius: '0',
              background: 'transparent',
              cursor: 'pointer',
              fontFamily: 'var(--font-family)',
              fontSize: '16px', fontWeight: activeTab === tab.key ? '700' : '500',
              color: activeTab === tab.key ? 'var(--primary)' : 'var(--on-surface-variant)',
              borderBottom: activeTab === tab.key ? '2px solid var(--primary)' : '2px solid transparent',
              marginBottom: '-2px',
              transition: 'var(--transition)'
            }}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* ── TAB: Data Diri ── */}
      {activeTab === 'profil' && (
        <div style={{
          background: 'var(--surface-container-lowest)',
          border: '1px solid var(--outline-variant)',
          borderRadius: 'var(--radius-lg)',
          padding: '28px 32px'
        }}>
          <form onSubmit={handleSaveProfile}>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nama Lengkap *</label>
                <div style={{ position: 'relative' }}>
                  <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--outline)' }} />
                  <input
                    type="text"
                    className="form-control"
                    style={{ paddingLeft: '38px' }}
                    value={profileForm.nama_lengkap}
                    onChange={e => setProfileForm({ ...profileForm, nama_lengkap: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Email *</label>
                <div style={{ position: 'relative' }}>
                  <Mail size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--outline)' }} />
                  <input
                    type="email"
                    className="form-control"
                    style={{ paddingLeft: '38px' }}
                    value={profileForm.email}
                    onChange={e => setProfileForm({ ...profileForm, email: e.target.value })}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nomor Handphone</label>
                <div style={{ position: 'relative' }}>
                  <Phone size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--outline)' }} />
                  <input
                    type="text"
                    className="form-control"
                    style={{ paddingLeft: '38px' }}
                    value={profileForm.no_telepon}
                    onChange={e => setProfileForm({ ...profileForm, no_telepon: e.target.value.replace(/\D/g, '') })}
                    placeholder="Contoh: 08123456789"
                  />
                </div>
              </div>
            </div>

            {/* Read-only info */}
            <div style={{ background: 'var(--surface-container)', borderRadius: 'var(--radius-md)', padding: '16px 20px', marginBottom: '20px' }}>
              <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--on-surface-variant)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
                Informasi Akun (Tidak Dapat Diubah)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '16px', color: 'var(--on-surface-variant)' }}>Username</div>
                  <div style={{ fontWeight: '600', fontSize: '16px' }}>{profileInfo?.username}</div>
                </div>
                <div>
                  <div style={{ fontSize: '16px', color: 'var(--on-surface-variant)' }}>Nomor Induk</div>
                  <div style={{ fontWeight: '600', fontSize: '16px' }}>{profileInfo?.nomor_induk || '-'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '16px', color: 'var(--on-surface-variant)' }}>Jabatan</div>
                  <div style={{ fontWeight: '600', fontSize: '16px' }}>{profileInfo?.role_nama}</div>
                </div>
                <div>
                  <div style={{ fontSize: '16px', color: 'var(--on-surface-variant)' }}>Divisi</div>
                  <div style={{ fontWeight: '600', fontSize: '16px' }}>{profileInfo?.divisi_nama || '-'}</div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── TAB: Ganti Password ── */}
      {activeTab === 'password' && (
        <div style={{
          background: 'var(--surface-container-lowest)',
          border: '1px solid var(--outline-variant)',
          borderRadius: 'var(--radius-lg)',
          padding: '28px 32px'
        }}>
          <form onSubmit={handleChangePassword}>
            {[
              { key: 'password_lama', label: 'Password Lama', showKey: 'lama', placeholder: 'Masukkan password lama Anda' },
              { key: 'password_baru', label: 'Password Baru', showKey: 'baru', placeholder: 'Minimal 6 karakter' },
              { key: 'konfirmasi_password', label: 'Konfirmasi Password Baru', showKey: 'konfirmasi', placeholder: 'Ulangi password baru' }
            ].map(field => (
              <div className="form-group" key={field.key}>
                <label className="form-label">{field.label} *</label>
                <div style={{ position: 'relative' }}>
                  <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--outline)' }} />
                  <input
                    type={showPw[field.showKey] ? 'text' : 'password'}
                    className="form-control"
                    style={{ paddingLeft: '38px', paddingRight: '44px' }}
                    value={pwForm[field.key]}
                    onChange={e => setPwForm({ ...pwForm, [field.key]: e.target.value })}
                    placeholder={field.placeholder}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(p => ({ ...p, [field.showKey]: !p[field.showKey] }))}
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--outline)', padding: '0' }}
                  >
                    {showPw[field.showKey] ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            ))}

            <div style={{ background: 'var(--surface-container)', borderRadius: 'var(--radius-md)', padding: '12px 16px', marginBottom: '20px', fontSize: '16px', color: 'var(--on-surface-variant)' }}>
              💡 Password minimal 6 karakter. Pastikan menggunakan kombinasi huruf dan angka untuk keamanan yang lebih baik.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={16} /> {saving ? 'Menyimpan...' : 'Ganti Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
