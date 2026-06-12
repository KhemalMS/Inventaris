import { useState, useEffect } from 'react';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { Plus, Pencil, Trash2, Search, Tags } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [form, setForm] = useState({ nama_kategori: '', deskripsi: '' });
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => { loadData(); }, []);
  const loadData = async () => {
    try {
      const catRes = await api.get('/master/kategori');
      setCategories(catRes.data.data);
    } catch (err) { console.error(err); } finally { setLoading(false); }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editing) { await api.put(`/master/kategori/${editing.id}`, form); setMessage({ type: 'success', text: 'Kategori diperbarui.' }); }
      else { await api.post('/master/kategori', form); setMessage({ type: 'success', text: 'Kategori ditambahkan.' }); }
      setModalOpen(false); setEditing(null); loadData();
    } catch (err) { setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal.' }); }
  };

  const handleDelete = (id, nama) => {
    setConfirmDelete({ id, nama });
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.delete(`/master/kategori/${confirmDelete.id}`);
      setMessage({ type: 'success', text: 'Kategori berhasil dihapus.' });
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal.' });
      setConfirmDelete(null);
    }
  };

  const openEdit = (cat) => { setEditing(cat); setForm({ nama_kategori: cat.nama_kategori, deskripsi: cat.deskripsi || '' }); setModalOpen(true); };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  const filtered = categories.filter(c =>
    !search || c.nama_kategori.toLowerCase().includes(search.toLowerCase()) || (c.deskripsi || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="content-wrapper">
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>sell</span> Kelola Kategori
          </h2>
        </div>
        <button
          className="btn-outline"
          onClick={() => { setEditing(null); setForm({ nama_kategori: '', deskripsi: '' }); setModalOpen(true); }}
        >
          <Plus size={16} style={{ color: 'var(--primary)' }} /> Tambah Kategori
        </button>
      </div>
      {message.text && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      {/* Level 3: Search + (no extra filters needed) */}
      <div className="filter-bar">
        <div className="filter-bar-row">
          <div className="search-input-wrap">
            <Search size={16} />
            <input type="text" className="form-control" placeholder="Cari nama kategori..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nama Kategori</th>
              <th>Deskripsi</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={4} className="empty-state">
                <p>{search ? `Tidak ada kategori yang cocok dengan pencarian "${search}".` : 'Belum ada kategori. Silakan klik Tambah Kategori di kanan atas.'}</p>
              </td></tr>
            ) : filtered.map(c => (
              <tr key={c.id}>
                <td><strong>{c.nama_kategori}</strong></td>
                <td style={{fontSize: '16px'}}>{c.deskripsi || '-'}</td>
                <td>
                  <div className="table-actions">
                    <button className="btn btn-sm btn-success tooltip" data-tooltip="Edit" onClick={() => openEdit(c)}><Pencil size={14} /></button>
                    <button className="btn btn-sm btn-danger tooltip" data-tooltip="Hapus" onClick={() => handleDelete(c.id, c.nama_kategori)}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="asset-card-view">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p>{search ? `Tidak ada kategori yang cocok dengan pencarian "${search}".` : 'Belum ada kategori. Silakan klik Tambah Kategori di kanan atas.'}</p>
          </div>
        ) : filtered.map(c => (
          <div key={c.id} className="mc-card" style={{ padding: '16px' }}>
            <div className="mc-card-header">
              <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                <span className="mc-card-title">{c.nama_kategori}</span>
              </div>
              <KebabMenu actions={[
                { label: 'Edit', icon: <Pencil size={14} />, variant: 'edit', onClick: () => openEdit(c) },
                { label: 'Hapus', icon: <Trash2 size={14} />, variant: 'delete', onClick: () => handleDelete(c.id, c.nama_kategori) },
              ]} />
            </div>
            <div className="mc-card-meta" style={{ marginTop: '12px', color: 'var(--on-surface-variant)' }}>
              {c.deskripsi || '—'}
            </div>
          </div>
        ))}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Kategori' : 'Tambah Kategori'}
        footer={<><button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Batal</button><button className="btn btn-primary" onClick={handleSubmit}>Simpan</button></>}>
        <div className="form-group"><label className="form-label">Nama Kategori *</label><input type="text" className="form-control" value={form.nama_kategori} onChange={e => setForm({...form, nama_kategori: e.target.value})} required /></div>
        <div className="form-group"><label className="form-label">Deskripsi</label><textarea className="form-control" value={form.deskripsi} onChange={e => setForm({...form, deskripsi: e.target.value})} /></div>
      </Modal>

      <ConfirmDialog
        isOpen={!!confirmDelete}
        variant="danger"
        title="Hapus Kategori?"
        message={`Kategori "${confirmDelete?.nama}" akan dihapus permanen. Aksi ini tidak dapat dibatalkan.`}
        confirmText="Ya, Hapus"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

