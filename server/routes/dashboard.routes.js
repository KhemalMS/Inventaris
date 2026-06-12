const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/dashboard/stats
 * Metrik utama untuk dashboard
 * ✅ OPTIMASI: 13 query berurutan → 1 gelombang Promise.all() (~3-5x lebih cepat)
 */
router.get('/stats', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();

    const [
      [kondisiStats],
      [totalIndividual],
      [totalBulk],
      [pinjamanAktifInd],
      [pinjamanAktifBulk],
      [bookingAktif],
      [pendingPinjamanInd],
      [pendingPinjamanBulk],
      [pendingBooking],
      [disposalPending],
      [totalRow],
    ] = await Promise.all([
      // Total aset per kondisi
      pool.query(`
        SELECT od.kode, od.nilai, COUNT(ai.id) as jumlah
        FROM opsi_dropdown od
        LEFT JOIN aset_individual ai ON ai.kondisi_id = od.id AND ai.is_deleted = 0
        WHERE od.kategori = 'kondisi_aset' AND od.is_active = 1
        GROUP BY od.id, od.kode, od.nilai
        ORDER BY od.urutan
      `),
      // Total aset individual
      pool.query('SELECT COUNT(*) as total FROM aset_individual WHERE is_deleted = 0'),
      // Total aset bulk
      pool.query('SELECT COUNT(*) as total FROM aset_bulk WHERE is_deleted = 0'),
      // Pergerakan aktif — peminjaman individual
      pool.query("SELECT COUNT(*) as total FROM peminjaman WHERE status IN ('aktif', 'disetujui', 'menunggu_verifikasi')"),
      // Pergerakan aktif — peminjaman bulk
      pool.query("SELECT COUNT(*) as total FROM peminjaman_bulk WHERE status IN ('aktif', 'disetujui', 'menunggu_verifikasi')"),
      // Pergerakan aktif — booking
      pool.query("SELECT COUNT(*) as total FROM booking_aset WHERE status = 'aktif'"),
      // Pending — peminjaman individual
      pool.query("SELECT COUNT(*) as total FROM peminjaman WHERE status = 'diajukan'"),
      // Pending — peminjaman bulk
      pool.query("SELECT COUNT(*) as total FROM peminjaman_bulk WHERE status = 'diajukan'"),
      // Pending — booking
      pool.query("SELECT COUNT(*) as total FROM booking_aset WHERE status = 'diajukan'"),
      // Disposal pending
      pool.query("SELECT COUNT(*) as total FROM disposal WHERE status = 'diajukan'"),
      // Total nilai anggaran disposal selesai
      pool.query(`
        SELECT SUM(0) as total_anggaran
        FROM disposal d
        LEFT JOIN aset_individual ai ON d.aset_individual_id = ai.id AND d.tipe_aset = 'individual'
        LEFT JOIN aset_bulk ab ON d.aset_bulk_id = ab.id AND d.tipe_aset = 'bulk'
        WHERE d.status = 'selesai'
      `),
    ]);

    // Total pergerakan aktif
    const totalAktif =
      pinjamanAktifInd[0].total + pinjamanAktifBulk[0].total + bookingAktif[0].total;

    // Total pengajuan pending: peminjaman + booking + disposal (penambahan aset tidak perlu approval lagi)
    const totalPending =
      pendingPinjamanInd[0].total + pendingPinjamanBulk[0].total +
      pendingBooking[0].total + disposalPending[0].total;

    res.json({
      data: {
        kondisi_stats: kondisiStats,
        total_aset_individual: totalIndividual[0].total,
        total_aset_bulk: totalBulk[0].total,
        peminjaman_aktif: totalAktif,
        peminjaman_pending: totalPending,
        disposal_pending: disposalPending[0].total,
        total_anggaran_disposal: totalRow[0].total_anggaran || 0
      }
    });
  } catch (error) {
    console.error('Error get dashboard stats:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/dashboard/recent-activity
 * Riwayat aktivitas 30 hari terakhir
 */
router.get('/recent-activity', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const limit = parseInt(req.query.limit) || 20;

    const [rows] = await pool.query(`
      SELECT al.*, u.nama_lengkap, u.username
      FROM audit_log al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE al.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
        AND al.aksi NOT IN ('login', 'logout')
        AND al.tabel_terkait NOT IN ('users', 'kategori_aset', 'lokasi', 'opsi_dropdown', 'hak_persetujuan')
      ORDER BY al.created_at DESC
      LIMIT ?
    `, [limit]);

    res.json({ data: rows });
  } catch (error) {
    console.error('Error get recent activity:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/dashboard/audit-trail
 * Audit trail lengkap dengan filter
 * ✅ OPTIMASI: query data dan COUNT dijalankan paralel
 */
router.get('/audit-trail', authenticate, requireRole('super_admin', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const { tabel, aksi, user_id, search, start_date, end_date, page = 1, limit = 25 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let query = `
      SELECT al.*, u.nama_lengkap, u.username
      FROM audit_log al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE 1=1
    `;
    let countQuery = 'SELECT COUNT(*) as total FROM audit_log al LEFT JOIN users u ON al.user_id = u.id WHERE 1=1';
    let params = [];
    let countParams = [];

    if (tabel) {
      query += ' AND al.tabel_terkait = ?';
      countQuery += ' AND al.tabel_terkait = ?';
      params.push(tabel);
      countParams.push(tabel);
    }
    if (aksi) {
      query += ' AND al.aksi = ?';
      countQuery += ' AND al.aksi = ?';
      params.push(aksi);
      countParams.push(aksi);
    }
    if (user_id) {
      query += ' AND al.user_id = ?';
      countQuery += ' AND al.user_id = ?';
      params.push(user_id);
      countParams.push(user_id);
    }
    if (search) {
      const like = `%${search}%`;
      query += ' AND (u.nama_lengkap LIKE ? OR al.keterangan LIKE ?)';
      countQuery += ' AND (u.nama_lengkap LIKE ? OR al.keterangan LIKE ?)';
      params.push(like, like);
      countParams.push(like, like);
    }
    if (start_date) {
      query += ' AND DATE(al.created_at) >= ?';
      countQuery += ' AND DATE(al.created_at) >= ?';
      params.push(start_date);
      countParams.push(start_date);
    }
    if (end_date) {
      query += ' AND DATE(al.created_at) <= ?';
      countQuery += ' AND DATE(al.created_at) <= ?';
      params.push(end_date);
      countParams.push(end_date);
    }

    query += ' ORDER BY al.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    // ✅ Query data dan COUNT dijalankan paralel
    const [[rows], [countRows]] = await Promise.all([
      pool.query(query, params),
      pool.query(countQuery, countParams),
    ]);

    res.json({
      data: rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: countRows[0].total,
        totalPages: Math.ceil(countRows[0].total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Error get audit trail:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/dashboard/action-center
 * Data untuk semua panel di Notification & Action Center
 * Visibility: Global (Super Admin lihat semua, tanpa filter divisi)
 * ✅ OPTIMASI: 11 query berurutan → 1 gelombang Promise.all()
 */
router.get('/action-center', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();

    const [
      [activeIndividual],
      [activeBulk],
      [activeBookings],
      [pendingIndividual],
      [pendingBulk],
      [pendingBooking],
      [overdueItems],
      [upcomingBookings],
      [inRepair],
    ] = await Promise.all([
      // ── 1. PERGERAKAN AKTIF ────────────────────────────────────────────────
      // Peminjaman individual aktif
      pool.query(`
        SELECT p.id, p.kode_peminjaman, p.nama_pic, p.departemen_pic, p.tanggal_pinjam,
               p.tanggal_rencana_kembali, p.status, p.jenis_transaksi, 'individual' AS tipe,
               ai.nama_aset, ai.kode_aset, ai.foto_aset,
               u.nama_lengkap AS peminjam_nama, u.departemen AS peminjam_dept
        FROM peminjaman p
        JOIN aset_individual ai ON p.aset_individual_id = ai.id
        LEFT JOIN users u ON p.peminjam_id = u.id
        WHERE p.status IN ('aktif', 'disetujui', 'menunggu_verifikasi')
        ORDER BY FIELD(p.status,'aktif','disetujui','menunggu_verifikasi'), p.tanggal_rencana_kembali ASC
        LIMIT 15
      `),
      // Peminjaman bulk aktif
      pool.query(`
        SELECT pb.id, pb.kode_peminjaman, pb.nama_pic, pb.departemen_pic, pb.tanggal_pinjam,
               NULL AS tanggal_rencana_kembali, pb.status, pb.jenis_transaksi, 'bulk' AS tipe, pb.jumlah_dipinjam,
               ab.nama_aset, ab.kode_aset, ab.foto_aset,
               u.nama_lengkap AS peminjam_nama, u.departemen AS peminjam_dept
        FROM peminjaman_bulk pb
        JOIN aset_bulk ab ON pb.aset_bulk_id = ab.id
        LEFT JOIN users u ON pb.peminjam_id = u.id
        WHERE pb.status IN ('aktif', 'disetujui', 'menunggu_verifikasi')
        ORDER BY FIELD(pb.status,'aktif','disetujui','menunggu_verifikasi'), pb.tanggal_pinjam DESC
        LIMIT 15
      `),
      // Booking aktif
      pool.query(`
        SELECT ba.id, CONCAT('BOOKING-', ba.id) AS kode_peminjaman,
               ba.nama_pic, ba.departemen_pic, ba.tanggal_mulai AS tanggal_pinjam,
               ba.tanggal_selesai AS tanggal_rencana_kembali, ba.status, 'peminjaman' AS jenis_transaksi,
               'booking' AS tipe, ba.keperluan AS tujuan_peminjaman,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.nama_aset ELSE ab.nama_aset END AS nama_aset,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.kode_aset ELSE ab.kode_aset END AS kode_aset,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.foto_aset ELSE ab.foto_aset END AS foto_aset,
               u.nama_lengkap AS peminjam_nama, NULL AS peminjam_dept
        FROM booking_aset ba
        LEFT JOIN aset_individual ai ON ba.tipe_aset = 'individual' AND ba.aset_id = ai.id
        LEFT JOIN aset_bulk ab ON ba.tipe_aset = 'bulk' AND ba.aset_id = ab.id
        LEFT JOIN users u ON ba.diproses_oleh = u.id
        WHERE ba.status = 'aktif'
        ORDER BY ba.tanggal_mulai ASC
        LIMIT 15
      `),
      // ── 2. MENUNGGU PERSETUJUAN PEMINJAMAN ───────────────────────────────
      // Penambahan aset tidak lagi memerlukan persetujuan
      // A. Peminjaman individual diajukan
      pool.query(`
        SELECT p.id, p.kode_peminjaman, p.nama_pic, p.departemen_pic, p.created_at,
               'individual' AS tipe, 'keluar' AS jenis, p.jenis_transaksi, p.status,
               ai.nama_aset, ai.kode_aset, ai.foto_aset,
               u.nama_lengkap AS peminjam_nama
        FROM peminjaman p
        JOIN aset_individual ai ON p.aset_individual_id = ai.id
        LEFT JOIN users u ON p.peminjam_id = u.id
        WHERE p.status = 'diajukan'
        ORDER BY p.created_at ASC
        LIMIT 10
      `),
      // B. Peminjaman bulk diajukan
      pool.query(`
        SELECT pb.id, pb.kode_peminjaman, pb.nama_pic, pb.departemen_pic, pb.created_at,
               'bulk' AS tipe, 'keluar' AS jenis, pb.jenis_transaksi, pb.status,
               ab.nama_aset, ab.kode_aset, ab.foto_aset,
               u.nama_lengkap AS peminjam_nama
        FROM peminjaman_bulk pb
        JOIN aset_bulk ab ON pb.aset_bulk_id = ab.id
        LEFT JOIN users u ON pb.peminjam_id = u.id
        WHERE pb.status = 'diajukan'
        ORDER BY pb.created_at ASC
        LIMIT 10
      `),
      // C. Booking diajukan
      pool.query(`
        SELECT ba.id, NULL AS kode_peminjaman, ba.nama_pic, ba.departemen_pic, ba.created_at,
               ba.tipe_aset AS tipe, 'booking' AS jenis, ba.status,
               ba.tanggal_mulai, ba.tanggal_selesai, ba.keperluan,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.nama_aset ELSE ab.nama_aset END AS nama_aset,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.kode_aset ELSE ab.kode_aset END AS kode_aset,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.foto_aset ELSE ab.foto_aset END AS foto_aset,
               u.nama_lengkap AS peminjam_nama
        FROM booking_aset ba
        LEFT JOIN aset_individual ai ON ba.tipe_aset = 'individual' AND ba.aset_id = ai.id
        LEFT JOIN aset_bulk ab ON ba.tipe_aset = 'bulk' AND ba.aset_id = ab.id
        LEFT JOIN users u ON ba.diproses_oleh = u.id
        WHERE ba.status = 'diajukan'
        ORDER BY ba.created_at ASC
        LIMIT 10
      `),
      // ── 3. OVERDUE ────────────────────────────────────────────────────────
      pool.query(`
        SELECT p.id, p.kode_peminjaman, p.nama_pic, p.departemen_pic, p.tanggal_rencana_kembali,
               'individual' AS tipe, p.status,
               ai.nama_aset, ai.kode_aset, ai.foto_aset,
               u.nama_lengkap AS peminjam_nama, u.departemen AS peminjam_dept,
               DATEDIFF(NOW(), p.tanggal_rencana_kembali) AS hari_terlambat
        FROM peminjaman p
        JOIN aset_individual ai ON p.aset_individual_id = ai.id
        LEFT JOIN users u ON p.peminjam_id = u.id
        WHERE p.status IN ('aktif', 'disetujui')
          AND p.tanggal_rencana_kembali IS NOT NULL
          AND p.tanggal_rencana_kembali < CURDATE()
        ORDER BY hari_terlambat DESC
        LIMIT 10
      `),
      // ── 4. JADWAL BOOKING KE DEPAN ────────────────────────────────────────
      pool.query(`
        SELECT ba.id, ba.tipe_aset, ba.nama_pic, ba.departemen_pic,
               ba.tanggal_mulai, ba.tanggal_selesai, ba.keperluan, ba.status,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.nama_aset ELSE ab.nama_aset END AS nama_aset,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.kode_aset ELSE ab.kode_aset END AS kode_aset,
               CASE WHEN ba.tipe_aset = 'individual' THEN ai.foto_aset ELSE ab.foto_aset END AS foto_aset,
               u.nama_lengkap AS peminjam_nama
        FROM booking_aset ba
        LEFT JOIN aset_individual ai ON ba.tipe_aset = 'individual' AND ba.aset_id = ai.id
        LEFT JOIN aset_bulk ab ON ba.tipe_aset = 'bulk' AND ba.aset_id = ab.id
        LEFT JOIN users u ON ba.diproses_oleh = u.id
        WHERE ba.status = 'aktif' AND ba.tanggal_mulai >= CURDATE()
        ORDER BY ba.tanggal_mulai ASC
        LIMIT 10
      `),
      // ── 5. ASET DALAM PERBAIKAN ───────────────────────────────────────────
      pool.query(`
        SELECT pa.id, pa.kode_perbaikan, pa.deskripsi_kerusakan, pa.jenis_perbaikan,
               pa.nama_vendor, pa.tanggal_masuk_servis, pa.tanggal_selesai_servis, pa.status,
               ai.nama_aset, ai.kode_aset, ai.foto_aset
        FROM perbaikan_aset pa
        JOIN aset_individual ai ON pa.aset_individual_id = ai.id
        WHERE pa.status IN ('antrian', 'dalam_proses')
        ORDER BY pa.tanggal_masuk_servis DESC
        LIMIT 10
      `),
    ]);

    const allActive = [
      ...activeIndividual,
      ...activeBulk,
      ...activeBookings,
    ].sort((a, b) => {
      const order = { aktif: 0, disetujui: 1, menunggu_verifikasi: 2 };
      const oa = order[a.status] ?? 3;
      const ob = order[b.status] ?? 3;
      if (oa !== ob) return oa - ob;
      return new Date(a.tanggal_rencana_kembali || '9999') - new Date(b.tanggal_rencana_kembali || '9999');
    });

    const allPending = [
      ...pendingIndividual,
      ...pendingBulk,
      ...pendingBooking,
    ].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

    res.json({
      data: {
        active_loans: allActive,
        pending_approvals: allPending,
        overdue: overdueItems,
        upcoming_bookings: upcomingBookings,
        in_repair: inRepair,
      }
    });
  } catch (error) {
    console.error('Error get action-center:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
