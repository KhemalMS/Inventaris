import { useState, useEffect } from 'react';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { Plus, Pencil, Trash2, Building2 } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';

export default function DivisiPage() {
  const [divisi, setDivisi] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nama: '', kode: '', deskripsi: '' });
  const [message, setMessage] = useState({ type: '', text: '' });
  const [confirmDelete, setConfirmDelete] = useState(null); // divisi object

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await api.get('/master/divisi');
      setDivisi(res.data.data);
    } catch (err) {
      setMessage({ type: 'error', text: 'Gagal memuat data divisi.' });
    } finally {
      setLoading(false);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ nama: '', kode: '', deskripsi: '' });
    setMessage({ type: '', text: '' });
    setModalOpen(true);
  };

  const openEdit = (d) => {
    setEditing(d);
    setForm({ nama: d.nama, kode: d.kode, deskripsi: d.deskripsi || '' });
    setMessage({ type: '', text: '' });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/master/divisi/${editing.id}`, form);
        setMessage({ type: 'success', text: 'Divisi berhasil diperbarui.' });
      } else {
        await api.post('/master/divisi', form);
        setMessage({ type: 'success', text: 'Divisi berhasil ditambahkan.' });
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal menyimpan.' });
    }
  };

  const handleDelete = (d) => {
    setConfirmDelete(d);
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.delete(`/master/divisi/${confirmDelete.id}`);
      setMessage({ type: 'success', text: `Divisi "${confirmDelete.nama}" berhasil dihapus.` });
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal menghapus divisi.' });
      setConfirmDelete(null);
    }
  };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>corporate_fare</span> Kelola Divisi
          </h2>
          
        </div>
        <button
          className="btn-outline"
          onClick={openAdd}
        >
          <Plus size={16} style={{ color: 'var(--primary)' }} /> Tambah Divisi
        </button>
      </div>

      {message.text && <div className={`alert alert-${message.type}`} style={{ marginBottom: '16px' }}>{message.text}</div>}

      <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Nama Divisi</th>
              <th>Deskripsi</th>
              <th>Dibuat</th>
              <th style={{ textAlign: 'right' }}>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {divisi.length === 0 ? (
              <tr><td colSpan={5} className="empty-state"><p>Belum ada divisi</p></td></tr>
            ) : divisi.map(d => (
              <tr key={d.id}>
                <td>
                  <span style={{
                    background: 'var(--primary-container)', color: 'var(--on-primary-container)',
                    padding: '3px 10px', borderRadius: '999px', fontSize: '16px', fontWeight: '700'
                  }}>{d.kode}</span>
                </td>
                <td><strong>{d.nama}</strong></td>
                <td style={{ color: 'var(--on-surface-variant)', fontSize: '16px' }}>{d.deskripsi || '—'}</td>
                <td style={{ fontSize: '16px', color: 'var(--on-surface-variant)' }}>
                  {new Date(d.created_at).toLocaleDateString('id-ID')}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                    <button className="btn btn-success btn-sm" onClick={() => openEdit(d)} title="Edit">
                      <Pencil size={14} />
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleDelete(d)} title="Hapus">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="asset-card-view">
        {divisi.length === 0 ? (
          <div className="empty-state"><p>Belum ada divisi</p></div>
        ) : divisi.map(d => (
          <div key={d.id} className="mc-card" style={{ padding: '16px' }}>
            <div className="mc-card-header">
              <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                <span className="mc-card-title">{d.nama}</span>
                <span style={{
                  background: 'var(--primary-container)', color: 'var(--on-primary-container)',
                  padding: '2px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: '700'
                }}>{d.kode}</span>
              </div>
              <KebabMenu actions={[
                { label: 'Edit', icon: <Pencil size={14} />, variant: 'edit', onClick: () => openEdit(d) },
                { label: 'Hapus', icon: <Trash2 size={14} />, variant: 'delete', onClick: () => handleDelete(d) },
              ]} />
            </div>
            <div className="mc-card-meta" style={{ marginTop: '12px', color: 'var(--on-surface-variant)' }}>
              {d.deskripsi || '—'}
            </div>
          </div>
        ))}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Divisi' : 'Tambah Divisi'}
        footer={<>
          <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Batal</button>
          <button className="btn btn-primary" onClick={handleSubmit}>Simpan</button>
        </>}>
        {message.text && modalOpen && <div className={`alert alert-${message.type}`} style={{ marginBottom: '12px' }}>{message.text}</div>}
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Nama Divisi *</label>
            <input type="text" className="form-control" value={form.nama}
              onChange={e => setForm({ ...form, nama: e.target.value })}
              placeholder="Contoh: EOS" required />
          </div>
          <div className="form-group">
            <label className="form-label">Kode *</label>
            <input type="text" className="form-control" value={form.kode}
              onChange={e => setForm({ ...form, kode: e.target.value.toUpperCase() })}
              placeholder="Contoh: EOS" required />
            <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', marginTop: '4px' }}>
              Kode akan diubah otomatis ke huruf kapital.
            </p>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Deskripsi</label>
          <input type="text" className="form-control" value={form.deskripsi}
            onChange={e => setForm({ ...form, deskripsi: e.target.value })}
            placeholder="Opsional — keterangan singkat divisi" />
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!confirmDelete}
        variant="danger"
        title="Hapus Divisi?"
        message={`Divisi "${confirmDelete?.nama}" akan dihapus. Pastikan tidak ada user atau aset yang masih terhubung dengan divisi ini.`}
        confirmText="Ya, Hapus"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
