import { useState, useEffect } from 'react';
import api from '../utils/api';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { Plus, Pencil, Power, Trash2, Lock, List } from 'lucide-react';
import KebabMenu from '../components/common/KebabMenu';

export default function ConfigDropdownPage() {
  const [options, setOptions] = useState([]);
  const [selectedKategori, setSelectedKategori] = useState('');
  const [kategoriList, setKategoriList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [form, setForm] = useState({ kategori: '', nilai: '', kode: '', urutan: 0 });
  const [confirmDelete, setConfirmDelete] = useState(null); // option object

  useEffect(() => { loadKategori(); }, []);
  useEffect(() => { if (selectedKategori) loadData(); }, [selectedKategori]);

  const loadKategori = async () => {
    try {
      const res = await api.get('/config/dropdown/categories');
      const cats = res.data.data || [];
      setKategoriList(cats);
      if (cats.length > 0 && !selectedKategori) setSelectedKategori(cats[0]);
    } catch (err) { console.error(err); }
  };

  const loadData = async () => {
    try { const res = await api.get(`/config/dropdown?kategori=${selectedKategori}`); setOptions(res.data.data); }
    catch (err) { console.error(err); } finally { setLoading(false); }
  };

  const handleSubmit = async () => {
    try {
      if (editing) { await api.put(`/config/dropdown/${editing.id}`, form); setMessage({ type: 'success', text: 'Diperbarui.' }); }
      else { await api.post('/config/dropdown', { ...form, kategori: selectedKategori }); setMessage({ type: 'success', text: 'Ditambahkan.' }); }
      setModalOpen(false); setEditing(null); loadData();
    } catch (err) { setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal.' }); }
  };

  const handleToggle = async (opt) => {
    try { await api.put(`/config/dropdown/${opt.id}`, { ...opt, is_active: opt.is_active ? 0 : 1 }); loadData(); }
    catch (err) { console.error(err); }
  };

  const openEdit = (opt) => { setEditing(opt); setForm({ nilai: opt.nilai, kode: opt.kode, urutan: opt.urutan, is_active: opt.is_active }); setModalOpen(true); };

  const handleDelete = (opt) => {
    setConfirmDelete(opt);
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.delete(`/config/dropdown/${confirmDelete.id}`);
      setMessage({ type: 'success', text: 'Opsi berhasil dihapus permanen.' });
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.error || 'Gagal menghapus opsi.' });
      setConfirmDelete(null);
    }
  };

  return (
    <div>
      <div className="page-header"><div>
        <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>tune</span> Konfigurasi Opsi Dropdown
        </h2>
      </div>
        <button 
          className="btn-outline" 
          onClick={() => { setEditing(null); setForm({ nilai: '', kode: '', urutan: 0 }); setModalOpen(true); }}
        >
          <Plus size={16} style={{ color: 'var(--primary)' }} /> Tambah Opsi
        </button>
      </div>
      {message.text && <div className={`alert alert-${message.type}`}>{message.text}</div>}
      <div style={{ marginBottom: '22px', width: '100%', padding: '4px 0' }}>
        <div style={{ position: 'relative', width: '100%', maxWidth: '100%' }}>
          <select 
            className="form-control" 
            value={selectedKategori} 
            onChange={(e) => { setSelectedKategori(e.target.value); setLoading(true); }}
            style={{ 
              width: '100%', 
              height: '48px', 
              fontSize: '14px', 
              fontWeight: '600', 
              borderRadius: '12px',
              backgroundColor: 'var(--surface-container-lowest)',
              border: '1.5px solid var(--border-color)',
              color: 'var(--primary)',
              cursor: 'pointer',
              paddingLeft: '16px',
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              appearance: 'none'
            }}
          >
            {kategoriList.map(k => (
              <option key={k} value={k}>{k.replace(/_/g, ' ').toUpperCase()}</option>
            ))}
          </select>
          <span style={{ 
            position: 'absolute', 
            top: '-9px', 
            left: '12px', 
            background: 'var(--background)', 
            padding: '0 8px', 
            fontSize: '12px', 
            fontWeight: '600', 
            color: 'var(--text-secondary)',
            borderRadius: '4px',
            pointerEvents: 'none'
          }}>
            KATEGORI OPSI
          </span>
        </div>
      </div>
      {loading ? <div className="loading-spinner"><div className="spinner"></div></div> :
      <>
      <div className="data-table-wrapper asset-table-view"><table className="data-table"><thead><tr><th>Nilai (Label)</th><th>Kode</th><th>Urutan</th><th>Status</th><th style={{ textAlign: 'center' }}>Aksi</th></tr></thead>
        <tbody>{options.length === 0 ? <tr><td colSpan={5} className="empty-state"><p>Belum ada opsi</p></td></tr> :
          options.map(o => (<tr key={o.id} style={{ opacity: o.is_active ? 1 : 0.5 }}>
            <td>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {o.is_system ? <Lock size={13} style={{ color: 'var(--icon-warning)', flexShrink: 0 }} title="Kode sistem - dilindungi" /> : null}
                <strong>{o.nilai}</strong>
              </div>
            </td>
            <td><code style={{fontSize: '16px',background:'#f5f5f5',padding:'2px 6px',borderRadius:'3px'}}>{o.kode}</code></td>
            <td>{o.urutan}</td><td>{o.is_active ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-error">Nonaktif</span>}</td>
            <td style={{ textAlign: 'center' }}><div className="table-actions" style={{ justifyContent: 'center' }}>
              <button className="btn btn-sm btn-success tooltip" data-tooltip="Edit" onClick={() => openEdit(o)}>
                <Pencil size={13} />
              </button>
              <button 
                className={`btn btn-sm tooltip`} 
                data-tooltip={o.is_system ? 'Dilindungi Sistem' : (o.is_active ? 'Nonaktifkan' : 'Aktifkan')}
                onClick={() => !o.is_system && handleToggle(o)}
                style={{ 
                  background: o.is_system ? 'var(--surface-container)' : (o.is_active ? 'rgba(186,26,26,0.10)' : 'rgba(13,107,58,0.10)'), 
                  color: o.is_system ? 'var(--icon-muted)' : (o.is_active ? 'var(--icon-error)' : 'var(--icon-success)'), 
                  border: 'none',
                  cursor: o.is_system ? 'not-allowed' : 'pointer'
                }}
              >
                {o.is_system ? <Lock size={13} /> : <Power size={13} />}
              </button>
              <button 
                className="btn btn-sm btn-danger tooltip" 
                data-tooltip={o.is_system ? 'Tidak Bisa Dihapus' : 'Hapus'}
                onClick={() => !o.is_system && handleDelete(o)}
                style={{ 
                  opacity: o.is_system ? 0.4 : 1,
                  cursor: o.is_system ? 'not-allowed' : 'pointer',
                  padding: '4px 8px'
                }}
              >
                <Trash2 size={13} />
              </button>
            </div></td></tr>))}</tbody></table></div>
            
      {/* MOBILE CARD VIEW */}
      <div className="asset-card-view">
        {options.length === 0 ? (
          <div className="empty-state"><p>Belum ada opsi</p></div>
        ) : options.map(o => (
          <div key={`mc-${o.id}`} className="mc-card" style={{ opacity: o.is_active ? 1 : 0.5 }}>
            <div className="mc-card-header" style={{ marginBottom: '8px', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <div className="mc-card-title-wrap">
                {o.is_system ? <Lock size={14} style={{ color: 'var(--icon-warning)' }} title="Dilindungi sistem" /> : null}
                <span className="mc-card-title" style={{ fontSize: '15px' }}>{o.nilai}</span>
              </div>
              {o.is_active ? <span className="badge badge-success" style={{ fontSize: '11px' }}>Aktif</span> : <span className="badge badge-error" style={{ fontSize: '11px' }}>Nonaktif</span>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '13px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Kode:</span>{' '}
                <code style={{ fontSize: '13px', background: '#f5f5f5', padding: '2px 6px', borderRadius: '3px', color: 'var(--text-primary)' }}>{o.kode}</code>
              </div>
              <div style={{ fontSize: '13px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Urutan:</span> <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{o.urutan}</span>
              </div>
            </div>
            
            <KebabMenu actions={[
              { label: 'Edit', icon: <Pencil size={14} />, variant: 'edit', onClick: () => openEdit(o) },
              { 
                label: o.is_system ? 'Dilindungi Sistem' : (o.is_active ? 'Nonaktifkan' : 'Aktifkan'), 
                icon: o.is_system ? <Lock size={14} /> : <Power size={14} />, 
                variant: o.is_active ? 'delete' : 'success', 
                show: !o.is_system,
                onClick: () => handleToggle(o) 
              },
              { 
                label: 'Hapus', 
                icon: <Trash2 size={14} />, 
                variant: 'delete', 
                show: !o.is_system,
                onClick: () => handleDelete(o) 
              }
            ]} />
          </div>
        ))}
      </div>
      </>
      }

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Opsi' : `Tambah Opsi: ${selectedKategori}`}
        footer={<><button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Batal</button><button className="btn btn-primary" onClick={handleSubmit}>Simpan</button></>}>
        <div className="form-group"><label className="form-label">Nilai (Label Tampilan) *</label><input type="text" className="form-control" value={form.nilai} onChange={e => setForm({...form, nilai: e.target.value})} required /></div>
        <div className="form-row"><div className="form-group">
          <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            Kode Internal *
            {editing?.is_system && <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '16px', color: '#f59e0b', fontWeight: 'normal' }}><Lock size={11} /> Kode sistem terkunci</span>}
          </label>
          <input type="text" className="form-control" value={form.kode}
            onChange={e => setForm({...form, kode: e.target.value})}
            disabled={!!editing?.is_system}
            style={editing?.is_system ? { background: '#f5f5f5', cursor: 'not-allowed', opacity: 0.6 } : {}}
            required placeholder="snake_case" />
        </div>
          <div className="form-group"><label className="form-label">Urutan Tampilan</label><input type="number" className="form-control" value={form.urutan} onChange={e => setForm({...form, urutan: parseInt(e.target.value) || 0})} /></div></div>
      </Modal>

      <ConfirmDialog
        isOpen={!!confirmDelete}
        variant="danger"
        title="Hapus Opsi Dropdown?"
        message={`Opsi "${confirmDelete?.nilai}" akan dihapus permanen. Jika opsi ini digunakan oleh data aset/user, penghapusan akan ditolak otomatis.`}
        confirmText="Ya, Hapus Permanen"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
