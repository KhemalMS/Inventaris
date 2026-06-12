/**
 * bookingExpiry.js
 * Auto-expire dua jenis record yang kadaluarsa:
 *
 * 1. booking_aset (status='aktif') — sudah melewati tanggal_mulai tapi belum di-checkout
 * 2. peminjaman + peminjaman_bulk (status='diajukan') — sudah melewati tanggal_pinjam
 *    tapi belum disetujui/ditolak → otomatis ditolak agar tidak mengganggu aset
 *
 * Catatan rollback:
 *   - booking_aset 'aktif': perlu rollback kondisi aset individual & stok bulk
 *   - peminjaman/peminjaman_bulk 'diajukan': TIDAK perlu rollback (aset belum berubah)
 */

const { getPool } = require('../database/db');

let _lastRun = 0;
const MIN_INTERVAL_MS = 15 * 60 * 1000; // throttle: minimal 15 menit antar run

/**
 * Jalankan auto-expire semua record kadaluarsa.
 * @param {boolean} force - Jika true, abaikan throttle (misalnya dari cron)
 * @returns {Promise<number>} Total record yang di-expire
 */
async function autoExpireBookings(force = false) {
  const now = Date.now();
  if (!force && now - _lastRun < MIN_INTERVAL_MS) return 0;
  _lastRun = now;

  let total = 0;

  try {
    const pool = getPool();

    // 1. booking_aset: 'aktif' + tanggal_mulai sudah lewat + belum checkout
    const [expiredBookings] = await pool.query(`
      SELECT id, tipe_aset, aset_id, kondisi_id_sebelum
      FROM booking_aset
      WHERE status = 'aktif'
        AND tanggal_mulai < CURDATE()
        AND tanggal_checkout IS NULL
    `);

    for (const b of expiredBookings) {
      if (b.tipe_aset === 'individual' && b.kondisi_id_sebelum) {
        await pool.query(
          'UPDATE aset_individual SET kondisi_id = ? WHERE id = ?',
          [b.kondisi_id_sebelum, b.aset_id]
        );
      }
      await pool.query(
        "UPDATE booking_aset SET status = 'dibatalkan' WHERE id = ?",
        [b.id]
      );
    }

    if (expiredBookings.length > 0) {
      console.log(`🕐 [AutoExpire] ${expiredBookings.length} booking kadaluarsa dibatalkan otomatis.`);
      total += expiredBookings.length;
    }

    // 2. booking_aset: 'diajukan' + tanggal_mulai sudah lewat (belum disetujui)
    const [expiredPendingBookings] = await pool.query(`
      SELECT id FROM booking_aset
      WHERE status = 'diajukan' AND tanggal_mulai < CURDATE()
    `);

    for (const b of expiredPendingBookings) {
      await pool.query(
        "UPDATE booking_aset SET status = 'ditolak' WHERE id = ?",
        [b.id]
      );
    }

    if (expiredPendingBookings.length > 0) {
      console.log(`🕐 [AutoExpire] ${expiredPendingBookings.length} pengajuan booking kadaluarsa ditolak otomatis.`);
      total += expiredPendingBookings.length;
    }

    // 3. peminjaman individual: 'diajukan' + tanggal_pinjam sudah lewat
    const [expiredLoans] = await pool.query(`
      SELECT id FROM peminjaman
      WHERE status = 'diajukan' AND tanggal_pinjam < CURDATE()
    `);

    for (const l of expiredLoans) {
      await pool.query(
        "UPDATE peminjaman SET status = 'ditolak' WHERE id = ?",
        [l.id]
      );
    }

    if (expiredLoans.length > 0) {
      console.log(`🕐 [AutoExpire] ${expiredLoans.length} pengajuan peminjaman kadaluarsa ditolak otomatis.`);
      total += expiredLoans.length;
    }

    // 4. peminjaman_bulk: 'diajukan' + tanggal_pinjam sudah lewat
    const [expiredBulkLoans] = await pool.query(`
      SELECT id FROM peminjaman_bulk
      WHERE status = 'diajukan' AND tanggal_pinjam < CURDATE()
    `);

    for (const l of expiredBulkLoans) {
      await pool.query(
        "UPDATE peminjaman_bulk SET status = 'ditolak' WHERE id = ?",
        [l.id]
      );
    }

    if (expiredBulkLoans.length > 0) {
      console.log(`🕐 [AutoExpire] ${expiredBulkLoans.length} pengajuan distribusi bulk kadaluarsa ditolak otomatis.`);
      total += expiredBulkLoans.length;
    }

    return total;
  } catch (err) {
    console.error('❌ [AutoExpire] Error:', err.message);
    return 0;
  }
}

module.exports = { autoExpireBookings };
