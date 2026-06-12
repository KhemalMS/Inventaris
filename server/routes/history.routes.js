const express = require('express');
const { getPool } = require('../database/db');
const { authenticate } = require('../middleware/auth');
const { getDivisiFilter } = require('../utils/queryHelper');
const { autoExpireBookings } = require('../utils/bookingExpiry');

const router = express.Router();

/**
 * GET /api/history
 * Riwayat lengkap pergerakan aset (barang masuk + barang keluar) untuk laporan.
 * Query params:
 *   - jenis: 'masuk' | 'keluar' | '' (semua)
 *   - status: string
 *   - tanggal_mulai: YYYY-MM-DD
 *   - tanggal_selesai: YYYY-MM-DD
 *   - search: string
 *   - page, limit
 */
router.get('/', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const { jenis, status, tanggal_mulai, tanggal_selesai, search, page = 1, limit = 50 } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const offset = (pageNum - 1) * limitNum;

    // ── Bangun query helpers ────────────────────────────────────────────────
    const filterInd = getDivisiFilter(req.user, 'ai.divisi_id');
    const filterBulk = getDivisiFilter(req.user, 'ab.divisi_id');
    const filterKeluar = getDivisiFilter(req.user, "IF(b.tipe_aset='individual', ai.divisi_id, ab.divisi_id)");

    const buildMasukIndParams = () => {
      let q = `SELECT 'masuk' as jenis_transaksi,'individual' as tipe_aset,ai.id as record_id,
          ai.nama_aset as nama,ai.kode_aset,ai.serial_number,ai.status_persetujuan as status,
          ai.created_at as tanggal,ai.tanggal_masuk,uc.nama_lengkap as dibuat_oleh,
          us.nama_lengkap as diproses_oleh,ai.catatan_penolakan as catatan,
          ka.nama_kategori,l.nama_lokasi,NULL as jumlah,NULL as satuan
        FROM aset_individual ai
        LEFT JOIN users uc ON ai.created_by = uc.id
        LEFT JOIN users us ON ai.disetujui_oleh = us.id
        LEFT JOIN kategori_aset ka ON ai.kategori_id = ka.id
        LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
        WHERE ai.is_deleted = 0`;
      const p = [];
      if (status) { q += ' AND ai.status_persetujuan = ?'; p.push(status); }
      if (tanggal_mulai) { q += ' AND DATE(ai.created_at) >= ?'; p.push(tanggal_mulai); }
      if (tanggal_selesai) { q += ' AND DATE(ai.created_at) <= ?'; p.push(tanggal_selesai); }
      if (search) { q += ' AND (ai.nama_aset LIKE ? OR ai.kode_aset LIKE ?)'; p.push(`%${search}%`, `%${search}%`); }
      if (filterInd.filterString) {
        q += filterInd.filterString;
        p.push(...filterInd.filterParams);
      }
      return { q, p };
    };

    const buildMasukBulkParams = () => {
      let q = `SELECT 'masuk' as jenis_transaksi,'bulk' as tipe_aset,ab.id as record_id,
          ab.nama_aset as nama,ab.kode_aset,NULL as serial_number,ab.status_persetujuan as status,
          ab.created_at as tanggal,ab.tanggal_masuk,uc.nama_lengkap as dibuat_oleh,
          us.nama_lengkap as diproses_oleh,ab.catatan_penolakan as catatan,
          ka.nama_kategori,l.nama_lokasi,ab.total_stok as jumlah,od.nilai as satuan
        FROM aset_bulk ab
        LEFT JOIN users uc ON ab.created_by = uc.id
        LEFT JOIN users us ON ab.disetujui_oleh = us.id
        LEFT JOIN kategori_aset ka ON ab.kategori_id = ka.id
        LEFT JOIN lokasi l ON ab.lokasi_gudang_id = l.id
        LEFT JOIN opsi_dropdown od ON ab.satuan_id = od.id
        WHERE ab.is_deleted = 0`;
      const p = [];
      if (status) { q += ' AND ab.status_persetujuan = ?'; p.push(status); }
      if (tanggal_mulai) { q += ' AND DATE(ab.created_at) >= ?'; p.push(tanggal_mulai); }
      if (tanggal_selesai) { q += ' AND DATE(ab.created_at) <= ?'; p.push(tanggal_selesai); }
      if (search) { q += ' AND (ab.nama_aset LIKE ? OR ab.kode_aset LIKE ?)'; p.push(`%${search}%`, `%${search}%`); }
      if (filterBulk.filterString) {
        q += filterBulk.filterString;
        p.push(...filterBulk.filterParams);
      }
      return { q, p };
    };

    const buildKeluarParams = () => {
      let q = `SELECT 'keluar' as jenis_transaksi,b.tipe_aset,b.id as record_id,
          IF(b.tipe_aset='individual',ai.nama_aset,ab.nama_aset) as nama,
          IF(b.tipe_aset='individual',ai.kode_aset,ab.kode_aset) as kode_aset,
          IF(b.tipe_aset='individual',ai.serial_number,NULL) as serial_number,
          b.status,b.created_at as tanggal,b.tanggal_mulai as tanggal_masuk,
          b.nama_pic as dibuat_oleh,uproses.nama_lengkap as diproses_oleh,
          b.keperluan as catatan,
          IF(b.tipe_aset='individual',ka.nama_kategori,kab.nama_kategori) as nama_kategori,
          NULL as lokasi_nama,b.jumlah_bulk as jumlah,
          IF(b.tipe_aset='bulk',od.nilai,NULL) as satuan
        FROM booking_aset b
        LEFT JOIN aset_individual ai ON b.tipe_aset='individual' AND b.aset_id=ai.id
        LEFT JOIN aset_bulk ab ON b.tipe_aset='bulk' AND b.aset_id=ab.id
        LEFT JOIN kategori_aset ka ON ai.kategori_id=ka.id
        LEFT JOIN kategori_aset kab ON ab.kategori_id=kab.id
        LEFT JOIN opsi_dropdown od ON ab.satuan_id=od.id
        LEFT JOIN users uproses ON b.diproses_oleh=uproses.id
        WHERE 1=1`;
      const p = [];
      if (status) { q += ' AND b.status = ?'; p.push(status); }
      if (tanggal_mulai) { q += ' AND DATE(b.created_at) >= ?'; p.push(tanggal_mulai); }
      if (tanggal_selesai) { q += ' AND DATE(b.created_at) <= ?'; p.push(tanggal_selesai); }
      if (search) {
        q += ' AND (ai.nama_aset LIKE ? OR ai.kode_aset LIKE ? OR ab.nama_aset LIKE ? OR ab.kode_aset LIKE ? OR b.nama_pic LIKE ?)';
        p.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
      }
      if (filterKeluar.filterString) {
        q += filterKeluar.filterString;
        p.push(...filterKeluar.filterParams);
      }
      return { q, p };
    };

    // ── Jalankan query data + summary secara PARALEL ────────────────────────
    const queries = [];

    const masukInd = !jenis || jenis === 'masuk' ? buildMasukIndParams() : null;
    const masukBulk = !jenis || jenis === 'masuk' ? buildMasukBulkParams() : null;
    const keluar = !jenis || jenis === 'keluar' ? buildKeluarParams() : null;

    queries.push(masukInd   ? pool.query(masukInd.q, masukInd.p)   : Promise.resolve([[]]));
    queries.push(masukBulk  ? pool.query(masukBulk.q, masukBulk.p) : Promise.resolve([[]]));
    queries.push(keluar     ? pool.query(keluar.q, keluar.p)        : Promise.resolve([[]]));

    // Summary queries juga dijalankan paralel
    queries.push(pool.query(`SELECT status_persetujuan as s, COUNT(*) as c FROM aset_individual WHERE is_deleted=0 GROUP BY status_persetujuan`));
    queries.push(pool.query(`SELECT status_persetujuan as s, COUNT(*) as c FROM aset_bulk WHERE is_deleted=0 GROUP BY status_persetujuan`));
    queries.push(pool.query(`SELECT status as s, COUNT(*) as c FROM booking_aset GROUP BY status`));

    const [[r1], [r2], [r3], [statMasukInd], [statMasukBulk], [statKeluar]] = await Promise.all(queries);

    // ── Gabungkan, sort, paginate ───────────────────────────────────────────
    const rows = [...r1, ...r2, ...r3];
    rows.sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
    const total = rows.length;
    const paginated = rows.slice(offset, offset + limitNum);

    // ── Hitung summary ──────────────────────────────────────────────────────
    const summary = { total_masuk: 0, total_keluar: 0, pending: 0, disetujui: 0, ditolak: 0 };
    const pendingSet  = new Set(['pending', 'diajukan']);
    const approvedSet = new Set(['disetujui', 'aktif', 'selesai', 'dikembalikan']);

    statMasukInd.forEach(({ s, c }) => {
      summary.total_masuk += c;
      if (pendingSet.has(s)) summary.pending += c;
      else if (approvedSet.has(s)) summary.disetujui += c;
      else if (s === 'ditolak') summary.ditolak += c;
    });
    statMasukBulk.forEach(({ s, c }) => {
      summary.total_masuk += c;
      if (pendingSet.has(s)) summary.pending += c;
      else if (approvedSet.has(s)) summary.disetujui += c;
      else if (s === 'ditolak') summary.ditolak += c;
    });
    statKeluar.forEach(({ s, c }) => {
      summary.total_keluar += c;
      if (pendingSet.has(s)) summary.pending += c;
      else if (approvedSet.has(s)) summary.disetujui += c;
      else if (s === 'ditolak') summary.ditolak += c;
    });

    res.json({
      data: paginated,
      summary,
      pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) }
    });
  } catch (error) {
    console.error('Error get history:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/history/pending
 * Khusus: daftar semua item yang menunggu persetujuan (barang masuk dan keluar).
 */
router.get('/pending', authenticate, async (req, res) => {
  try {
    // Auto-expire pengajuan kadaluarsa sebelum mengembalikan daftar persetujuan
    await autoExpireBookings();

    const pool = getPool();
    const role = req.user.role_kode;
    const isGlobalView = ['super_admin', 'manajemen'].includes(role);
    const isAdminOrSupervisor = isGlobalView || role === 'admin_gudang';
    const userDivisi = req.user.divisi_id;

    const result = [];

    if (isAdminOrSupervisor) {
      // ── BARANG MASUK ──
      let qMasukInd = `
        SELECT 'masuk' as jenis, 'individual' as tipe, ai.id, ai.nama_aset as nama, ai.kode_aset,
               ai.created_at, uc.nama_lengkap as dibuat_oleh, ka.nama_kategori,
               ai.status_persetujuan as status, ai.tanggal_masuk, l.nama_lokasi
        FROM aset_individual ai
        LEFT JOIN users uc ON ai.created_by = uc.id
        LEFT JOIN kategori_aset ka ON ai.kategori_id = ka.id
        LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
        WHERE ai.status_persetujuan = 'pending' AND ai.is_deleted = 0
      `;
      let qMasukBulk = `
        SELECT 'masuk' as jenis, 'bulk' as tipe, ab.id, ab.nama_aset as nama, ab.kode_aset,
               ab.created_at, uc.nama_lengkap as dibuat_oleh, ka.nama_kategori,
               ab.status_persetujuan as status, ab.tanggal_masuk, ab.total_stok as jumlah,
               od.nilai as satuan, l.nama_lokasi
        FROM aset_bulk ab
        LEFT JOIN users uc ON ab.created_by = uc.id
        LEFT JOIN kategori_aset ka ON ab.kategori_id = ka.id
        LEFT JOIN opsi_dropdown od ON ab.satuan_id = od.id
        LEFT JOIN lokasi l ON ab.lokasi_gudang_id = l.id
        WHERE ab.status_persetujuan = 'pending' AND ab.is_deleted = 0
      `;
      
      let pMasukInd = [];
      let pMasukBulk = [];

      if (!isGlobalView && userDivisi) {
        qMasukInd += ' AND ai.divisi_id = ?';
        qMasukBulk += ' AND ab.divisi_id = ?';
        pMasukInd.push(userDivisi);
        pMasukBulk.push(userDivisi);
      }

      qMasukInd += ' ORDER BY ai.created_at DESC';
      qMasukBulk += ' ORDER BY ab.created_at DESC';

      const [r1] = await pool.query(qMasukInd, pMasukInd);
      const [r2] = await pool.query(qMasukBulk, pMasukBulk);
      result.push(...r1, ...r2);

      // ── BARANG KELUAR: booking_aset ──
      let qKeluar = `
        SELECT 'keluar' as jenis, b.tipe_aset as tipe, b.id, 
               IF(b.tipe_aset = 'individual', ai.nama_aset, ab.nama_aset) as nama, 
               IF(b.tipe_aset = 'individual', ai.kode_aset, ab.kode_aset) as kode_aset,
               b.created_at, b.nama_pic as dibuat_oleh, 
               IF(b.tipe_aset = 'individual', ka_i.nama_kategori, ka_b.nama_kategori) as nama_kategori,
               b.status, 'keluar' as jenis_transaksi, b.keperluan as tujuan_peminjaman, 
               IF(b.tipe_aset = 'individual', l_i.nama_lokasi, l_b.nama_lokasi) as nama_lokasi,
               b.jumlah_bulk as jumlah, IF(b.tipe_aset = 'bulk', od.nilai, NULL) as satuan
        FROM booking_aset b
        LEFT JOIN aset_individual ai ON b.tipe_aset = 'individual' AND b.aset_id = ai.id
        LEFT JOIN aset_bulk ab ON b.tipe_aset = 'bulk' AND b.aset_id = ab.id
        LEFT JOIN kategori_aset ka_i ON ai.kategori_id = ka_i.id
        LEFT JOIN kategori_aset ka_b ON ab.kategori_id = ka_b.id
        LEFT JOIN lokasi l_i ON ai.lokasi_gudang_id = l_i.id
        LEFT JOIN lokasi l_b ON ab.lokasi_gudang_id = l_b.id
        LEFT JOIN opsi_dropdown od ON ab.satuan_id = od.id
        WHERE b.status = 'diajukan'
      `;
      let pKeluar = [];

      const filter = getDivisiFilter(req.user, "IF(b.tipe_aset='individual', ai.divisi_id, ab.divisi_id)");
      if (filter.filterString) {
        qKeluar += filter.filterString;
        pKeluar.push(...filter.filterParams);
      }

      qKeluar += ' ORDER BY created_at DESC';

      const [r3] = await pool.query(qKeluar, pKeluar);
      result.push(...r3.map(r => ({ ...r, source_table: 'booking_aset' })));

      // ── BARANG KELUAR: peminjaman individual (status = 'diajukan') ──
      let qPinjamInd = `
        SELECT 'keluar' as jenis, 'individual' as tipe, p.id,
               ai.nama_aset as nama, ai.kode_aset,
               p.created_at, u.nama_lengkap as dibuat_oleh, ka.nama_kategori,
               p.status, p.jenis_transaksi, p.tujuan_peminjaman,
               l.nama_lokasi, p.nama_pic, p.departemen_pic
        FROM peminjaman p
        JOIN aset_individual ai ON p.aset_individual_id = ai.id
        LEFT JOIN users u ON p.peminjam_id = u.id
        LEFT JOIN kategori_aset ka ON ai.kategori_id = ka.id
        LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
        WHERE p.status = 'diajukan'
      `;
      let pPinjamInd = [];
      if (!isGlobalView && userDivisi) {
        qPinjamInd += ' AND ai.divisi_id = ?';
        pPinjamInd.push(userDivisi);
      }
      qPinjamInd += ' ORDER BY p.created_at DESC';
      const [r4] = await pool.query(qPinjamInd, pPinjamInd);
      result.push(...r4.map(r => ({ ...r, source_table: 'peminjaman' })));

      // ── BARANG KELUAR: peminjaman_bulk (status = 'diajukan') ──
      let qPinjamBulk = `
        SELECT 'keluar' as jenis, 'bulk' as tipe, pb.id,
               ab.nama_aset as nama, ab.kode_aset,
               pb.created_at, u.nama_lengkap as dibuat_oleh, ka.nama_kategori,
               pb.status, pb.jenis_transaksi, pb.tujuan_peminjaman,
               l.nama_lokasi, pb.nama_pic, pb.departemen_pic, pb.jumlah_dipinjam as jumlah,
               od.nilai as satuan
        FROM peminjaman_bulk pb
        JOIN aset_bulk ab ON pb.aset_bulk_id = ab.id
        LEFT JOIN users u ON pb.peminjam_id = u.id
        LEFT JOIN kategori_aset ka ON ab.kategori_id = ka.id
        LEFT JOIN opsi_dropdown od ON ab.satuan_id = od.id
        LEFT JOIN lokasi l ON ab.lokasi_gudang_id = l.id
        WHERE pb.status = 'diajukan'
      `;
      let pPinjamBulk = [];
      if (!isGlobalView && userDivisi) {
        qPinjamBulk += ' AND ab.divisi_id = ?';
        pPinjamBulk.push(userDivisi);
      }
      qPinjamBulk += ' ORDER BY pb.created_at DESC';
      const [r5] = await pool.query(qPinjamBulk, pPinjamBulk);
      result.push(...r5.map(r => ({ ...r, source_table: 'peminjaman_bulk' })));

    }

    result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    res.json({ data: result, total: result.length });
  } catch (error) {
    console.error('Error get pending:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});


/**
 * GET /api/history/pending/detail
 * Mengambil data lengkap satu item pending berdasarkan jenis, tipe, dan id.
 * Query params: jenis (masuk|keluar), tipe (individual|bulk), id, source_table (opsional)
 */
router.get('/pending/detail', authenticate, async (req, res) => {
  try {
    const { jenis, tipe, id, source_table } = req.query;
    if (!jenis || !tipe || !id) {
      return res.status(400).json({ error: 'Parameter jenis, tipe, dan id wajib diisi.' });
    }
    const pool = getPool();
    let data = null;

    if (jenis === 'masuk' && tipe === 'individual') {
      const [rows] = await pool.query(`
        SELECT ai.*,
               ka.nama_kategori,
               od_asal.nilai   AS asal_usul_nama,
               od_kondisi.nilai AS kondisi_nama,
               od_kondisi.kode  AS kondisi_kode,
               l.nama_lokasi,
               d.nama           AS divisi_nama,
               uc.nama_lengkap  AS created_by_nama,
               uc.username      AS created_by_username,
               od_role.nilai    AS created_by_role
        FROM aset_individual ai
        JOIN kategori_aset ka     ON ai.kategori_id  = ka.id
        JOIN opsi_dropdown od_asal ON ai.asal_usul_id = od_asal.id
        JOIN opsi_dropdown od_kondisi ON ai.kondisi_id = od_kondisi.id
        LEFT JOIN lokasi l  ON ai.lokasi_gudang_id = l.id
        LEFT JOIN divisi d  ON ai.divisi_id = d.id
        LEFT JOIN users uc  ON ai.created_by = uc.id
        LEFT JOIN opsi_dropdown od_role ON uc.role_id = od_role.id
        WHERE ai.id = ? AND ai.is_deleted = 0
      `, [id]);
      data = rows[0] || null;

    } else if (jenis === 'masuk' && tipe === 'bulk') {
      const [rows] = await pool.query(`
        SELECT ab.*,
               ka.nama_kategori,
               od_asal.nilai    AS asal_usul_nama,
               od_satuan.nilai  AS satuan_nama,
               l.nama_lokasi,
               d.nama           AS divisi_nama,
               uc.nama_lengkap  AS created_by_nama,
               uc.username      AS created_by_username,
               od_role.nilai    AS created_by_role
        FROM aset_bulk ab
        JOIN kategori_aset ka     ON ab.kategori_id  = ka.id
        JOIN opsi_dropdown od_asal ON ab.asal_usul_id = od_asal.id
        JOIN opsi_dropdown od_satuan ON ab.satuan_id  = od_satuan.id
        LEFT JOIN lokasi l  ON ab.lokasi_gudang_id = l.id
        LEFT JOIN divisi d  ON ab.divisi_id = d.id
        LEFT JOIN users uc  ON ab.created_by = uc.id
        LEFT JOIN opsi_dropdown od_role ON uc.role_id = od_role.id
        WHERE ab.id = ? AND ab.is_deleted = 0
      `, [id]);
      data = rows[0] || null;

    } else if (jenis === 'keluar') {
      if (source_table === 'peminjaman') {
        const [rows] = await pool.query(`
          SELECT p.*, ai.nama_aset, ai.kode_aset, ka.nama_kategori, l.nama_lokasi
          FROM peminjaman p
          JOIN aset_individual ai ON p.aset_individual_id = ai.id
          LEFT JOIN kategori_aset ka ON ai.kategori_id = ka.id
          LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
          WHERE p.id = ?
        `, [id]);
        data = rows[0] || null;
      } else if (source_table === 'peminjaman_bulk') {
        const [rows] = await pool.query(`
          SELECT pb.*, ab.nama_aset, ab.kode_aset, ka.nama_kategori, od.nilai as satuan, l.nama_lokasi
          FROM peminjaman_bulk pb
          JOIN aset_bulk ab ON pb.aset_bulk_id = ab.id
          LEFT JOIN kategori_aset ka ON ab.kategori_id = ka.id
          LEFT JOIN opsi_dropdown od ON ab.satuan_id = od.id
          LEFT JOIN lokasi l ON ab.lokasi_gudang_id = l.id
          WHERE pb.id = ?
        `, [id]);
        data = rows[0] || null;
      } else {
        const [rows] = await pool.query(`
          SELECT b.*,
                 IF(b.tipe_aset = 'individual', ai.nama_aset, ab.nama_aset) AS nama_aset,
                 IF(b.tipe_aset = 'individual', ai.kode_aset, ab.kode_aset) AS kode_aset,
                 IF(b.tipe_aset = 'individual', ai.serial_number, NULL) AS serial_number,
                 IF(b.tipe_aset = 'individual', ai.foto_aset, ab.foto_aset) AS foto_aset,
                 IF(b.tipe_aset = 'individual', ai.spesifikasi, ab.spesifikasi) AS spesifikasi,
                 IF(b.tipe_aset = 'individual', ka_i.nama_kategori, ka_b.nama_kategori) AS nama_kategori,
                 od_kondisi.nilai AS kondisi_nama,
                 od_satuan.nilai AS satuan_nama,
                 IF(b.tipe_aset = 'individual', l_i.nama_lokasi, l_b.nama_lokasi) AS lokasi_gudang_nama,
                 uc_proses.nama_lengkap AS diproses_oleh_nama,
                 b.tanggal_mulai AS tanggal_pinjam,
                 b.tanggal_selesai AS tanggal_rencana_kembali,
                 b.keperluan AS tujuan_peminjaman,
                 b.jumlah_bulk AS jumlah_dipinjam,
                 'peminjaman' AS jenis_transaksi
          FROM booking_aset b
          LEFT JOIN aset_individual ai ON b.tipe_aset = 'individual' AND b.aset_id = ai.id
          LEFT JOIN aset_bulk ab ON b.tipe_aset = 'bulk' AND b.aset_id = ab.id
          LEFT JOIN kategori_aset ka_i ON ai.kategori_id = ka_i.id
          LEFT JOIN kategori_aset ka_b ON ab.kategori_id = ka_b.id
          LEFT JOIN opsi_dropdown od_kondisi ON ai.kondisi_id = od_kondisi.id
          LEFT JOIN opsi_dropdown od_satuan ON ab.satuan_id = od_satuan.id
          LEFT JOIN lokasi l_i ON ai.lokasi_gudang_id = l_i.id
          LEFT JOIN lokasi l_b ON ab.lokasi_gudang_id = l_b.id
          LEFT JOIN users uc_proses ON b.diproses_oleh = uc_proses.id
          WHERE b.id = ?
        `, [id]);
        data = rows[0] || null;
      }
    }

    if (!data) return res.status(404).json({ error: 'Data tidak ditemukan.' });
    res.json({ data });
  } catch (error) {
    console.error('Error get pending detail:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;

