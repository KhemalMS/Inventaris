import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { Plus, Pencil, UserX, UserCheck, Clock, KeyRound, CheckCircle, XCircle, UserCircle, Users } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';

export default function UsersPage() {
  const { hasRole, user: currentUser } = useAuth();

  // super_admin dan manajemen bisa tambah/hapus
  const canManage = hasRole('super_admin', 'manajemen');
  // hanya super_admin yang bisa ganti role
  const isSuperAdmin = currentUser?.role_kode === 'super_admin';

  const [users, setUsers] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [roleOptions, setRoleOptions] = useState([]);
  const [divisiOptions, setDivisiOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('aktif');
  const [modalOpen, setModalOpen] = useState(false);
  const [approveModal, setApproveModal] = useState(null);
  const [approveRoleId, setApproveRoleId] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [resetConfirmUser, setResetConfirmUser] = useState(null);
  const [confirmReject, setConfirmReject] = useState(null); // pending user object
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);
  const [resetResult, setResetResult] = useState(null);
  const [searchParams] = useSearchParams();
  const filterQueryStatus = searchParams.get('status') || '';
  const [form, setForm] = useState({
    username: '', email: '', nomor_induk: '', password: '',
    nama_lengkap: '', role_id: '', divisi_id: '', no_telepon: ''
  });

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      const [uRes, rRes, pRes, dRes] = await Promise.all([
        api.get('/master/users'),
        api.get('/config/dropdown/role'),
        canManage ? api.get('/auth/pending') : Promise.resolve({ data: { data: [] } }),
        api.get('/master/divisi')
      ]);
      setUsers(uRes.data.data);
      setRoleOptions(rRes.data.data);
      setPendingUsers(pRes.data.data);
      setDivisiOptions(dRes.data.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async () => {
    try {
      await api.post(`/auth/approve/${approveModal.id}`, { role_id: approveRoleId || undefined });
      setMessage({ type: 'success', text: `Akun "${approveModal.nama_lengkap}" berhasil disetujui.` });
      setApproveModal(null);
      setApproveRoleId('');
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal menyetujui.' });
    }
  };

  const handleReject = (u) => {
    setConfirmReject(u);
  };

  const handleRejectConfirm = async () => {
    if (!confirmReject) return;
    try {
      await api.post(`/auth/reject/${confirmReject.id}`);
      setMessage({ type: 'success', text: `Pendaftaran "${confirmReject.nama_lengkap}" ditolak.` });
      setConfirmReject(null);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal menolak.' });
      setConfirmReject(null);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ username: '', email: '', nomor_induk: '', password: '', nama_lengkap: '', role_id: '', divisi_id: '', no_telepon: '' });
    setMessage({ type: '', text: '' });
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      username: u.username, email: u.email, nomor_induk: u.nomor_induk,
      password: '', nama_lengkap: u.nama_lengkap, role_id: u.role_id,
      divisi_id: u.divisi_id || '', no_telepon: u.no_telepon || ''
    });
    setMessage({ type: '', text: '' });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = { ...form };
      if (editing && !payload.password) delete payload.password;
      if (editing) {
        await api.put(`/master/users/${editing.id}`, payload);
        setMessage({ type: 'success', text: 'Pengguna berhasil diperbarui.' });
      } else {
        await api.post('/master/users', payload);
        setMessage({ type: 'success', text: 'Pengguna berhasil ditambahkan.' });
      }
      setModalOpen(false);
      setEditing(null);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal menyimpan data.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (userId) => {
    try {
      const res = await api.delete(`/master/users/${userId}`);
      setDeleteConfirmId(null);
      setDeleteError('');
      setMessage({ type: 'success', text: res.data.message });
      loadData();
    } catch (err) {
      // Tampilkan error di dalam modal (modal tetap terbuka)
      setDeleteError(err.response?.data?.error || 'Gagal menonaktifkan pengguna.');
    }
  };

  const handleReactivate = async (userId) => {
    try {
      await api.put(`/master/users/${userId}`, { is_active: 1 });
      setMessage({ type: 'success', text: 'Pengguna berhasil diaktifkan kembali.' });
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal mengaktifkan pengguna.' });
    }
  };

  const handleResetPasswordClick = (u) => {
    setResetConfirmUser(u);
  };

  const executeResetPassword = async () => {
    if (!resetConfirmUser) return;
    try {
      const res = await api.post(`/master/users/${resetConfirmUser.id}/reset-password`);
      setResetConfirmUser(null);
      setResetResult({ nama: resetConfirmUser.nama_lengkap, tempPassword: res.data.temp_password });
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal mereset password.' });
      setResetConfirmUser(null);
    }
  };

  const handleUnlock = async (u) => {
    try {
      const res = await api.post(`/master/users/${u.id}/unlock`);
      setMessage({ type: 'success', text: res.data.message });
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal membuka kunci akun.' });
    }
  };

  const copyToClipboard = (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => {
        alert('Password berhasil disalin!');
      });
    } else {
      // Fallback jika tidak menggunakan HTTPS (navigator.clipboard diblokir)
      const textArea = document.createElement("textarea");
      textArea.value = text;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand('copy');
        alert('Password berhasil disalin!');
      } catch (err) {
        alert('Gagal menyalin otomatis. Silakan blok teks password dan copy manual (Ctrl+C).');
      }
      textArea.remove();
    }
  };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  const userToDelete = users.find(u => u.id === deleteConfirmId);

  const filteredUsers = users.filter(u => {
    if (filterQueryStatus === 'locked') return u.is_locked === 1;
    return true;
  });

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>group</span> Kelola Pengguna
          </h2>
          
        </div>
        {canManage && (
          <button
            className="btn-outline"
            onClick={openAdd}
          >
            <Plus size={16} style={{ color: 'var(--primary)' }} /> Tambah Pengguna
          </button>
        )}
      </div>

      {message.text && (
        <div className={`alert alert-${message.type}`}>{message.text}</div>
      )}

      {/* Tab navigasi */}
      {canManage && (
        <div className="filter-bar">
          <div className="filter-bar-row">
            <div className="filter-pills">
              <button
                onClick={() => setActiveTab('aktif')}
                className={`filter-pill-btn ${activeTab === 'aktif' ? 'active' : ''}`}
              >
                Daftar Pengguna Aktif
              </button>
              <button
                onClick={() => setActiveTab('pending')}
                className={`filter-pill-btn ${activeTab === 'pending' ? 'active' : ''}`}
              >
                <Clock size={14} /> Menunggu Persetujuan
                {pendingUsers.length > 0 && (
                  <span style={{ background: 'var(--error)', color: '#fff', borderRadius: '999px', fontSize: '12px', fontWeight: '700', padding: '2px 6px', minWidth: '20px', textAlign: 'center', marginLeft: '4px' }}>
                    {pendingUsers.length}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Tab: Pengguna Aktif ─────────────────────────────── */}
      {activeTab === 'aktif' && (
      <>
        <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nama Lengkap</th>
              <th>Username</th>
              <th>Email</th>
              <th>Nomor Handphone</th>
              <th>Divisi</th>
              <th>Jabatan</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.length === 0 ? (
              <tr><td colSpan="8" className="empty-state">Tidak ada pengguna yang cocok.</td></tr>
            ) : filteredUsers.map(u => (
              <tr key={u.id} style={{ opacity: u.is_active ? 1 : 0.6 }}>
                <td>
                  <div style={{ fontWeight: '600' }}>{u.nama_lengkap}</div>
                  <div style={{ fontSize: '12px', color: 'var(--on-surface-variant)', marginTop: '2px' }}>{u.nomor_induk}</div>
                </td>
                <td><strong>{u.username}</strong></td>
                <td style={{ fontSize: '16px' }}>{u.email}</td>
                <td style={{ fontSize: '16px' }}>{u.no_telepon || '-'}</td>
                <td>{u.divisi_nama || '-'}</td>
                <td>
                  <span className="badge badge-secondary">
                    {u.role_nama}
                  </span>
                </td>
                <td>
                  {u.is_locked ? (
                    <span className="badge badge-error tooltip" data-tooltip="Terkunci (Hard Lockout)">Terkunci</span>
                  ) : u.is_active ? (
                    <span className="badge badge-success">Aktif</span>
                  ) : (
                    <span className="badge badge-error">Nonaktif</span>
                  )}
                </td>
                <td>
                  <div className="table-actions">
                    {canManage && (
                      <button className="btn btn-sm btn-action-edit tooltip" data-tooltip="Edit" onClick={() => openEdit(u)}>
                        <Pencil size={13} />
                      </button>
                    )}
                    {canManage && u.id !== currentUser?.id && (
                      u.is_active ? (
                        <>
                          <button className="btn btn-sm btn-action-delete tooltip"
                            data-tooltip="Nonaktifkan"
                            onClick={() => setDeleteConfirmId(u.id)}
                            disabled={u.role_kode === 'super_admin' && !isSuperAdmin}>
                            <UserX size={13} />
                          </button>
                          {u.is_locked && (
                            <button className="btn btn-sm btn-action-primary tooltip"
                              data-tooltip="Buka Kunci Akun"
                              onClick={() => handleUnlock(u)}>
                              <span className="material-symbols-outlined" style={{ fontSize: '13px' }}>lock_open</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <button className="btn btn-sm btn-action-success tooltip"
                          data-tooltip="Aktifkan kembali"
                          onClick={() => handleReactivate(u.id)}>
                          <UserCheck size={13} />
                        </button>
                      )
                    )}
                    {isSuperAdmin && u.is_active && u.id !== currentUser?.id && (
                      <button className="btn btn-sm btn-action-warning tooltip" data-tooltip="Reset Password" onClick={() => handleResetPasswordClick(u)}>
                        <KeyRound size={13} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── MOBILE CARD VIEW (Pengguna Aktif) ── */}
      <div className="asset-card-view">
        {filteredUsers.length === 0 ? (
          <div className="empty-state"><p>Tidak ada pengguna yang cocok.</p></div>
        ) : filteredUsers.map(u => (
          <div key={`mc-usr-${u.id}`} className="mc-card" style={{ opacity: u.is_active ? 1 : 0.6 }}>
            <div className="mc-card-header">
              <div className="mc-card-title-wrap">
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="mc-card-title">{u.nama_lengkap}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>@{u.username}</span>
                </div>
              </div>
              <KebabMenu actions={[
                { label: 'Edit', icon: <Pencil size={14} />, variant: 'edit', show: canManage, onClick: () => openEdit(u) },
                { label: 'Nonaktifkan', icon: <UserX size={14} />, variant: 'delete', show: canManage && u.id !== currentUser?.id && u.is_active && !(u.role_kode === 'super_admin' && !isSuperAdmin), onClick: () => setDeleteConfirmId(u.id) },
                { label: 'Buka Kunci', icon: <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>lock_open</span>, variant: 'primary', show: canManage && u.id !== currentUser?.id && u.is_active && u.is_locked, onClick: () => handleUnlock(u) },
                { label: 'Aktifkan Kembali', icon: <UserCheck size={14} />, variant: 'success', show: canManage && u.id !== currentUser?.id && !u.is_active, onClick: () => handleReactivate(u.id) },
                { label: 'Reset Password', icon: <KeyRound size={14} />, variant: 'warning', show: isSuperAdmin && u.is_active && u.id !== currentUser?.id, onClick: () => handleResetPasswordClick(u) },
              ]} />
            </div>
            <div className="mc-card-meta" style={{ flexDirection: 'column', gap: '4px', marginTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{u.email}</span>
                <span>{u.no_telepon || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{u.divisi_nama || '-'}</span>
                <span className="badge badge-secondary" style={{ fontSize: '10px', padding: '2px 6px' }}>{u.role_nama}</span>
              </div>
            </div>
            <div className="mc-card-footer" style={{ marginTop: '8px' }}>
              <div></div>
              {u.is_locked ? (
                <span className="badge badge-error">Terkunci</span>
              ) : u.is_active ? (
                <span className="badge badge-success">Aktif</span>
              ) : (
                <span className="badge badge-error">Nonaktif</span>
              )}
            </div>
          </div>
        ))}
      </div>
      </>
      )}

      {/* ── Tab: Pending Persetujuan ────────────────────────── */}
      {activeTab === 'pending' && canManage && (
        <div>
          {pendingUsers.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 0', color: 'var(--on-surface-variant)' }}>
              <CheckCircle size={40} style={{ marginBottom: '12px', opacity: 0.4 }} />
              <p>Tidak ada akun yang menunggu persetujuan.</p>
            </div>
          ) : (
            <>
            <div className="asset-table-view data-table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nama Lengkap</th><th>Username</th><th>Email</th>
                    <th>Tgl Daftar</th>
                    <th style={{ textAlign: 'center' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingUsers.map(u => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: '600' }}>{u.nama_lengkap}</div>
                        <div style={{ fontSize: '12px', color: 'var(--on-surface-variant)', marginTop: '2px' }}>{u.nomor_induk}</div>
                      </td>
                      <td><code style={{ fontSize: '16px' }}>{u.username}</code></td>
                      <td style={{ fontSize: '16px' }}>{u.email}</td>
                      <td style={{ fontSize: '16px' }}>{new Date(u.created_at).toLocaleDateString('id-ID', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })}</td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                          <button className="btn btn-sm btn-action-delete tooltip" data-tooltip="Tolak Pendaftaran"
                            onClick={() => handleReject(u)}>
                            <X size={13} /> Tolak
                          </button>
                          <button className="btn btn-sm btn-action-success tooltip" data-tooltip="Setujui Pendaftaran"
                            onClick={() => { setApproveModal(u); setApproveRoleId(''); }}>
                            <Check size={13} /> Setujui
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ── MOBILE CARD VIEW (Pending Users) ── */}
            <div className="asset-card-view">
              {pendingUsers.map(u => (
                <div key={`mc-pend-${u.id}`} className="mc-card" style={{ padding: '12px 8px' }}>
                  <div className="mc-card-header">
                    <div className="mc-card-title-wrap" style={{ flexDirection: 'column', gap: '2px' }}>
                      <span className="mc-card-title">{u.nama_lengkap}</span>
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>NIP: {u.nomor_induk}</span>
                    </div>
                  </div>
                  <div className="mc-card-meta" style={{ flexDirection: 'column', gap: '4px' }}>
                    <span>@{u.username}</span>
                    <span>{u.email}</span>
                  </div>
                  <div className="mc-card-footer" style={{ marginTop: '12px', borderTop: '1px dashed var(--border-color)', paddingTop: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {new Date(u.created_at).toLocaleDateString('id-ID', { day:'2-digit', month:'short', year:'numeric' })}
                    </span>
                    <KebabMenu actions={[
                      { label: 'Tolak', icon: <X size={13} />, variant: 'delete', onClick: () => handleReject(u) },
                      { label: 'Setujui', icon: <Check size={13} />, variant: 'success', onClick: () => { setApproveModal(u); setApproveRoleId(''); } },
                    ]} />
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </div>
      )}

      {/* Modal: Setujui Pendaftaran */}
      <Modal isOpen={!!approveModal} onClose={() => setApproveModal(null)}
        title={`Setujui: ${approveModal?.nama_lengkap}`}
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setApproveModal(null)}>Batal</button>
            <button className="btn btn-primary" onClick={handleApprove}><CheckCircle size={14} /> Setujui & Aktifkan</button>
          </>
        }>
        <div className="alert alert-info" style={{ marginBottom: '16px', fontSize: '16px' }}>
          Akun akan langsung aktif dan dapat digunakan untuk login setelah disetujui.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: '16px', marginBottom: '16px' }}>
          <div><span style={{ color: 'var(--on-surface-variant)' }}>Username:</span> <strong>{approveModal?.username}</strong></div>
          <div><span style={{ color: 'var(--on-surface-variant)' }}>Email:</span> {approveModal?.email}</div>
          <div><span style={{ color: 'var(--on-surface-variant)' }}>Nomor Induk:</span> {approveModal?.nomor_induk}</div>
        </div>
        <div className="form-group">
          <label className="form-label">Tetapkan Jabatan</label>
          <select className="form-control" value={approveRoleId}
            onChange={e => setApproveRoleId(e.target.value)}>
            <option value="">(Gunakan role default)</option>
            {roleOptions.filter(r => isSuperAdmin || r.kode !== 'super_admin').map(r =>
              <option key={r.id} value={r.id}>{r.nilai}</option>
            )}
          </select>
          <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', marginTop: '4px' }}>Jika tidak diubah, role yang sudah tersimpan akan digunakan.</p>
        </div>
      </Modal>

      {/* Modal: Tambah / Edit */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Pengguna' : 'Tambah Pengguna'}
        size="lg"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Batal</button>
            <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Menyimpan...' : 'Simpan'}
            </button>
          </>
        }
      >
        {message.text && modalOpen && (
          <div className={`alert alert-${message.type}`}>{message.text}</div>
        )}
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Username *</label>
            <input type="text" className="form-control" value={form.username}
              onChange={e => setForm({ ...form, username: e.target.value })}
              required placeholder="Contoh: johndoe" />
            {editing && (
              <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', marginTop: '4px' }}>Ubah username jika diperlukan. Harus unik.</p>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Email *</label>
            <input type="email" className="form-control" value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })} required />
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Nomor Induk *</label>
            <input type="text" className="form-control" value={form.nomor_induk}
              onChange={e => setForm({ ...form, nomor_induk: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">
              {editing ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password *'}
            </label>
            <input type="password" className="form-control" value={form.password}
              onChange={e => setForm({ ...form, password: e.target.value })}
              required={!editing} placeholder={editing ? 'Kosongkan jika tidak diubah' : ''} />
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Nama Lengkap *</label>
            <input type="text" className="form-control" value={form.nama_lengkap}
              onChange={e => setForm({ ...form, nama_lengkap: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Jabatan *</label>
            <select className="form-control" value={form.role_id}
              onChange={e => setForm({ ...form, role_id: e.target.value })} required
              disabled={!isSuperAdmin}>
              <option value="">Pilih Role</option>
              {roleOptions
                .filter(r => isSuperAdmin || r.kode !== 'super_admin')
                .map(r => <option key={r.id} value={r.id}>{r.nilai}</option>)}
            </select>
            {!isSuperAdmin && (
              <p className="form-error" style={{ color: 'var(--on-surface-variant)', fontSize: '16px', marginTop: '4px' }}>
                🔒 Hanya Super Admin yang dapat mengubah role.
              </p>
            )}
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Divisi</label>
          <select className="form-control" value={form.divisi_id}
            onChange={e => setForm({ ...form, divisi_id: e.target.value })}>
            <option value="">Pilih Divisi</option>
            {divisiOptions.map(d => <option key={d.id} value={d.id}>{d.nama}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Nomor Handphone</label>
          <input type="text" className="form-control" value={form.no_telepon}
            onChange={e => setForm({ ...form, no_telepon: e.target.value.replace(/\D/g, '') })} placeholder="Contoh: 08123456789" />
        </div>
      </Modal>

      {/* Modal: Konfirmasi Nonaktifkan */}
      <Modal
        isOpen={!!deleteConfirmId}
        onClose={() => { setDeleteConfirmId(null); setDeleteError(''); }}
        title="Konfirmasi Nonaktifkan Pengguna"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => { setDeleteConfirmId(null); setDeleteError(''); }}>Batal</button>
            <button className="btn btn-danger" onClick={() => handleDelete(deleteConfirmId)}>
              <UserX size={14} /> Nonaktifkan
            </button>
          </>
        }
      >
        {deleteError && (
          <div className="alert alert-error" style={{ marginBottom: '16px' }}>{deleteError}</div>
        )}
        <div style={{ textAlign: 'center', padding: '8px 0' }}>
          <div style={{
            width: '56px', height: '56px', borderRadius: '50%',
            background: 'var(--error-container)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px'
          }}>
            <UserX size={28} color="var(--error)" />
          </div>
          <p style={{ fontSize: '16px', color: 'var(--on-surface)', lineHeight: 1.6 }}>
            Nonaktifkan pengguna <strong>{userToDelete?.nama_lengkap}</strong>{' '}
            (<code>{userToDelete?.username}</code>)?
          </p>
          <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', marginTop: '8px' }}>
            Pengguna tidak akan bisa login. Akun dapat diaktifkan kembali kapan saja.
          </p>
        </div>
      </Modal>

      {/* ── Modal Konfirmasi Reset Password ── */}
      <Modal isOpen={!!resetConfirmUser} onClose={() => setResetConfirmUser(null)} title="Konfirmasi Reset Password"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setResetConfirmUser(null)}>Batal</button>
            <button className="btn btn-primary" onClick={executeResetPassword}>
              <KeyRound size={14} /> Ya, Reset Password
            </button>
          </>
        }>
        {resetConfirmUser && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <div style={{
              width: '56px', height: '56px', borderRadius: '50%',
              background: 'rgba(245,158,11,0.15)', display: 'flex',
              alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px'
            }}>
              <KeyRound size={28} style={{ color: '#f59e0b' }} />
            </div>
            <p style={{ fontSize: '16px', color: 'var(--on-surface)', lineHeight: 1.6 }}>
              Anda akan mereset password untuk <strong>{resetConfirmUser.nama_lengkap}</strong>{' '}
              (<code>{resetConfirmUser.username}</code>).
            </p>
            <div className="alert alert-warning" style={{ marginTop: '16px', textAlign: 'left', fontSize: '16px' }}>
              <strong>Perhatian:</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>
                <li>Password lama pengguna ini akan dinonaktifkan.</li>
                <li>Sistem akan men-generate password sementara secara acak.</li>
                <li>Pengguna akan dipaksa mengganti password saat login berikutnya.</li>
              </ul>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Modal Hasil Reset Password ── */}
      <Modal isOpen={!!resetResult} onClose={() => setResetResult(null)} title="🔑 Password Sementara Berhasil Dibuat"
        footer={<button className="btn btn-primary" onClick={() => setResetResult(null)}>Selesai</button>}>
        {resetResult && (
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: '16px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Password sementara untuk <strong>{resetResult.nama}</strong>:
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', justifyContent: 'center', marginBottom: '16px' }}>
              <code style={{ fontSize: '24px', fontWeight: '700', letterSpacing: '4px', background: 'var(--surface-container)', padding: '12px 20px', borderRadius: '8px', color: 'var(--primary)' }}>
                {resetResult.tempPassword}
              </code>
              <button className="btn btn-secondary" style={{ flexShrink: 0 }}
                onClick={() => copyToClipboard(resetResult.tempPassword)}>
                Salin
              </button>
            </div>
            <div className="alert alert-warning" style={{ textAlign: 'left', fontSize: '16px' }}>
              ⚠️ Catat atau salin password ini sekarang. Password tidak dapat ditampilkan lagi setelah modal ini ditutup.<br />
              Pengguna <strong>wajib mengganti</strong> password ini saat login pertama kali.
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!confirmReject}
        variant="danger"
        title="Tolak Pendaftaran?"
        message={`Pendaftaran "${confirmReject?.nama_lengkap}" akan ditolak dan datanya akan dihapus permanen.`}
        confirmText="Ya, Tolak"
        onConfirm={handleRejectConfirm}
        onCancel={() => setConfirmReject(null)}
      />
    </div>
  );
}
