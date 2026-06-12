const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { getDivisiFilter } = require('../utils/queryHelper');

const router = express.Router();

// =============================================
// GET /api/reports/stock
// Laporan stok real-time dari view v_stok_aset_bulk.
//
// Query params (semua opsional):
//   tipe_tracking  : 'kuantitas' | 'unit'
//   lokasi_id      : number
//   kategori_id    : number
//   stok_kritis    : 'true' — tampilkan hanya stok_tersedia_realtime <= 0
//   q              : string — pencarian nama/kode aset
//   page           : number (default: 1)
//   limit          : number (default: 50, max: 200)
// =============================================
router.get('/stock', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const {
      tipe_tracking,
      lokasi_id,
      kategori_id,
      stok_kritis,
      q,
      page  = 1,
      limit = 50
    } = req.query;

    const safePage  = Math.max(1, parseInt(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, parseInt(limit) || 50));
    const offset    = (safePage - 1) * safeLimit;

    const conditions = [];
    const params     = [];

    if (tipe_tracking) {
      conditions.push('v.tipe_tracking = ?');
      params.push(tipe_tracking);
    }
    if (lokasi_id) {
      conditions.push('v.lokasi_gudang_id = ?');
      params.push(parseInt(lokasi_id));
    }
    if (kategori_id) {
      conditions.push('v.satuan_id = ?');  // kategori_id tidak ada di view, filter via satuan
      params.push(parseInt(kategori_id));
    }
    if (stok_kritis === 'true') {
      // Stok kritis: tidak ada stok tersedia atau semua dipinjam
      conditions.push('v.stok_tersedia_realtime <= 0');
    }
    if (q) {
      conditions.push('(v.kode_aset LIKE ? OR v.nama_aset LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    // Pembatasan divisi untuk admin_gudang / operator
    if (req.user.role_kode !== 'super_admin' && req.user.divisi_id) {
      conditions.push('v.divisi_id = ?');
      params.push(req.user.divisi_id);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : 'WHERE 1=1';

    // Query data dari view
    const [rows] = await pool.query(
      `SELECT
         v.id,
         v.kode_aset,
         v.nama_aset,
         v.tipe_tracking,
         v.total_stok,
         v.stok_tersedia_realtime  AS stok_tersedia,
         v.stok_dipinjam_aktif,
         v.unit_terdaftar,
         v.unit_utuh,
         v.unit_parsial,
         v.unit_kosong,
         v.unit_tersedia,
         od_s.nilai                AS satuan,
         l.nama_lokasi             AS lokasi
       FROM v_stok_aset_bulk v
       LEFT JOIN opsi_dropdown od_s ON od_s.id = v.satuan_id
       LEFT JOIN lokasi l           ON l.id     = v.lokasi_gudang_id
       ${whereClause}
       ORDER BY v.nama_aset ASC
       LIMIT ? OFFSET ?`,
      [...params, safeLimit, offset]
    );

    // Query total untuk paginasi (tanpa LIMIT/OFFSET)
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM v_stok_aset_bulk v ${whereClause}`,
      params
    );

    // Ringkasan stok keseluruhan
    const [[summary]] = await pool.query(
      `SELECT
         COUNT(*)                              AS total_aset,
         SUM(v.total_stok)                     AS total_stok_keseluruhan,
         SUM(v.stok_dipinjam_aktif)            AS total_dipinjam,
         SUM(CASE WHEN v.stok_tersedia_realtime <= 0 THEN 1 ELSE 0 END) AS jumlah_stok_habis
       FROM v_stok_aset_bulk v ${whereClause}`,
      params
    );

    return res.json({
      data: rows,
      summary: {
        total_aset: summary.total_aset,
        total_stok_keseluruhan: summary.total_stok_keseluruhan,
        total_dipinjam: summary.total_dipinjam,
        jumlah_stok_habis: summary.jumlah_stok_habis
      },
      pagination: {
        page: safePage,
        limit: safeLimit,
        total: parseInt(total),
        total_pages: Math.ceil(parseInt(total) / safeLimit)
      }
    });

  } catch (err) {
    console.error('[GET /api/reports/stock] Error:', err.message);
    return res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// GET /api/reports/loans
// Laporan gabungan peminjaman individual + bulk
// dari view v_laporan_peminjaman.
//
// Query params (semua opsional):
//   tipe_aset      : 'individual' | 'bulk'
//   status         : 'aktif' | 'selesai' | 'kembali_sebagian' | dll
//   peminjam_id    : number
//   dari_tanggal   : YYYY-MM-DD
//   sampai_tanggal : YYYY-MM-DD
//   jenis_transaksi: 'peminjaman' | 'pemasangan'
//   q              : string — cari kode peminjaman atau nama aset
//   page, limit
// =============================================
router.get('/loans', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const {
      tipe_aset,
      status,
      peminjam_id,
      dari_tanggal,
      sampai_tanggal,
      jenis_transaksi,
      q,
      page  = 1,
      limit = 50
    } = req.query;

    const safePage  = Math.max(1, parseInt(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, parseInt(limit) || 50));
    const offset    = (safePage - 1) * safeLimit;

    const conditions = [];
    const params     = [];

    if (tipe_aset)        { conditions.push('v.tipe_aset = ?');           params.push(tipe_aset); }
    if (status)           { conditions.push('v.status = ?');              params.push(status); }
    if (peminjam_id)      { conditions.push('v.peminjam_id = ?');         params.push(parseInt(peminjam_id)); }
    if (dari_tanggal)     { conditions.push('v.tanggal_pinjam >= ?');     params.push(dari_tanggal); }
    if (sampai_tanggal)   { conditions.push('v.tanggal_pinjam <= ?');     params.push(sampai_tanggal); }
    if (jenis_transaksi)  { conditions.push('v.jenis_transaksi = ?');     params.push(jenis_transaksi); }
    if (q)                {
      conditions.push('(v.kode_aset LIKE ? OR v.kode_peminjaman LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    // Operator hanya boleh lihat peminjaman sendiri
    if (req.user.role_kode === 'operator') {
      conditions.push('v.peminjam_id = ?');
      params.push(req.user.id);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const [rows] = await pool.query(
      `SELECT *
       FROM v_laporan_peminjaman v
       ${whereClause}
       ORDER BY v.tanggal_pinjam DESC
       LIMIT ? OFFSET ?`,
      [...params, safeLimit, offset]
    );

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM v_laporan_peminjaman v ${whereClause}`,
      params
    );

    // Ringkasan per status
    const [byStatus] = await pool.query(
      `SELECT v.status, COUNT(*) AS jumlah
       FROM v_laporan_peminjaman v
       ${whereClause}
       GROUP BY v.status
       ORDER BY jumlah DESC`,
      params
    );

    return res.json({
      data: rows,
      summary: {
        per_status: byStatus
      },
      pagination: {
        page: safePage,
        limit: safeLimit,
        total: parseInt(total),
        total_pages: Math.ceil(parseInt(total) / safeLimit)
      }
    });

  } catch (err) {
    console.error('[GET /api/reports/loans] Error:', err.message);
    return res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// GET /api/reports/overdue
// Peminjaman yang sudah jatuh tempo dan belum dikembalikan
// =============================================
router.get('/overdue', authenticate, requireRole('super_admin', 'admin_gudang', 'supervisor', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();

    const [rows] = await pool.query(`
      SELECT
        v.*,
        DATEDIFF(NOW(), v.tanggal_rencana_kembali) AS hari_terlambat
      FROM v_laporan_peminjaman v
      WHERE v.status IN ('aktif', 'kembali_sebagian')
        AND v.tanggal_rencana_kembali IS NOT NULL
        AND v.tanggal_rencana_kembali < CURDATE()
      ORDER BY hari_terlambat DESC
    `);

    return res.json({
      data: rows,
      summary: {
        total_terlambat: rows.length,
        max_hari_terlambat: rows.length > 0 ? rows[0].hari_terlambat : 0
      }
    });
  } catch (err) {
    console.error('[GET /api/reports/overdue] Error:', err.message);
    return res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
