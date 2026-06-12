import { useState, useEffect } from 'react';
import api from '../utils/api';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { Plus, Trash2, Shield, CheckCircle, RefreshCw } from 'lucide-react';

const ROLE_COLORS = ['#6366f1', '#0891b2', '#dc2626', '#d97706', '#059669', '#7c3aed', '#db2777'];

export default function ConfigApprovalPage() {
  const [rights, setRights]       = useState([]);
  const [roles, setRoles]         = useState([]);
  const [jenisList, setJenisList] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [message, setMessage]     = useState({ type: '', text: '' });
  const [form, setForm]           = useState({ role_kode: '', jenis_persetujuan: '' });
  const [adding, setAdding]       = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null); // { id, roleLabel, jenisLabel }

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [rRes, rolesRes, jenisRes] = await Promise.all([
        api.get('/config/approval-rights'),
        api.get('/config/roles'),
        api.get('/config/jenis-persetujuan'),
      ]);
      setRights(rRes.data.data);
      setRoles(rolesRes.data.data);
      setJenisList(jenisRes.data.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const showMsg = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage({ type: '', text: '' }), 5000);
  };

  const handleAdd = async () => {
    if (!form.role_kode || !form.jenis_persetujuan) {
      showMsg('error', 'Pilih role dan jenis persetujuan terlebih dahulu.');
      return;
    }
    try {
      setAdding(true);
      await api.post('/config/approval-rights', form);
      showMsg('success', 'Hak persetujuan berhasil ditambahkan.');
      setForm({ role_kode: '', jenis_persetujuan: '' });
      loadData();
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal menambahkan.');
    } finally { setAdding(false); }
  };

  const handleDelete = (id, roleLabel, jenisLabel) => {
    setConfirmDelete({ id, roleLabel, jenisLabel });
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.delete(`/config/approval-rights/${confirmDelete.id}`);
      showMsg('success', 'Hak persetujuan berhasil dicabut.');
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      showMsg('error', err.response?.data?.error || 'Gagal menghapus.');
      setConfirmDelete(null);
    }
  };

  // Build matrix: rows = roles, cols = jenis_persetujuan
  const matrix = roles.map((role, idx) => ({
    ...role,
    color: ROLE_COLORS[idx % ROLE_COLORS.length],
    approvals: jenisList.map(jenis => ({
      ...jenis,
      right: rights.find(r => r.role_kode === role.kode && r.jenis_persetujuan === jenis.kode) || null,
    })),
  }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '1em', color: 'var(--primary)' }}>security</span> Hak Persetujuan
          </h2>
        </div>
        <button className="btn btn-secondary" onClick={loadData} style={{ gap: '6px' }}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {message.text && (
        <div className={`alert alert-${message.type}`} style={{ marginBottom: '16px' }}>
          {message.text}
        </div>
      )}

      {/* Tambah Hak */}
      <div style={{
        background: 'var(--surface-container)', padding: '16px', borderRadius: '12px',
        marginBottom: '24px', border: '1px solid var(--border-color)'
      }}>
        <h3 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '12px' }}>Tambah Hak Persetujuan</h3>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="form-group" style={{ margin: 0, flex: 1, minWidth: '180px' }}>
            <label className="form-label">Jabatan</label>
            <select className="form-control" value={form.role_kode} onChange={e => setForm({ ...form, role_kode: e.target.value })}>
              <option value="">-- Pilih Role --</option>
              {roles.map(r => <option key={r.kode} value={r.kode}>{r.nilai}</option>)}
            </select>
          </div>
          <div className="form-group" style={{ margin: 0, flex: 1, minWidth: '220px' }}>
            <label className="form-label">Jenis Persetujuan</label>
            <select className="form-control" value={form.jenis_persetujuan} onChange={e => setForm({ ...form, jenis_persetujuan: e.target.value })}>
              <option value="">-- Pilih Jenis --</option>
              {jenisList.map(j => <option key={j.kode} value={j.kode}>{j.nilai}</option>)}
            </select>
          </div>
          <button className="btn btn-primary" onClick={handleAdd} disabled={adding} style={{ height: '38px', whiteSpace: 'nowrap' }}>
            <Plus size={16} /> {adding ? 'Menyimpan…' : 'Tambah Hak'}
          </button>
        </div>
      </div>

      {/* Matrix */}
      {loading ? (
        <div className="loading-spinner"><div className="spinner" /></div>
      ) : (roles.length === 0 || jenisList.length === 0) ? (
        <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-secondary)' }}>
          <Shield size={40} style={{ opacity: 0.3, marginBottom: '8px' }} />
          <p>
            {roles.length === 0
              ? 'Tidak ada role tersedia. Tambahkan di Opsi Dropdown → role.'
              : 'Tidak ada jenis persetujuan tersedia. Tambahkan di Opsi Dropdown → jenis_persetujuan.'}
          </p>
        </div>
      ) : (
        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Jabatan</th>
                {jenisList.map(j => (
                  <th key={j.kode} style={{ textAlign: 'center', fontSize: '13px' }}>{j.nilai}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map(role => (
                <tr key={role.kode}>
                  <td>
                    <span style={{
                      display: 'inline-block', padding: '4px 12px', borderRadius: '20px',
                      background: role.color + '1a', color: role.color,
                      fontWeight: '600', fontSize: '13px', border: `1px solid ${role.color}44`
                    }}>
                      {role.nilai}
                    </span>
                  </td>
                  {role.approvals.map(ap => (
                    <td key={ap.kode} style={{ textAlign: 'center' }}>
                      {ap.right ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                          <CheckCircle size={18} style={{ color: '#16a34a' }} />
                          <button
                            className="btn btn-sm btn-danger tooltip"
                            data-tooltip="Cabut Hak"
                            onClick={() => handleDelete(ap.right.id, role.nilai, ap.nilai)}
                            style={{ padding: '2px 6px', height: '24px' }}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: '#d1d5db', fontSize: '20px', fontWeight: '300' }}>—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirmDelete}
        variant="warning"
        title="Cabut Hak Persetujuan?"
        message={`Hak "${confirmDelete?.jenisLabel}" akan dicabut dari role "${confirmDelete?.roleLabel}". Role tersebut tidak akan bisa menyetujui jenis transaksi ini.`}
        confirmText="Ya, Cabut Hak"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
