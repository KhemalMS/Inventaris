import React, { useState, useEffect } from 'react';
import api from '../utils/api';

export default function UnitSelector({ asetBulkId, requiredCount, onChange, allowedConditions = ['utuh', 'parsial'] }) {
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    const fetchUnits = async () => {
      try {
        setLoading(true);
        const res = await api.get(`/assets/bulk/${asetBulkId}/units`);
        // Filter out dipinjam / kosong
        const availableUnits = res.data.data.filter(u => allowedConditions.includes(u.kondisi));
        setUnits(availableUnits);
        
        // Auto-select if exactly requiredCount is available
        if (requiredCount && availableUnits.length === requiredCount) {
          const ids = availableUnits.map(u => u.id);
          setSelectedIds(ids);
          onChange(ids);
        }
      } catch (err) {
        setError('Gagal memuat unit fisik.');
      } finally {
        setLoading(false);
      }
    };
    if (asetBulkId) fetchUnits();
  }, [asetBulkId, requiredCount]);

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      let newSelected;
      if (prev.includes(id)) {
        newSelected = prev.filter(x => x !== id);
      } else {
        if (requiredCount && prev.length >= requiredCount) return prev; // Limit selection
        newSelected = [...prev, id];
      }
      onChange(newSelected);
      return newSelected;
    });
  };

  const selectAllAvailable = () => {
    const limit = requiredCount || units.length;
    const ids = units.slice(0, limit).map(u => u.id);
    setSelectedIds(ids);
    onChange(ids);
  };

  if (loading) return <div style={{ padding: '10px', color: '#666' }}>Memuat data unit...</div>;
  if (error) return <div style={{ padding: '10px', color: 'red' }}>{error}</div>;

  return (
    <div style={{ border: '1px solid #ddd', borderRadius: '6px', padding: '12px', background: '#fafafa' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <h4 style={{ margin: 0, fontSize: '14px', color: '#333' }}>
          Pilih Unit Fisik {requiredCount ? `(${selectedIds.length} / ${requiredCount})` : `(${selectedIds.length} dipilih)`}
        </h4>
        {units.length > 0 && (!requiredCount || selectedIds.length < requiredCount) && (
          <button 
            type="button" 
            onClick={selectAllAvailable}
            style={{ padding: '4px 8px', fontSize: '12px', cursor: 'pointer', background: '#fff', border: '1px solid #ccc', borderRadius: '4px' }}
          >
            Pilih Otomatis
          </button>
        )}
      </div>

      {requiredCount && units.length < requiredCount ? (
        <div style={{ color: 'red', fontSize: '13px', marginBottom: '10px' }}>
          ⚠️ Peringatan: Hanya tersedia {units.length} unit. Dibutuhkan {requiredCount} unit. Transaksi tidak bisa dilanjutkan.
        </div>
      ) : null}

      <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px' }}>
        {units.map(u => {
          const isSelected = selectedIds.includes(u.id);
          const isDisabled = !isSelected && requiredCount && selectedIds.length >= requiredCount;
          return (
            <div 
              key={u.id} 
              onClick={() => !isDisabled && toggleSelect(u.id)}
              style={{
                border: `1px solid ${isSelected ? '#3b82f6' : '#ccc'}`,
                background: isSelected ? '#eff6ff' : isDisabled ? '#f5f5f5' : '#fff',
                padding: '8px 10px',
                borderRadius: '4px',
                cursor: isDisabled ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                opacity: isDisabled ? 0.6 : 1
              }}
            >
              <input 
                type="checkbox" 
                checked={isSelected} 
                readOnly
                disabled={isDisabled}
                style={{ cursor: isDisabled ? 'not-allowed' : 'pointer' }}
              />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '13px', fontWeight: 'bold' }}>{u.kode_unit}</span>
                <span style={{ fontSize: '11px', color: u.kondisi === 'utuh' ? '#16a34a' : '#d97706' }}>
                  Kondisi: {u.kondisi}
                </span>
              </div>
            </div>
          );
        })}
        {units.length === 0 && (
          <div style={{ fontSize: '13px', color: '#666', gridColumn: '1 / -1' }}>Tidak ada unit yang tersedia.</div>
        )}
      </div>
    </div>
  );
}
