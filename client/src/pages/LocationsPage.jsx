import { useState, useEffect } from 'react';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { Plus, Pencil, Trash2, Search, MapPin } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';

export default function LocationsPage() {
  const [locations, setLocations] = useState([]);
  const [tipeOptions, setTipeOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [form, setForm] = useState({ nama_lokasi: '', tipe_id: '', alamat: '', penanggung_jawab: '' });
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [search, setSearch] = useState('');

  useEffect(() => { loadData(); }, []);
  const loadData = async () => {
    try {
      const [locRes, tipeRes] = await Promise.all([api.get('/master/lokasi'), api.get('/config/dropdown/tipe_lokasi')]);
      setLocations(locRes.data.data); setTipeOptions(tipeRes.data.data);
    } catch (err) { console.error(err); } finally { setLoading(false); }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editing) { await api.put(`/master/lokasi/${editing.id}`, form); setMessage({ type: 'success', text: 'Lokasi diperbarui.' }); }
      else { await api.post('/master/lokasi', form); setMessage({ type: 'success', text: 'Lokasi ditambahkan.' }); }
      setModalOpen(false); setEditing(null); loadData();
    } catch (err) { setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal.' }); }
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.delete(`/master/lokasi/${confirmDelete.id}`);
      setMessage({ type: 'success', text: 'Lokasi berhasil dihapus.' });
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal.' });
      setConfirmDelete(null);
    }
  };

  const openEdit = (loc) => { setEditing(loc); setForm({ nama_lokasi: loc.nama_lokasi, tipe_id: loc.tipe_id, alamat: loc.alamat || '', penanggung_jawab: loc.penanggung_jawab || '' }); setModalOpen(true); };

  if (loading) return <div className="loading-spinner"><div className="spinner"></div></div>;

  const filtered = locations.filter(l =>
    !search || l.nama_lokasi.toLowerCase().includes(search.toLowerCase()) || (l.penanggung_jawab || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="content-wrapper">
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>location_on</span> Kelola Lokasi
          </h2>
        </div>
        <button
          className="btn-outline"
          onClick={() => { setEditing(null); setForm({ nama_lokasi: '', tipe_id: '', alamat: '', penanggung_jawab: '' }); setModalOpen(true); }}
        >
          <Plus size={16} style={{ color: 'var(--primary)' }} /> Tambah Lokasi
        </button>
      </div>
      {message.text && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      {/* Level 3: Search */}
      <div className="filter-bar">
        <div className="filter-bar-row">
          <div className="search-input-wrap">
            <Search size={16} />
            <input type="text" className="form-control" placeholder="Cari nama lokasi atau penanggung jawab..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="asset-table-view data-table-wrapper">
        <table className="data-table">
          <thead><tr><th>Nama Lokasi</th><th>Tipe</th><th>Alamat</th><th>Penanggung Jawab</th><th>Aksi</th></tr></thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={5} className="empty-state">
                <p>{search ? `Tidak ada lokasi yang cocok dengan pencarian "${search}".` : 'Belum ada lokasi. Silakan klik Tambah Lokasi di kanan atas.'}</p>
              </td></tr>
            ) : filtered.map(l => (
              <tr key={l.id}>
                <td><strong>{l.nama_lokasi}</strong></td>
                <td><span className="badge badge-secondary">{l.tipe_nama}</span></td>
                <td style={{fontSize: '16px'}}>{l.alamat || '-'}</td>
                <td>{l.penanggung_jawab || '-'}</td>
                <td>
                  <div className="table-actions">
                    <button className="btn btn-sm btn-success tooltip" data-tooltip="Edit" onClick={() => openEdit(l)}><Pencil size={14} /></button>
                    <button className="btn btn-sm btn-danger tooltip" data-tooltip="Hapus" onClick={() => setConfirmDelete({ id: l.id, nama: l.nama_lokasi })}><Trash2 size={14} /></button>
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
            <p>{search ? `Tidak ada lokasi yang cocok dengan pencarian "${search}".` : 'Belum ada lokasi. Silakan klik Tambah Lokasi di kanan atas.'}</p>
          </div>
        ) : filtered.map(l => (
          <div key={l.id} className="mc-card" style={{ padding: '16px' }}>
            <div className="mc-card-header">
              <div className="mc-card-title-wrap" style={{ alignItems: 'center' }}>
                <span className="mc-card-title">{l.nama_lokasi}</span>
                <span className="badge badge-secondary" style={{ fontSize: '12px', padding: '2px 8px' }}>{l.tipe_nama}</span>
              </div>
              <KebabMenu actions={[
                { label: 'Edit', icon: <Pencil size={14} />, variant: 'edit', onClick: () => openEdit(l) },
                { label: 'Hapus', icon: <Trash2 size={14} />, variant: 'delete', onClick: () => setConfirmDelete({ id: l.id, nama: l.nama_lokasi }) },
              ]} />
            </div>
            <div className="mc-card-meta" style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ color: 'var(--text-primary)' }}>
                <strong>Penanggung Jawab:</strong> {l.penanggung_jawab || '-'}
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                {l.alamat || '-'}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Lokasi' : 'Tambah Lokasi'}
        footer={<><button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Batal</button><button className="btn btn-primary" onClick={handleSubmit}>Simpan</button></>}>
        <div className="form-row"><div className="form-group"><label className="form-label">Nama Lokasi *</label><input type="text" className="form-control" value={form.nama_lokasi} onChange={e => setForm({...form, nama_lokasi: e.target.value})} required /></div>
          <div className="form-group"><label className="form-label">Tipe *</label><select className="form-control" value={form.tipe_id} onChange={e => setForm({...form, tipe_id: e.target.value})} required><option value="">Pilih</option>{tipeOptions.map(t => <option key={t.id} value={t.id}>{t.nilai}</option>)}</select></div></div>
        <div className="form-group"><label className="form-label">Alamat</label><textarea className="form-control" value={form.alamat} onChange={e => setForm({...form, alamat: e.target.value})} /></div>
        <div className="form-group"><label className="form-label">Penanggung Jawab</label><input type="text" className="form-control" value={form.penanggung_jawab} onChange={e => setForm({...form, penanggung_jawab: e.target.value})} /></div>
      </Modal>

      <ConfirmDialog
        isOpen={!!confirmDelete}
        variant="danger"
        title="Hapus Lokasi?"
        message={`Lokasi "${confirmDelete?.nama}" akan dihapus permanen. Aksi ini tidak dapat dibatalkan.`}
        confirmText="Ya, Hapus"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

