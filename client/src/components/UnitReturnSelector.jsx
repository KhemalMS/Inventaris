import React, { useState, useEffect } from 'react';
import api from '../utils/api';

export default function UnitReturnSelector({ peminjamanBulkId, onChange }) {
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // State for tracking each unit's return status.
  // We'll store an array of objects: { id, return_status }
  // return_status can be: 'utuh', 'parsial', 'kosong', 'hilang'
  const [returnStatus, setReturnStatus] = useState({});

  useEffect(() => {
    const fetchUnits = async () => {
      try {
        setLoading(true);
        const res = await api.get(`/loans/bulk/${peminjamanBulkId}/units`);
        setUnits(res.data.data);
        
        // Default all units to 'utuh' (or their dipinjam condition if we tracked it, let's default to utuh)
        const initialStatus = {};
        res.data.data.forEach(u => {
          initialStatus[u.unit_aset_bulk_id] = 'utuh';
        });
        setReturnStatus(initialStatus);
        notifyChange(initialStatus);
      } catch (err) {
        setError('Gagal memuat unit fisik yang dipinjam.');
      } finally {
        setLoading(false);
      }
    };
    if (peminjamanBulkId) fetchUnits();
  }, [peminjamanBulkId]);

  const handleStatusChange = (unitId, status) => {
    setReturnStatus(prev => {
      const updated = { ...prev, [unitId]: status };
      notifyChange(updated);
      return updated;
    });
  };

  const notifyChange = (statusObj) => {
    // Only send the ones that are NOT hilang
    const returnedUnits = Object.entries(statusObj)
      .filter(([id, status]) => status !== 'hilang')
      .map(([id, status]) => ({ id: parseInt(id), kondisi: status }));
    
    // Also notify about how many were missing
    const totalDipinjam = Object.keys(statusObj).length;
    const missing = totalDipinjam - returnedUnits.length;
    
    onChange(returnedUnits, missing);
  };

  if (loading) return <div style={{ padding: '10px', color: '#666' }}>Memuat data unit yang dipinjam...</div>;
  if (error) return <div style={{ padding: '10px', color: 'red' }}>{error}</div>;

  return (
    <div style={{ border: '1px solid #ddd', borderRadius: '6px', padding: '12px', background: '#fafafa' }}>
      <div style={{ marginBottom: '10px' }}>
        <h4 style={{ margin: '0 0 4px 0', fontSize: '14px', color: '#333' }}>
          Verifikasi Kondisi Unit Fisik Saat Dikembalikan
        </h4>
        <p style={{ margin: 0, fontSize: '12px', color: '#666' }}>
          Total Dipinjam: {units.length} unit. Tentukan kondisi setiap unit fisik.
        </p>
      </div>

      <div style={{ maxHeight: '250px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {units.map(u => {
          const currentStatus = returnStatus[u.unit_aset_bulk_id] || 'utuh';
          const isHilang = currentStatus === 'hilang';
          return (
            <div 
              key={u.unit_aset_bulk_id} 
              style={{
                border: `1px solid ${isHilang ? '#fca5a5' : '#ccc'}`,
                background: isHilang ? '#fef2f2' : '#fff',
                padding: '8px 12px',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <span style={{ fontSize: '14px', fontWeight: 'bold', display: 'block' }}>{u.kode_unit}</span>
                {isHilang && <span style={{ fontSize: '11px', color: '#ef4444' }}>Unit tidak dikembalikan (Hilang/Rusak Total)</span>}
              </div>
              
              <select 
                value={currentStatus}
                onChange={(e) => handleStatusChange(u.unit_aset_bulk_id, e.target.value)}
                style={{ 
                  padding: '4px 8px', 
                  borderRadius: '4px', 
                  border: '1px solid #ccc',
                  fontSize: '13px',
                  background: isHilang ? '#fee2e2' : '#fff'
                }}
              >
                <option value="utuh">Kembali: Utuh</option>
                <option value="parsial">Kembali: Parsial</option>
                <option value="kosong">Kembali: Kosong</option>
                <option value="hilang">Tidak Kembali (Hilang)</option>
              </select>
            </div>
          );
        })}
        {units.length === 0 && (
          <div style={{ fontSize: '13px', color: '#666' }}>Tidak ada data unit yang dipinjam.</div>
        )}
      </div>
    </div>
  );
}
