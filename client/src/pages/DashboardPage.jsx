import { useState, useEffect, useRef, memo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';
import {
  CheckSquare, Package, AlertTriangle, Calendar, Wrench,
  User, ChevronRight, RefreshCw
} from 'lucide-react';

// ── Helpers ─────────────────────────────────────────────────────────────────
const API_BASE = import.meta.env.VITE_API_URL || '';

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

// LiveClock isolated to its own memo component — prevents parent re-renders every second
const LiveClock = memo(function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const dayName = now.toLocaleDateString('id-ID', { weekday: 'long' });
  const dateStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <div style={{ position: 'relative', zIndex: 1, textAlign: 'right' }}>
      <div style={{ fontSize: 26, fontWeight: 800, color: 'white', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
        {timeStr}
      </div>
      <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)', marginTop: 2 }}>
        {dayName}, {dateStr}
      </div>
    </div>
  );
});

// ── Sub-components ───────────────────────────────────────────────────────────
function AssetAvatar({ namaAset }) {
  const initial = namaAset ? namaAset.charAt(0).toUpperCase() : '?';
  return (
    <div style={{
      width: 42, height: 42, borderRadius: 10, background: 'var(--surface-container-high)',
      border: '1px solid var(--outline-variant)', display: 'flex', alignItems: 'center',
      justifyContent: 'center', flexShrink: 0, fontWeight: 700, fontSize: 16, color: 'var(--primary)'
    }}>
      {initial}
    </div>
  );
}

function PanelHeader({ icon: Icon, title, count, countColor = 'var(--primary)', iconColor = 'var(--primary)' }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '18px 20px', borderBottom: '1px solid var(--outline-variant)',
      background: 'var(--surface-container-low)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon size={20} color={iconColor} />
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--on-surface)' }}>{title}</span>
      </div>
      {count !== undefined && count > 0 && (
        <span style={{
          background: countColor, color: 'white', fontSize: 12, fontWeight: 700,
          padding: '2px 10px', borderRadius: 99, minWidth: 24, textAlign: 'center'
        }}>{count}</span>
      )}
    </div>
  );
}

function EmptyState({ text = 'Tidak ada data' }) {
  return (
    <div className="db-empty-state">
      {text}
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [actionData, setActionData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [approvingId, setApprovingId] = useState(null);
  // Use ref so loadData identity is stable and won't re-trigger useEffect
  const loadingRef = useRef(false);

  const loadData = async (isRefresh = false) => {
    if (loadingRef.current && !isRefresh) return;
    loadingRef.current = true;
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const [statsRes, actionRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/dashboard/action-center'),
      ]);
      setStats(statsRes.data.data);
      setActionData(actionRes.data.data);
    } catch (err) {
      console.error('Error loading dashboard:', err);
      setError(err?.response?.data?.error || 'Gagal memuat data beranda.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      loadingRef.current = false;
    }
  };

  // Only run once on mount
  useEffect(() => { loadData(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApprove = async (item) => {
    if (!confirm(`Setujui pengajuan ${item.nama_aset}?`)) return;
    setApprovingId(item.id);
    try {
      if (item.jenis === 'masuk') {
        // Penambahan aset individual atau bulk
        await api.put(`/assets/${item.tipe}/${item.id}/approve`);
      } else if (item.jenis === 'booking') {
        await api.put(`/bookings/${item.id}/approve`);
      } else if (item.tipe === 'bulk') {
        await api.put(`/loans/bulk/${item.id}/approve`);
      } else {
        await api.put(`/loans/${item.id}/approve`);
      }
      await loadData(true);
    } catch (err) {
      alert(err?.response?.data?.error || 'Gagal menyetujui.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleReject = async (item) => {
    const catatan = prompt(`Alasan penolakan untuk ${item.nama_aset}:`);
    if (catatan === null) return;
    setApprovingId(item.id);
    try {
      if (item.jenis === 'masuk') {
        await api.put(`/assets/${item.tipe}/${item.id}/reject`, { catatan_penolakan: catatan });
      } else if (item.jenis === 'booking') {
        await api.put(`/bookings/${item.id}/reject`, { catatan });
      } else if (item.tipe === 'bulk') {
        await api.put(`/loans/bulk/${item.id}/reject`, { catatan });
      } else {
        await api.put(`/loans/${item.id}/reject`, { catatan });
      }
      await loadData(true);
    } catch (err) {
      alert(err?.response?.data?.error || 'Gagal menolak.');
    } finally {
      setApprovingId(null);
    }
  };

  if (loading) return <div className="loading-spinner"><div className="spinner" /></div>;

  if (error) return (
    <div style={{ padding: 40, textAlign: 'center' }}>
      <p style={{ color: 'var(--error)', marginBottom: 16 }}>{error}</p>
      <button className="btn btn-primary" onClick={() => { setLoading(true); loadData(); }}>Coba Lagi</button>
    </div>
  );

  const kondisiMap = {};
  stats?.kondisi_stats?.forEach(k => { kondisiMap[k.kode] = k; });

  const ROLE_LABELS = {
    super_admin: 'Super Admin', admin_gudang: 'Admin Gudang',
    manajemen: 'Manajemen', operator: 'Operator', peminjam: 'Peminjam',
  };

  const statCards = [
    { label: 'Aset Tersedia', value: (kondisiMap['tersedia_baru']?.jumlah || 0) + (kondisiMap['tersedia_lama']?.jumlah || 0), color: '#006763', bg: 'rgba(0,103,99,0.08)' },
    { label: 'Pergerakan Aktif', value: stats?.peminjaman_aktif || 0, color: '#396663', bg: 'rgba(57,102,99,0.08)' },
    { label: 'Menunggu Persetujuan', value: stats?.peminjaman_pending || 0, color: '#8d492d', bg: 'rgba(141,73,45,0.08)' },
    { label: 'Aset Rusak', value: (kondisiMap['rusak_berat']?.jumlah || 0) + (kondisiMap['rusak']?.jumlah || 0), color: '#dc2626', bg: 'rgba(220,38,38,0.08)' },
  ];

  const panelStyle = {
    background: 'var(--surface-container-lowest)',
    borderRadius: 14,
    border: '1px solid var(--outline-variant)',
    overflow: 'hidden',
    boxShadow: '0 2px 12px rgba(0,32,30,0.04)',
  };

  const rowStyle = {
    display: 'flex', alignItems: 'center', gap: 14,
    padding: '14px 20px', borderBottom: '1px solid var(--surface-container)',
    transition: 'background 0.15s',
  };

  return (
    <div>
      {/* ── Welcome Banner ── */}
      <div className="db-banner" style={{
        background: 'linear-gradient(135deg, var(--primary) 0%, #004f4b 60%, #1a827c 100%)',
        borderRadius: 18, padding: '22px 32px', marginBottom: 24,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        flexWrap: 'wrap', gap: 16, position: 'relative', overflow: 'hidden',
        boxShadow: '0 8px 32px rgba(0,103,99,0.22)',
      }}>
        <div style={{ position: 'absolute', top: -40, right: '15%', width: 160, height: 160, borderRadius: '50%', background: 'rgba(255,255,255,0.05)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: -60, right: '3%', width: 220, height: 220, borderRadius: '50%', background: 'rgba(255,255,255,0.04)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 1 }}>
          <span style={{ background: 'rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: 600, padding: '3px 12px', borderRadius: 99, letterSpacing: '0.05em' }}>
            {ROLE_LABELS[user?.role_kode] || user?.role_kode}
          </span>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: 'white', margin: '8px 0 4px', lineHeight: 1.2 }}>
            Selamat Datang, {user?.nama_lengkap}! 👋
          </h1>
          <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: 0 }}>
            Ringkasan status dan aktivitas infrastruktur IT Anda hari ini.
          </p>
        </div>

        {/* Isolated clock component — will not cause parent re-renders */}
        <LiveClock />
      </div>

      {/* ── Stat Cards (mini) ── */}
      {stats && (
        <div className="db-stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
          {statCards.map((s, i) => (
            <div key={i} style={{
              background: s.bg, borderRadius: 12, padding: '14px 18px',
              border: `1px solid ${s.color}22`, display: 'flex', alignItems: 'center', gap: 12
            }}>
              <div>
                <div style={{ fontSize: 28, fontWeight: 800, color: s.color, lineHeight: 1 }}>{s.value}</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 3, fontWeight: 500 }}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Action Center Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--on-surface)', margin: 0 }}>
          Pusat Tindakan &amp; Perhatian
        </h2>
        <button
          onClick={() => loadData(true)}
          disabled={refreshing}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600,
            color: 'var(--primary)', background: 'rgba(0,103,99,0.07)',
            border: '1px solid rgba(0,103,99,0.18)', borderRadius: 99,
            padding: '6px 14px', cursor: 'pointer', transition: 'all 0.15s'
          }}
        >
          <RefreshCw size={14} style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }} />
          Refresh
        </button>
      </div>

      {/* ── Two-column grid ── */}
      <div className="db-action-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 20, alignItems: 'start' }}>

        {/* ══ LEFT COLUMN ══ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Panel: Pending Approvals */}
          <div style={panelStyle}>
            <PanelHeader icon={CheckSquare} title="Menunggu Persetujuan" count={actionData?.pending_approvals?.length} countColor="var(--primary)" />
            {!actionData?.pending_approvals?.length ? (
              <EmptyState text="Tidak ada pengajuan yang menunggu persetujuan" />
            ) : (
              actionData.pending_approvals.map((item, i) => (
                <div key={`${item.tipe}-${item.id}`}
                  style={{ ...rowStyle, cursor: 'pointer', borderBottom: i === actionData.pending_approvals.length - 1 ? 'none' : undefined }}
                  onClick={() => {
                    if (item.jenis === 'masuk') navigate('/aset');
                    else if (item.jenis === 'booking') navigate('/booking');
                    else navigate('/mutasi', { state: { tab: 'antrean' } });
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container-low)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <AssetAvatar namaAset={item.nama_aset} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.nama_aset}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 3 }}>
                      <User size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                      {item.peminjam_nama || item.nama_pic || '—'}
                      {item.departemen_pic && ` • ${item.departemen_pic}`}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2, opacity: 0.7 }}>
                      {item.jenis === 'masuk'
                        ? `Penambahan Aset · ${fmtDate(item.created_at)}`
                        : item.jenis === 'booking'
                        ? `Booking · ${fmtDate(item.tanggal_mulai)} – ${fmtDate(item.tanggal_selesai)}`
                        : `${item.jenis_transaksi === 'pemasangan' ? 'Pemasangan' : 'Peminjaman'} · Diajukan ${fmtDate(item.created_at)}`
                      }
                    </div>
                  </div>
                  <div style={{ flexShrink: 0, color: 'var(--on-surface-variant)', opacity: 0.4 }}>
                    <ChevronRight size={16} />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Panel: Active Loans */}
          <div style={panelStyle}>
            <PanelHeader icon={Package} title="Pergerakan Aset" count={actionData?.active_loans?.length} countColor="#396663" iconColor="#396663" />
            {!actionData?.active_loans?.length ? (
              <EmptyState text="Tidak ada aset yang sedang keluar dari gudang" />
            ) : (
              actionData.active_loans.map((item, i) => {
                // Warna border dan badge berdasarkan status
                const statusConfig = {
                  aktif:               { border: '#006763', badge: 'Aktif',               badgeBg: 'rgba(0,103,99,0.12)',   badgeColor: '#006763' },
                  disetujui:           { border: '#396663', badge: 'Siap Diambil',        badgeBg: 'rgba(57,102,99,0.12)',  badgeColor: '#396663' },
                  menunggu_verifikasi: { border: '#8d492d', badge: 'Menunggu Verifikasi', badgeBg: 'rgba(141,73,45,0.12)', badgeColor: '#8d492d' },
                };
                const sc = statusConfig[item.status] || { border: '#888', badge: item.status, badgeBg: 'rgba(0,0,0,0.06)', badgeColor: '#555' };
                return (
                  <div key={`${item.tipe}-${item.id}`}
                    style={{ ...rowStyle, borderLeft: `4px solid ${sc.border}`, cursor: 'pointer', borderBottom: i === actionData.active_loans.length - 1 ? 'none' : undefined }}
                    onClick={() => navigate('/mutasi', { state: { tab: 'aktif' } })}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-container-low)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <AssetAvatar namaAset={item.nama_aset} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.nama_aset}
                        {item.jumlah_dipinjam && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 500, color: sc.border }}>×{item.jumlah_dipinjam}</span>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 3 }}>
                        <User size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        {item.peminjam_nama || item.nama_pic || '—'}
                        {(item.peminjam_dept || item.departemen_pic) && ` • ${item.peminjam_dept || item.departemen_pic}`}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 99, background: sc.badgeBg, color: sc.badgeColor, whiteSpace: 'nowrap' }}>
                        {sc.badge}
                      </span>
                      <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                        {fmtDate(item.tanggal_rencana_kembali)}
                      </div>
                      <ChevronRight size={14} style={{ color: 'var(--on-surface-variant)', opacity: 0.4 }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Panel: Overdue */}
          {actionData?.overdue?.length > 0 && (
            <div style={{ ...panelStyle, background: '#fff5f5', border: '1px solid #fca5a5', borderLeft: '4px solid var(--error)' }}>
              <PanelHeader icon={AlertTriangle} title="Pengembalian Terlambat" count={actionData.overdue.length} countColor="var(--error)" iconColor="var(--error)" />
              {actionData.overdue.map((item, i) => (
                <div key={item.id}
                  style={{ ...rowStyle, borderBottom: i === actionData.overdue.length - 1 ? 'none' : undefined, cursor: 'pointer' }}
                  onClick={() => navigate('/mutasi', { state: { tab: 'aktif' } })}
                  onMouseEnter={e => e.currentTarget.style.background = '#fee2e2'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <AssetAvatar namaAset={item.nama_aset} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--on-surface)' }}>{item.nama_aset}</div>
                    <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 3 }}>
                      {item.peminjam_nama || '—'}
                      {item.peminjam_dept && ` • ${item.peminjam_dept}`}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                      Batas kembali: {fmtDate(item.tanggal_rencana_kembali)}
                    </div>
                  </div>
                  <div style={{ background: 'var(--error)', color: 'white', fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 99, flexShrink: 0, whiteSpace: 'nowrap' }}>
                    {item.hari_terlambat} Hari Terlambat
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ══ RIGHT COLUMN ══ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Panel: Upcoming Bookings */}
          <div style={panelStyle}>
            <PanelHeader icon={Calendar} title="Peminjaman/Pemasangan Terjadwal" count={actionData?.upcoming_bookings?.length} iconColor="#7c3aed" countColor="#7c3aed" />
            {!actionData?.upcoming_bookings?.length ? (
              <EmptyState text="Belum ada jadwal peminjaman/pemasangan dalam waktu dekat." />
            ) : (
              <div style={{ padding: '8px 0' }}>
                {actionData.upcoming_bookings.map((item, i) => {
                  const isFirst = i === 0;
                  return (
                    <div key={item.id} style={{ display: 'flex', gap: 12, padding: '12px 20px', position: 'relative', cursor: 'pointer' }}
                      onClick={() => navigate('/booking')}
                    >
                      {/* timeline line */}
                      {i < actionData.upcoming_bookings.length - 1 && (
                        <div style={{ position: 'absolute', left: 30, top: 30, width: 2, height: 'calc(100% - 14px)', background: 'var(--outline-variant)', opacity: 0.4 }} />
                      )}
                      {/* dot */}
                      <div style={{
                        width: 20, height: 20, borderRadius: '50%', flexShrink: 0, marginTop: 2, zIndex: 1,
                        background: isFirst ? '#7c3aed' : 'var(--surface-container)',
                        border: `2px solid ${isFirst ? '#7c3aed' : 'var(--outline-variant)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}>
                        {isFirst && <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'white' }} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', marginBottom: 2 }}>
                          {fmtDate(item.tanggal_mulai)} – {fmtDate(item.tanggal_selesai)}
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.nama_aset}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                          {item.nama_pic || item.peminjam_nama || '—'}
                          {item.departemen_pic && ` • ${item.departemen_pic}`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ padding: '10px 20px', borderTop: '1px solid var(--surface-container)' }}>
              <button onClick={() => navigate('/booking')} style={{
                display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600,
                color: '#7c3aed', background: 'none', border: 'none', cursor: 'pointer', padding: 0
              }}>
                Lihat Semua Jadwal <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Panel: Assets in Repair */}
          <div style={panelStyle}>
            <PanelHeader icon={Wrench} title="Aset dalam Perbaikan" count={actionData?.in_repair?.length} iconColor="#d97706" countColor="#d97706" />
            {!actionData?.in_repair?.length ? (
              <EmptyState text="Seluruh aset beroperasi dengan baik. Tidak ada perbaikan saat ini." />
            ) : (
              actionData.in_repair.map((item, i) => (
                <div key={item.id}
                  style={{ ...rowStyle, borderBottom: i === actionData.in_repair.length - 1 ? 'none' : undefined, cursor: 'pointer' }}
                  onClick={() => navigate('/perbaikan')}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(217,119,6,0.04)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <AssetAvatar namaAset={item.nama_aset} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.nama_aset}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2 }}>{item.kode_aset}</div>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 1 }}>
                      Masuk: {fmtDate(item.tanggal_masuk_servis)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 3 }}>Est. Selesai</div>
                    <span style={{
                      fontSize: 11, fontWeight: 600, color: '#d97706',
                      background: 'rgba(217,119,6,0.12)', padding: '3px 8px', borderRadius: 6
                    }}>
                      {fmtDate(item.tanggal_selesai_servis)}
                    </span>
                  </div>
                </div>
              ))
            )}
            <div style={{ padding: '10px 20px', borderTop: '1px solid var(--surface-container)' }}>
              <button onClick={() => navigate('/perbaikan')} style={{
                display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600,
                color: '#d97706', background: 'none', border: 'none', cursor: 'pointer', padding: 0
              }}>
                Lihat Semua Perbaikan <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
