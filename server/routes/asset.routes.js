const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');
const upload = require('../middleware/upload');
const XLSX = require('xlsx');
const multer = require('multer');
const crypto = require('crypto');
const uploadExcel = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const router = express.Router();

// =============================================
// ASET INDIVIDUAL
// =============================================

/** GET /api/assets/individual */
router.get('/individual', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const { kategori_id, kondisi_id, search, status_arsip, divisi_id: filterDivisi, page = 1, limit = 25 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const isDeletedFilter = status_arsip === '1' ? 1 : 0;
    const isSupervisor = ['manajemen', 'super_admin'].includes(req.user.role_kode);

    let query = `
      SELECT ai.*, ka.nama_kategori, ka.tipe_kondisi,
             od_asal.nilai as asal_usul_nama, od_kondisi.nilai as kondisi_nama, od_kondisi.kode as kondisi_kode,
             l.nama_lokasi, d.nama as divisi_nama, d.kode as divisi_kode, uc.nama_lengkap as created_by_nama
      FROM aset_individual ai
      JOIN kategori_aset ka ON ai.kategori_id = ka.id
      JOIN opsi_dropdown od_asal ON ai.asal_usul_id = od_asal.id
      JOIN opsi_dropdown od_kondisi ON ai.kondisi_id = od_kondisi.id
      LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
      LEFT JOIN divisi d ON ai.divisi_id = d.id
      LEFT JOIN users uc ON ai.created_by = uc.id
      WHERE ai.is_deleted = ?
    `;
    let countQuery = `SELECT COUNT(*) as total FROM aset_individual ai WHERE ai.is_deleted = ?`;

    let params = [isDeletedFilter];
    let countParams = [isDeletedFilter];

    // Filter divisi: non-supervisor hanya lihat divisinya sendiri (jika punya divisi_id)
    if (!isSupervisor && req.user.divisi_id) {
      query += ' AND ai.divisi_id = ?'; countQuery += ' AND ai.divisi_id = ?';
      params.push(req.user.divisi_id); countParams.push(req.user.divisi_id);
    } else if (isSupervisor && filterDivisi) {
      // Supervisor bisa filter manual lewat query param
      query += ' AND ai.divisi_id = ?'; countQuery += ' AND ai.divisi_id = ?';
      params.push(filterDivisi); countParams.push(filterDivisi);
    }

    if (kategori_id) { query += ' AND ai.kategori_id = ?'; countQuery += ' AND ai.kategori_id = ?'; params.push(kategori_id); countParams.push(kategori_id); }
    if (kondisi_id) { query += ' AND ai.kondisi_id = ?'; countQuery += ' AND ai.kondisi_id = ?'; params.push(kondisi_id); countParams.push(kondisi_id); }
    if (search) {
      query += ' AND (ai.kode_aset LIKE ? OR ai.nama_aset LIKE ? OR ai.serial_number LIKE ? OR ai.spesifikasi LIKE ?)';
      countQuery += ' AND (ai.kode_aset LIKE ? OR ai.nama_aset LIKE ? OR ai.serial_number LIKE ? OR ai.spesifikasi LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
      countParams.push(s, s, s, s);
    }


    query += ' ORDER BY ai.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    // ✅ OPTIMASI: query data & COUNT dijalankan paralel
    const [[rows], [countRows]] = await Promise.all([
      pool.query(query, params),
      pool.query(countQuery, countParams),
    ]);

    res.json({
      data: rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total: countRows[0].total, totalPages: Math.ceil(countRows[0].total / parseInt(limit)) }
    });
  } catch (error) {
    console.error('Error get assets:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server. ' + error.message });
  }
});


/** GET /api/assets/individual/:id */
router.get('/individual/:id', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(`
      SELECT ai.*, ka.nama_kategori,
             od_asal.nilai as asal_usul_nama, od_kondisi.nilai as kondisi_nama, od_kondisi.kode as kondisi_kode,
             l.nama_lokasi, od_satuan.nilai as satuan_nama, uc.nama_lengkap as created_by_nama
      FROM aset_individual ai
      JOIN kategori_aset ka ON ai.kategori_id = ka.id
      JOIN opsi_dropdown od_asal ON ai.asal_usul_id = od_asal.id
      JOIN opsi_dropdown od_kondisi ON ai.kondisi_id = od_kondisi.id
      JOIN opsi_dropdown od_satuan ON ka.satuan_id = od_satuan.id
      LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
      LEFT JOIN users uc ON ai.created_by = uc.id
      WHERE ai.id = ?
    `, [req.params.id]);

    if (rows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

    // Ambil riwayat audit untuk aset ini
    const [history] = await pool.query(`
      SELECT al.*, u.nama_lengkap FROM audit_log al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE al.tabel_terkait = 'aset_individual' AND al.record_id = ?
      ORDER BY al.created_at DESC LIMIT 50
    `, [req.params.id]);

    res.json({ data: rows[0], history });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/assets/individual */
router.post('/individual', authenticate, requireRole('super_admin', 'admin_gudang'), upload.asset.single('foto_aset'), async (req, res) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto aset wajib diunggah.' });
    }
    const { kode_aset, serial_number, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, kondisi_id, catatan_kondisi, lokasi_gudang_id, total_stok, generate_sn } = req.body;

    if (!kategori_id || !nama_aset || !spesifikasi || !asal_usul_id || !tanggal_masuk || !kondisi_id || !lokasi_gudang_id || !kode_aset) {
      return res.status(400).json({ error: 'Field wajib: kode aset, kategori, nama aset, deskripsi, asal usul, kondisi, tanggal masuk, lokasi gudang.' });
    }

    const foto_aset = `/uploads/assets/${req.file.filename}`;
    const divisi_id = req.user.divisi_id || null;
    const statusPersetujuan = 'disetujui';
    const disetujuiOleh = req.user.id;
    const stok = parseInt(total_stok) || 1;
    const isGenerateSN = generate_sn === 'true' || generate_sn === true;

    await conn.beginTransaction();
    const insertedIds = [];

    // kode_aset = kode tipe/model aset, bisa sama untuk banyak unit.
    // Identifier unik per unit adalah serial_number.
    for (let i = 1; i <= stok; i++) {
      let finalSN = serial_number || null;

      if (isGenerateSN) {
        // Generate SN unik: SN-<kode>-<random>
        finalSN = `SN-${kode_aset}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      } else if (stok > 1 && finalSN) {
        // Jika SN diisi manual dan stok > 1, tambahkan suffix urutan
        finalSN = `${finalSN}-${i}`;
      }

      const [result] = await conn.query(
        `INSERT INTO aset_individual (kode_aset, serial_number, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, kondisi_id, catatan_kondisi, lokasi_gudang_id, foto_aset, divisi_id, created_by, status_persetujuan, disetujui_oleh)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [kode_aset, finalSN, kategori_id, nama_aset, spesifikasi || null, asal_usul_id, tanggal_masuk, kondisi_id, catatan_kondisi || null, lokasi_gudang_id || null, foto_aset, divisi_id, req.user.id, statusPersetujuan, disetujuiOleh]
      );
      insertedIds.push(result.insertId);

      await logAudit({ userId: req.user.id, tabel: 'aset_individual', recordId: result.insertId, aksi: 'create', dataSesudah: { ...req.body, kode_aset, serial_number: finalSN, foto_aset }, keterangan: `Menambah aset (${statusPersetujuan}): ${nama_aset} (${kode_aset})`, ipAddress: req.ip, conn });
    }

    await conn.commit();
    res.status(201).json({ message: 'Aset berhasil ditambahkan ke inventaris.', ids: insertedIds, status_persetujuan: statusPersetujuan });
  } catch (error) {
    if (conn) await conn.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.message.includes('kode_aset')) return res.status(400).json({ error: 'Kode aset sudah digunakan.' });
      if (error.message.includes('serial_number')) return res.status(400).json({ error: 'Serial number sudah terdaftar.' });
    }
    console.error('Error create asset:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  } finally {
    if (conn) conn.release();
  }
});

/** PUT /api/assets/individual/:id/approve */
router.put('/individual/:id/approve', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT * FROM aset_individual WHERE id = ? AND status_persetujuan = "pending"', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan atau sudah diproses.' });
    
    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && rows[0].divisi_id !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menyetujui aset dari divisi Anda sendiri.' });
    }

    await pool.query('UPDATE aset_individual SET status_persetujuan = "disetujui", disetujui_oleh = ? WHERE id = ?', [req.user.id, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_individual', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status_persetujuan: 'pending' }, dataSesudah: { status_persetujuan: 'disetujui' }, keterangan: `Menyetujui aset masuk: ${rows[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Aset berhasil disetujui dan kini tampil di Daftar Aset.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/assets/individual/:id/reject */
router.put('/individual/:id/reject', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { catatan_penolakan } = req.body;
    const pool = getPool();
    const [rows] = await pool.query('SELECT * FROM aset_individual WHERE id = ? AND status_persetujuan = "pending"', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan atau sudah diproses.' });
    
    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && rows[0].divisi_id !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menolak aset dari divisi Anda sendiri.' });
    }

    await pool.query('UPDATE aset_individual SET status_persetujuan = "ditolak", disetujui_oleh = ?, catatan_penolakan = ? WHERE id = ?', [req.user.id, catatan_penolakan || null, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_individual', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status_persetujuan: 'pending' }, dataSesudah: { status_persetujuan: 'ditolak', catatan_penolakan }, keterangan: `Menolak aset masuk: ${rows[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Pengajuan aset berhasil ditolak.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// Route lama berbasis JSON telah dihapus. Gunakan POST /import/individual dengan file Excel.


/** PUT /api/assets/individual/:id */
router.put('/individual/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM aset_individual WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

    const { kode_aset, serial_number, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, kondisi_id, catatan_kondisi, lokasi_gudang_id } = req.body;

    await pool.query(
      `UPDATE aset_individual SET kode_aset = ?, serial_number = ?, kategori_id = ?, nama_aset = ?, spesifikasi = ?, asal_usul_id = ?, tanggal_masuk = ?, kondisi_id = ?, catatan_kondisi = ?, lokasi_gudang_id = ? WHERE id = ?`,
      [kode_aset || null, serial_number || null, kategori_id || existing[0].kategori_id, nama_aset || existing[0].nama_aset, spesifikasi || existing[0].spesifikasi, asal_usul_id || existing[0].asal_usul_id, tanggal_masuk || existing[0].tanggal_masuk, kondisi_id || existing[0].kondisi_id, catatan_kondisi ?? existing[0].catatan_kondisi, lokasi_gudang_id || existing[0].lokasi_gudang_id, req.params.id]
    );

    await logAudit({ userId: req.user.id, tabel: 'aset_individual', recordId: parseInt(req.params.id), aksi: 'update', dataSebelum: existing[0], dataSesudah: req.body, keterangan: `Mengubah aset ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Aset berhasil diperbarui.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/assets/individual/:id (soft delete) */
router.delete('/individual/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM aset_individual WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

    await pool.query('UPDATE aset_individual SET is_deleted = 1 WHERE id = ?', [req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_individual', recordId: parseInt(req.params.id), aksi: 'delete', dataSebelum: existing[0], keterangan: `Soft-delete aset: ${existing[0].kode_aset}`, ipAddress: req.ip });
    res.json({ message: 'Aset berhasil dihapus (soft-delete).' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// ASET BULK
// =============================================

/** GET /api/assets/bulk */
router.get('/bulk', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const isSupervisor = ['manajemen', 'super_admin'].includes(req.user.role_kode);
    const { search, status_arsip, divisi_id: filterDivisi, page = 1, limit = 25 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const isDeletedFilter = status_arsip === '1' ? 1 : 0;

    let query = `
      SELECT ab.id, ab.kode_aset, ab.kategori_id, ab.nama_aset, ab.spesifikasi, ab.asal_usul_id, ab.tanggal_masuk, ab.total_stok, ab.stok_tersedia,
             0 as stok_dipinjam,
             0 as stok_dipasang,
             ab.satuan_id, ab.lokasi_gudang_id, ab.divisi_id, ab.created_by, ab.created_at, ab.updated_at, ab.status_persetujuan, ab.is_deleted,
             ab.foto_aset,
             ka.nama_kategori, od_asal.nilai as asal_usul_nama, od_satuan.nilai as satuan_nama, l.nama_lokasi,
             d.nama as divisi_nama, d.kode as divisi_kode, uc.nama_lengkap as created_by_nama
      FROM aset_bulk ab
      JOIN kategori_aset ka ON ab.kategori_id = ka.id
      JOIN opsi_dropdown od_asal ON ab.asal_usul_id = od_asal.id
      JOIN opsi_dropdown od_satuan ON ab.satuan_id = od_satuan.id
      LEFT JOIN lokasi l ON ab.lokasi_gudang_id = l.id
      LEFT JOIN divisi d ON ab.divisi_id = d.id
      LEFT JOIN users uc ON ab.created_by = uc.id
      WHERE ab.is_deleted = ?
    `;
    let countQuery = `SELECT COUNT(*) as total FROM aset_bulk ab WHERE ab.is_deleted = ?`;
    let params = [isDeletedFilter];
    let countParams = [isDeletedFilter];

    // Filter divisi: non-supervisor hanya lihat divisinya sendiri (jika punya divisi_id)
    if (!isSupervisor && req.user.divisi_id) {
      query += ' AND ab.divisi_id = ?'; countQuery += ' AND ab.divisi_id = ?';
      params.push(req.user.divisi_id); countParams.push(req.user.divisi_id);
    } else if (isSupervisor && filterDivisi) {
      query += ' AND ab.divisi_id = ?'; countQuery += ' AND ab.divisi_id = ?';
      params.push(filterDivisi); countParams.push(filterDivisi);
    }

    if (search) {
      query += ' AND (ab.kode_aset LIKE ? OR ab.nama_aset LIKE ? OR ab.spesifikasi LIKE ?)';
      countQuery += ' AND (ab.kode_aset LIKE ? OR ab.nama_aset LIKE ? OR ab.spesifikasi LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s); countParams.push(s, s, s);
    }

    query += ' ORDER BY ab.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    // ✅ OPTIMASI: query data & COUNT dijalankan paralel
    const [[rows], [countRows]] = await Promise.all([
      pool.query(query, params),
      pool.query(countQuery, countParams),
    ]);

    res.json({
      data: rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total: countRows[0].total, totalPages: Math.ceil(countRows[0].total / parseInt(limit)) }
    });
  } catch (error) {
    console.error('Error get bulk assets:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});


/** POST /api/assets/bulk */
router.post('/bulk', authenticate, requireRole('super_admin', 'admin_gudang'), upload.asset.single('foto_aset'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto aset wajib diunggah.' });
    }
    const { kode_aset, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, total_stok, satuan_id, lokasi_gudang_id } = req.body;

    if (!kategori_id || !nama_aset || !spesifikasi || !asal_usul_id || !tanggal_masuk || !total_stok || !satuan_id || !lokasi_gudang_id) {
      return res.status(400).json({ error: 'Field wajib: kategori, nama aset, spesifikasi, asal usul, tanggal masuk, total stok, satuan, lokasi gudang.' });
    }

    const foto_aset = `/uploads/assets/${req.file.filename}`;
    const divisi_id = req.user.divisi_id || null;
    // Aset langsung masuk inventaris tanpa persetujuan
    const statusPersetujuan = 'disetujui';
    const disetujuiOleh = req.user.id;
    // Stok langsung aktif
    const stokTersedia = parseInt(total_stok);

    const pool = getPool();
    const [result] = await pool.query(
      `INSERT INTO aset_bulk (kode_aset, kategori_id, nama_aset, spesifikasi, foto_aset, asal_usul_id, tanggal_masuk, total_stok, stok_tersedia, satuan_id, lokasi_gudang_id, divisi_id, created_by, status_persetujuan, disetujui_oleh)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [kode_aset || null, kategori_id, nama_aset, spesifikasi || null, foto_aset, asal_usul_id, tanggal_masuk, total_stok, stokTersedia, satuan_id, lokasi_gudang_id || null, divisi_id, req.user.id, statusPersetujuan, disetujuiOleh]
    );

    await logAudit({ userId: req.user.id, tabel: 'aset_bulk', recordId: result.insertId, aksi: 'create', dataSesudah: { ...req.body, foto_aset }, keterangan: `Menambah aset bulk: ${nama_aset}`, ipAddress: req.ip });
    res.status(201).json({ message: 'Aset massal berhasil ditambahkan ke inventaris.', id: result.insertId, status_persetujuan: statusPersetujuan });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Kode aset sudah digunakan.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/assets/bulk/:id/approve */
router.put('/bulk/:id/approve', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT * FROM aset_bulk WHERE id = ? AND status_persetujuan = "pending"', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan atau sudah diproses.' });
    
    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && rows[0].divisi_id !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menyetujui aset dari divisi Anda sendiri.' });
    }

    // Aktifkan stok setelah disetujui
    await pool.query('UPDATE aset_bulk SET status_persetujuan = "disetujui", disetujui_oleh = ?, stok_tersedia = total_stok WHERE id = ?', [req.user.id, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_bulk', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status_persetujuan: 'pending' }, dataSesudah: { status_persetujuan: 'disetujui' }, keterangan: `Menyetujui aset bulk masuk: ${rows[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Aset bulk berhasil disetujui. Stok telah diaktifkan.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/assets/bulk/:id/reject */
router.put('/bulk/:id/reject', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { catatan_penolakan } = req.body;
    const pool = getPool();
    const [rows] = await pool.query('SELECT * FROM aset_bulk WHERE id = ? AND status_persetujuan = "pending"', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan atau sudah diproses.' });
    
    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && rows[0].divisi_id !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menolak aset dari divisi Anda sendiri.' });
    }

    await pool.query('UPDATE aset_bulk SET status_persetujuan = "ditolak", disetujui_oleh = ?, catatan_penolakan = ? WHERE id = ?', [req.user.id, catatan_penolakan || null, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_bulk', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status_persetujuan: 'pending' }, dataSesudah: { status_persetujuan: 'ditolak' }, keterangan: `Menolak aset bulk masuk: ${rows[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Pengajuan aset bulk berhasil ditolak.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});



/** PUT /api/assets/bulk/:id */
router.put('/bulk/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM aset_bulk WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });

    const { kode_aset, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, total_stok, stok_tersedia, satuan_id, lokasi_gudang_id } = req.body;

    await pool.query(
      `UPDATE aset_bulk SET kode_aset = ?, kategori_id = ?, nama_aset = ?, spesifikasi = ?, asal_usul_id = ?, tanggal_masuk = ?, total_stok = ?, stok_tersedia = ?, satuan_id = ?, lokasi_gudang_id = ? WHERE id = ?`,
      [kode_aset || null, kategori_id || existing[0].kategori_id, nama_aset || existing[0].nama_aset, spesifikasi || existing[0].spesifikasi, asal_usul_id || existing[0].asal_usul_id, tanggal_masuk || existing[0].tanggal_masuk, total_stok ?? existing[0].total_stok, stok_tersedia ?? existing[0].stok_tersedia, satuan_id || existing[0].satuan_id, lokasi_gudang_id || existing[0].lokasi_gudang_id, req.params.id]
    );

    await logAudit({ userId: req.user.id, tabel: 'aset_bulk', recordId: parseInt(req.params.id), aksi: 'update', dataSebelum: existing[0], dataSesudah: req.body, keterangan: `Mengubah aset bulk ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Aset bulk berhasil diperbarui.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/assets/bulk/:id (soft delete) */
router.delete('/bulk/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM aset_bulk WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });

    // Cek apakah masih ada booking aktif
    const [activeBooking] = await pool.query(
      "SELECT COUNT(*) as c FROM booking_aset WHERE tipe_aset = 'bulk' AND aset_id = ? AND status IN ('aktif','digunakan')",
      [req.params.id]
    );
    if (activeBooking[0].c > 0) {
      return res.status(400).json({ error: 'Aset tidak dapat dihapus karena masih memiliki booking aktif.' });
    }

    await pool.query('UPDATE aset_bulk SET is_deleted = 1 WHERE id = ?', [req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_bulk', recordId: parseInt(req.params.id), aksi: 'delete', dataSebelum: existing[0], keterangan: `Soft-delete aset bulk: ${existing[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Aset bulk berhasil dihapus.' });
  } catch (error) {
    console.error('Error delete bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});



/** POST /api/assets/bulk/:id/tambah-stok — Tambah kuantitas stok aset massal */
router.post('/bulk/:id/tambah-stok', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const { jumlah, tanggal_penerimaan, catatan } = req.body;

    if (!jumlah || isNaN(parseInt(jumlah)) || parseInt(jumlah) <= 0) {
      return res.status(400).json({ error: 'Jumlah harus berupa angka lebih dari 0.' });
    }

    const [asset] = await pool.query(
      `SELECT ab.*, od.nilai as satuan_nama
       FROM aset_bulk ab
       LEFT JOIN opsi_dropdown od ON ab.satuan_id = od.id
       WHERE ab.id = ? AND ab.is_deleted = 0`,
      [req.params.id]
    );
    if (asset.length === 0) return res.status(404).json({ error: 'Aset massal tidak ditemukan.' });

    const jumlahInt = parseInt(jumlah);
    const tglPenerimaan = tanggal_penerimaan || new Date().toISOString().split('T')[0];

    await pool.query(
      'UPDATE aset_bulk SET total_stok = total_stok + ?, stok_tersedia = stok_tersedia + ? WHERE id = ?',
      [jumlahInt, jumlahInt, req.params.id]
    );

    const stokBaru = parseInt(asset[0].stok_tersedia) + jumlahInt;
    const keterangan = `Tambah stok ${asset[0].nama_aset}: +${jumlahInt} ${asset[0].satuan_nama || 'unit'}` +
      ` (diterima: ${tglPenerimaan})` +
      (catatan ? `. Catatan: ${catatan}` : '');

    await logAudit({
      userId: req.user.id,
      tabel: 'aset_bulk',
      recordId: parseInt(req.params.id),
      aksi: 'tambah_stok',
      dataSesudah: JSON.stringify({
        jumlah_ditambah: jumlahInt,
        tanggal_penerimaan: tglPenerimaan,
        catatan: catatan || null,
        stok_tersedia_baru: stokBaru,
      }),
      keterangan,
      ipAddress: req.ip,
    });

    res.json({
      message: `Stok berhasil ditambahkan. Stok tersedia sekarang: ${stokBaru} ${asset[0].satuan_nama || 'unit'}.`,
      stok_tersedia: stokBaru,
    });
  } catch (error) {
    console.error('Error tambah stok bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** GET /api/assets/bulk/:id/riwayat-stok — Riwayat penambahan stok dari audit_log */
router.get('/bulk/:id/riwayat-stok', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT al.id, al.created_at, al.data_sesudah, al.keterangan, u.nama_lengkap
       FROM audit_log al
       LEFT JOIN users u ON al.user_id = u.id
       WHERE al.tabel_terkait = 'aset_bulk' AND al.record_id = ? AND al.aksi = 'tambah_stok'
       ORDER BY al.created_at DESC
       LIMIT 20`,
      [req.params.id]
    );

    const riwayat = rows.map(r => {
      let data = {};
      try { data = JSON.parse(r.data_sesudah || '{}'); } catch {}
      return {
        id: r.id,
        tanggal_dicatat: r.created_at,
        tanggal_penerimaan: data.tanggal_penerimaan || null,
        jumlah_ditambah: data.jumlah_ditambah || null,
        catatan: data.catatan || null,
        ditambahkan_oleh: r.nama_lengkap || 'Sistem',
      };
    });

    res.json({ data: riwayat });
  } catch (error) {
    console.error('Error riwayat stok:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/assets/individual/:id/foto — Ganti foto aset individual (admin only) */
router.put('/individual/:id/foto', authenticate, requireRole('super_admin', 'admin_gudang'), upload.asset.single('foto_aset'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File foto wajib diunggah.' });
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM aset_individual WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
    const foto_aset = `/uploads/assets/${req.file.filename}`;
    await pool.query('UPDATE aset_individual SET foto_aset = ? WHERE id = ?', [foto_aset, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_individual', recordId: parseInt(req.params.id), aksi: 'update', dataSesudah: { foto_aset }, keterangan: `Mengganti foto aset: ${existing[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Foto aset berhasil diperbarui.', foto_aset });
  } catch (error) {
    console.error('Error update foto individual:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/assets/bulk/:id/foto — Ganti foto aset bulk (admin only) */
router.put('/bulk/:id/foto', authenticate, requireRole('super_admin', 'admin_gudang'), upload.asset.single('foto_aset'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File foto wajib diunggah.' });
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM aset_bulk WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
    const foto_aset = `/uploads/assets/${req.file.filename}`;
    await pool.query('UPDATE aset_bulk SET foto_aset = ? WHERE id = ?', [foto_aset, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'aset_bulk', recordId: parseInt(req.params.id), aksi: 'update', dataSesudah: { foto_aset }, keterangan: `Mengganti foto aset bulk: ${existing[0].nama_aset}`, ipAddress: req.ip });
    res.json({ message: 'Foto aset berhasil diperbarui.', foto_aset });
  } catch (error) {
    console.error('Error update foto bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// IMPOR DATA MASSAL (EXCEL)
// =============================================

/** GET /api/assets/import/template/individual — Unduh templat Excel aset satuan dengan dropdown validasi */
router.get('/import/template/individual', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const ExcelJS = require('exceljs');
    const pool = getPool();
    const [[kategoriRows], [kondisiRows], [lokasiRows], [asalRows]] = await Promise.all([
      pool.query("SELECT nama_kategori FROM kategori_aset WHERE is_deleted = 0 ORDER BY nama_kategori"),
      pool.query("SELECT nilai FROM opsi_dropdown WHERE kategori = 'kondisi_aset' ORDER BY urutan"),
      pool.query("SELECT nama_lokasi FROM lokasi ORDER BY nama_lokasi"),
      pool.query("SELECT nilai FROM opsi_dropdown WHERE kategori = 'asal_usul' ORDER BY urutan"),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Inventaris InvenTrack';

    // ── Sheet Referensi (sumber dropdown) ──────────────────────────────
    const wsRef = wb.addWorksheet('Referensi Data');
    wsRef.columns = [
      { header: 'Kategori',  key: 'kat',   width: 24 },
      { header: 'Kondisi',   key: 'kond',  width: 18 },
      { header: 'Lokasi',    key: 'lok',   width: 26 },
      { header: 'Asal Usul', key: 'asal',  width: 20 },
    ];
    // Style header referensi
    wsRef.getRow(1).eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
      cell.alignment = { horizontal: 'center' };
    });
    const maxRef = Math.max(kategoriRows.length, kondisiRows.length, lokasiRows.length, asalRows.length);
    for (let i = 0; i < maxRef; i++) {
      wsRef.addRow([
        kategoriRows[i]?.nama_kategori || '',
        kondisiRows[i]?.nilai         || '',
        lokasiRows[i]?.nama_lokasi    || '',
        asalRows[i]?.nilai            || '',
      ]);
    }

    // Hitung batas baris referensi secara dinamis
    const katEnd   = 1 + kategoriRows.length;  // baris 2 s/d katEnd
    const kondEnd  = 1 + kondisiRows.length;
    const lokEnd   = 1 + lokasiRows.length;
    const asalEnd  = 1 + asalRows.length;

    // ── Sheet Template ─────────────────────────────────────────────────
    const ws = wb.addWorksheet('Template Import');
    ws.columns = [
      { header: 'Kode Aset',                key: 'kode_aset',   width: 16 },
      { header: 'Serial Number',            key: 'serial',      width: 20 },
      { header: 'Nama Kategori',            key: 'kategori',    width: 22 },
      { header: 'Nama Aset',               key: 'nama_aset',   width: 30 },
      { header: 'Spesifikasi',             key: 'spek',         width: 38 },
      { header: 'Asal Usul',               key: 'asal',         width: 20 },
      { header: 'Tanggal Masuk (YYYY-MM-DD)', key: 'tgl',       width: 24 },
      { header: 'Kondisi',                 key: 'kondisi',      width: 18 },
      { header: 'Catatan Kondisi',         key: 'catatan',      width: 26 },
      { header: 'Nama Lokasi',             key: 'lokasi',       width: 28 },
    ];

    // Style baris header (baris 1)
    ws.getRow(1).eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = { bottom: { style: 'medium', color: { argb: 'FF93C5FD' } } };
    });
    ws.getRow(1).height = 28;

    // Baris petunjuk (baris 2) — akan diabaikan saat impor
    const petunjukIndividual = [
      '* Opsional. Kosongkan untuk kode otomatis.',
      '* Opsional. Nomor seri dari produsen.',
      '* WAJIB. Pilih dari dropdown.',
      '* WAJIB. Nama/merek aset. Contoh: Lenovo ThinkPad.',
      '* Opsional. Deskripsi teknis singkat.',
      '* WAJIB. Pilih dari dropdown.',
      '* WAJIB. Format: YYYY-MM-DD. Contoh: 2024-01-15.',
      '* WAJIB. Pilih dari dropdown.',
      '* Opsional. Kelengkapan atau kondisi detail.',
      '* WAJIB. Pilih dari dropdown.',
    ];
    const petRow = ws.addRow(petunjukIndividual);
    petRow.eachCell(cell => {
      cell.font = { italic: true, color: { argb: 'FF92400E' }, size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
      cell.alignment = { wrapText: true, vertical: 'top' };
    });
    petRow.height = 36;

    // Baris contoh (baris 3)
    const sampleRow = ws.addRow(['INV-001','SN-XYZ-123','Laptop','Lenovo ThinkPad T14','Core i7, 16GB RAM, 512GB SSD','Pembelian Baru','2024-01-15','Baik','Lengkap dengan charger','Gudang Utama']);
    sampleRow.eachCell(cell => {
      cell.font = { color: { argb: 'FF6B7280' }, italic: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };
    });

    // Data Validation Dropdown — menunjuk ke sheet Referensi Data secara dinamis
    // Terapkan ke baris 4 s/d 503 (500 baris data)
    for (let r = 4; r <= 503; r++) {
      ws.getCell(`C${r}`).dataValidation = { type: 'list', allowBlank: false, showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih kategori dari daftar yang tersedia.', formulae: [`'Referensi Data'!$A$2:$A$${katEnd}`] };
      ws.getCell(`F${r}`).dataValidation = { type: 'list', allowBlank: false, showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih asal usul dari daftar yang tersedia.',  formulae: [`'Referensi Data'!$D$2:$D$${asalEnd}`] };
      ws.getCell(`H${r}`).dataValidation = { type: 'list', allowBlank: false, showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih kondisi dari daftar yang tersedia.',   formulae: [`'Referensi Data'!$B$2:$B$${kondEnd}`] };
      ws.getCell(`J${r}`).dataValidation = { type: 'list', allowBlank: true,  showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih lokasi dari daftar yang tersedia.',    formulae: [`'Referensi Data'!$C$2:$C$${lokEnd}`] };
    }

    // Freeze baris 1 & 2 agar header dan petunjuk selalu terlihat
    ws.views = [{ state: 'frozen', ySplit: 2 }];

    const buf = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Disposition', 'attachment; filename="Templat_Import_Aset_Satuan.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    console.error('Template individual error:', err);
    res.status(500).json({ error: 'Gagal membuat templat.' });
  }
});

/** GET /api/assets/import/template/bulk — Unduh templat Excel aset massal */
router.get('/import/template/bulk', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const ExcelJS = require('exceljs');
    const pool = getPool();
    const [[kategoriRows], [lokasiRows], [satuanRows], [asalRows]] = await Promise.all([
      pool.query("SELECT nama_kategori FROM kategori_aset WHERE is_deleted = 0 ORDER BY nama_kategori"),
      pool.query("SELECT nama_lokasi FROM lokasi ORDER BY nama_lokasi"),
      pool.query("SELECT nilai FROM opsi_dropdown WHERE kategori = 'satuan' ORDER BY urutan"),
      pool.query("SELECT nilai FROM opsi_dropdown WHERE kategori = 'asal_usul' ORDER BY urutan"),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Inventaris InvenTrack';

    // ── Sheet Referensi ────────────────────────────────────────────────
    const wsRef = wb.addWorksheet('Referensi Data');
    wsRef.columns = [
      { header: 'Kategori',  key: 'kat',  width: 24 },
      { header: 'Lokasi',    key: 'lok',  width: 26 },
      { header: 'Satuan',    key: 'sat',  width: 16 },
      { header: 'Asal Usul', key: 'asal', width: 20 },
    ];
    wsRef.getRow(1).eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
      cell.alignment = { horizontal: 'center' };
    });
    const maxRef = Math.max(kategoriRows.length, lokasiRows.length, satuanRows.length, asalRows.length);
    for (let i = 0; i < maxRef; i++) {
      wsRef.addRow([
        kategoriRows[i]?.nama_kategori || '',
        lokasiRows[i]?.nama_lokasi    || '',
        satuanRows[i]?.nilai          || '',
        asalRows[i]?.nilai            || '',
      ]);
    }

    const katEnd  = 1 + kategoriRows.length;
    const lokEnd  = 1 + lokasiRows.length;
    const satEnd  = 1 + satuanRows.length;
    const asalEnd = 1 + asalRows.length;

    // ── Sheet Template ─────────────────────────────────────────────────
    const ws = wb.addWorksheet('Template Import');
    ws.columns = [
      { header: 'Kode Aset',               key: 'kode_aset',  width: 16 },
      { header: 'Nama Kategori',           key: 'kategori',   width: 22 },
      { header: 'Nama Aset',              key: 'nama_aset',   width: 30 },
      { header: 'Spesifikasi',            key: 'spek',         width: 38 },
      { header: 'Asal Usul',              key: 'asal',         width: 20 },
      { header: 'Tanggal Masuk (YYYY-MM-DD)', key: 'tgl',     width: 24 },
      { header: 'Total Stok',             key: 'stok',         width: 14 },
      { header: 'Satuan',                 key: 'satuan',       width: 16 },
      { header: 'Nama Lokasi',            key: 'lokasi',       width: 28 },
    ];

    ws.getRow(1).eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = { bottom: { style: 'medium', color: { argb: 'FF6EE7B7' } } };
    });
    ws.getRow(1).height = 28;

    const petunjukBulk = [
      '* Opsional. Kosongkan untuk kode otomatis.',
      '* WAJIB. Pilih dari dropdown.',
      '* WAJIB. Nama/jenis barang. Contoh: Kabel UTP Cat 6.',
      '* Opsional. Deskripsi teknis singkat.',
      '* WAJIB. Pilih dari dropdown.',
      '* WAJIB. Format: YYYY-MM-DD. Contoh: 2024-01-15.',
      '* WAJIB. Jumlah stok masuk (angka bulat).',
      '* WAJIB. Pilih dari dropdown.',
      '* WAJIB. Pilih dari dropdown.',
    ];
    const petRow = ws.addRow(petunjukBulk);
    petRow.eachCell(cell => {
      cell.font = { italic: true, color: { argb: 'FF065F46' }, size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
      cell.alignment = { wrapText: true, vertical: 'top' };
    });
    petRow.height = 36;

    const sampleRow = ws.addRow(['BLK-001','Kabel','Kabel UTP Cat 6','Roll 305m, Warna Biru','Pembelian Baru','2024-01-15',15,'Roll','Gudang Utama']);
    sampleRow.eachCell(cell => {
      cell.font = { color: { argb: 'FF6B7280' }, italic: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };
    });

    for (let r = 4; r <= 503; r++) {
      ws.getCell(`B${r}`).dataValidation = { type: 'list', allowBlank: false, showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih kategori dari daftar yang tersedia.', formulae: [`'Referensi Data'!$A$2:$A$${katEnd}`] };
      ws.getCell(`E${r}`).dataValidation = { type: 'list', allowBlank: false, showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih asal usul dari daftar yang tersedia.',  formulae: [`'Referensi Data'!$D$2:$D$${asalEnd}`] };
      ws.getCell(`H${r}`).dataValidation = { type: 'list', allowBlank: false, showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih satuan dari daftar yang tersedia.',    formulae: [`'Referensi Data'!$C$2:$C$${satEnd}`] };
      ws.getCell(`I${r}`).dataValidation = { type: 'list', allowBlank: true,  showErrorMessage: true, errorTitle: 'Nilai Tidak Valid', error: 'Pilih lokasi dari daftar yang tersedia.',    formulae: [`'Referensi Data'!$B$2:$B$${lokEnd}`] };
    }

    ws.views = [{ state: 'frozen', ySplit: 2 }];

    const buf = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Disposition', 'attachment; filename="Templat_Import_Aset_Massal.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    console.error('Template bulk error:', err);
    res.status(500).json({ error: 'Gagal membuat templat.' });
  }
});

/** POST /api/assets/import/individual — Impor aset satuan dari Excel (2-fase) */
router.post('/import/individual', authenticate, requireRole('super_admin', 'admin_gudang'), uploadExcel.single('file'), async (req, res) => {
  const conn = await getPool().getConnection();
  try {
    if (!req.file) return res.status(400).json({ error: 'File Excel (.xlsx) wajib diunggah.' });
    if (!req.file.originalname.toLowerCase().endsWith('.xlsx')) {
      return res.status(400).json({ error: 'Format dokumen tidak didukung. Mohon gunakan templat Excel (.xlsx) yang telah disediakan.' });
    }

    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    let rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

    // Buang baris petunjuk (dikenali dari nilai kolom pertama yang dimulai '* ')
    rows = rows.filter(row => !String(Object.values(row)[0] || '').trim().startsWith('*'));

    if (!rows.length) return res.status(400).json({ error: 'File Excel kosong atau tidak ada data.' });
    if (rows.length > 500) return res.status(400).json({ error: 'Maksimal 500 baris per unggahan.' });

    // ── FASE 1: VALIDASI PENUH (tidak ada penulisan ke DB) ────────────────
    // Ambil semua data referensi & data existing dari DB sekaligus
    const [
      [kategoriRows], [kondisiRows], [lokasiRows], [asalRows],
      [existingIndividual]
    ] = await Promise.all([
      conn.query('SELECT id, nama_kategori FROM kategori_aset WHERE is_deleted = 0'),
      conn.query("SELECT id, nilai FROM opsi_dropdown WHERE kategori = 'kondisi_aset'"),
      conn.query('SELECT id, nama_lokasi FROM lokasi'),
      conn.query("SELECT id, nilai FROM opsi_dropdown WHERE kategori = 'asal_usul'"),
      conn.query('SELECT kode_aset, serial_number FROM aset_individual WHERE is_deleted = 0'),
    ]);

    const katMap   = Object.fromEntries(kategoriRows.map(r => [r.nama_kategori?.toLowerCase(), r.id]));
    const kondMap  = Object.fromEntries(kondisiRows.map(r => [r.nilai?.toLowerCase(), r.id]));
    const locMap   = Object.fromEntries(lokasiRows.map(r => [r.nama_lokasi?.toLowerCase(), r.id]));
    const asalMap  = Object.fromEntries(asalRows.map(r => [r.nilai?.toLowerCase(), r.id]));

    // kode_aset = kode tipe/model, BOLEH sama untuk banyak unit fisik.
    // Yang harus unik adalah serial_number (identifier per unit fisik).
    const dbSerial   = new Set(existingIndividual.filter(r => r.serial_number).map(r => r.serial_number?.toLowerCase()));
    const fileSerial = new Set();

    const errors   = [];
    const toInsert = [];

    rows.forEach((row, i) => {
      const rowNum = i + 2; // +2 karena baris 1 = header, baris 2 = petunjuk
      const get = (key) => {
        const found = Object.keys(row).find(k => k.toLowerCase().includes(key.toLowerCase()));
        return found ? String(row[found]).trim() : '';
      };
      const getDate = (key) => {
        const found = Object.keys(row).find(k => k.toLowerCase().includes(key.toLowerCase()));
        if (!found) return null;
        const val = row[found];
        if (val instanceof Date) {
          const y = val.getFullYear();
          const m = String(val.getMonth() + 1).padStart(2, '0');
          const d = String(val.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
        const str = String(val).trim();
        return str || null;
      };

      const kodeAset     = get('kode aset') || get('kode_aset');
      const serialNumber = get('serial') || get('serial number');
      const namaKategori = get('kategori');
      const namaAset     = get('nama aset') || get('nama_aset');
      const spesifikasi  = get('spesifikasi');
      const asalUsul     = get('asal usul') || get('asal_usul');
      const tglMasuk     = getDate('tanggal');
      const kondisi      = get('kondisi');
      const catatan      = get('catatan');
      const namaLokasi   = get('lokasi');

      const rowErrors = [];

      // Validasi field wajib
      if (!kodeAset)     rowErrors.push('Kode Aset wajib diisi.');
      if (!namaAset)     rowErrors.push('Nama Aset wajib diisi.');
      if (!namaKategori) rowErrors.push('Kategori wajib diisi.');
      if (!asalUsul)     rowErrors.push('Asal Usul wajib diisi.');
      if (!kondisi)      rowErrors.push('Kondisi wajib diisi.');
      if (!tglMasuk)     rowErrors.push('Tanggal Masuk wajib diisi.');

      // Validasi format tanggal
      if (tglMasuk && isNaN(Date.parse(tglMasuk))) rowErrors.push(`Format tanggal "${tglMasuk}" tidak valid. Gunakan format YYYY-MM-DD.`);

      // Resolusi ID referensi
      const kategoriId = katMap[namaKategori?.toLowerCase()];
      if (namaKategori && !kategoriId) rowErrors.push(`Kategori "${namaKategori}" tidak ditemukan. Periksa sheet Referensi Data.`);

      const kondisiId = kondMap[kondisi?.toLowerCase()];
      if (kondisi && !kondisiId) rowErrors.push(`Kondisi "${kondisi}" tidak ditemukan. Periksa sheet Referensi Data.`);

      const asalId = asalMap[asalUsul?.toLowerCase()];
      if (asalUsul && !asalId) rowErrors.push(`Asal Usul "${asalUsul}" tidak ditemukan. Periksa sheet Referensi Data.`);

      const lokasiId = namaLokasi ? locMap[namaLokasi?.toLowerCase()] : null;
      if (namaLokasi && lokasiId === undefined) rowErrors.push(`Lokasi "${namaLokasi}" tidak ditemukan. Periksa sheet Referensi Data.`);

      // CATATAN: kode_aset tidak dicek duplikat — kode yang sama = unit baru dari tipe yang sama.
      // Yang dicek unik adalah serial_number (identifier fisik per unit).

      // Cek duplikat Serial Number vs database
      if (serialNumber && dbSerial.has(serialNumber.toLowerCase())) rowErrors.push(`Serial Number "${serialNumber}" sudah terdaftar di database.`);

      // Cek duplikat Serial Number dalam file ini sendiri
      if (serialNumber) {
        if (fileSerial.has(serialNumber.toLowerCase())) {
          rowErrors.push(`Serial Number "${serialNumber}" muncul lebih dari sekali dalam file ini.`);
        } else {
          fileSerial.add(serialNumber.toLowerCase());
        }
      }

      if (rowErrors.length > 0) {
        errors.push({ row: rowNum, error: rowErrors.join(' | ') });
        return;
      }

      // Division-scoping: admin_gudang selalu pakai divisi_id sendiri
      const divisiId = req.user.role_kode === 'admin_gudang' ? (req.user.divisi_id || null) : null;

      toInsert.push([kodeAset, serialNumber || null, kategoriId, namaAset, spesifikasi || null, asalId, tglMasuk, kondisiId, catatan || null, lokasiId || null, divisiId, req.user.id, 'disetujui']);
    });

    // Jika ada error di fase validasi → hentikan, tidak ada yang disimpan
    if (errors.length > 0) {
      return res.status(422).json({
        error: `Impor dibatalkan: ${errors.length} baris memiliki kesalahan. Tidak ada data yang disimpan.`,
        details: errors
      });
    }

    // ── FASE 2: INSERT ATOMIK (hanya berjalan jika Fase 1 lulus 100%) ────
    await conn.beginTransaction();
    const insertErrors = [];
    const auditLogs = [];
    let successCount = 0;

    for (let i = 0; i < toInsert.length; i++) {
      try {
        const [result] = await conn.query(
          'INSERT INTO aset_individual (kode_aset, serial_number, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, kondisi_id, catatan_kondisi, lokasi_gudang_id, divisi_id, created_by, status_persetujuan) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          toInsert[i]
        );
        auditLogs.push({
          userId: req.user.id,
          tabel: 'aset_individual',
          recordId: result.insertId,
          aksi: 'create',
          keterangan: `Import massal: Menambah aset satuan ${toInsert[i][3]} (${toInsert[i][0]})`,
          ipAddress: req.ip
        });
        successCount++;
      } catch (dbErr) {
        // Terjemahkan error MySQL ke pesan yang ramah pengguna
        let friendlyMsg = dbErr.message;
        if (dbErr.code === 'ER_DUP_ENTRY') {
          const match = dbErr.message.match(/Duplicate entry '(.+?)' for key/);
          const dupVal = match ? match[1] : '';
          friendlyMsg = `Data "${dupVal}" sudah terdaftar (duplikat terdeteksi saat menyimpan).`;
        }
        insertErrors.push({ row: i + 2, error: friendlyMsg });
      }
    }

    if (insertErrors.length > 0) {
      await conn.rollback();
      return res.status(422).json({
        error: `Impor dibatalkan karena terjadi kesalahan saat menyimpan. Tidak ada data yang tersimpan.`,
        details: insertErrors
      });
    }

    await conn.commit();
    
    // Catat audit log per record secara independen setelah commit
    for (const log of auditLogs) {
      await logAudit(log).catch(e => console.error('Audit log error:', e));
    }
    
    res.json({ message: `Import selesai. ${successCount} aset berhasil disimpan.`, successCount, errorCount: 0, details: [] });
  } catch (err) {
    await conn.rollback();
    console.error('Import individual error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan server saat memproses impor.' });
  } finally {
    conn.release();
  }
});

/** POST /api/assets/import/bulk — Impor aset massal dari Excel (2-fase) */
router.post('/import/bulk', authenticate, requireRole('super_admin', 'admin_gudang'), uploadExcel.single('file'), async (req, res) => {
  const conn = await getPool().getConnection();
  try {
    if (!req.file) return res.status(400).json({ error: 'File Excel (.xlsx) wajib diunggah.' });
    if (!req.file.originalname.toLowerCase().endsWith('.xlsx')) {
      return res.status(400).json({ error: 'Format dokumen tidak didukung. Mohon gunakan templat Excel (.xlsx) yang telah disediakan.' });
    }

    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    let rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

    // Buang baris petunjuk (dikenali dari nilai kolom pertama yang dimulai '* ')
    rows = rows.filter(row => !String(Object.values(row)[0] || '').trim().startsWith('*'));

    if (!rows.length) return res.status(400).json({ error: 'File Excel kosong.' });
    if (rows.length > 500) return res.status(400).json({ error: 'Maksimal 500 baris per unggahan.' });

    // ── FASE 1: VALIDASI PENUH (tidak ada penulisan ke DB) ────────────────
    const [
      [kategoriRows], [lokasiRows], [satuanRows], [asalRows],
      [existingBulk]
    ] = await Promise.all([
      conn.query('SELECT id, nama_kategori FROM kategori_aset WHERE is_deleted = 0'),
      conn.query('SELECT id, nama_lokasi FROM lokasi'),
      conn.query("SELECT id, nilai FROM opsi_dropdown WHERE kategori = 'satuan'"),
      conn.query("SELECT id, nilai FROM opsi_dropdown WHERE kategori = 'asal_usul'"),
      conn.query('SELECT id, kode_aset, total_stok, stok_tersedia, is_deleted FROM aset_bulk'),  // Ambil semua termasuk soft-deleted
    ]);

    const katMap  = Object.fromEntries(kategoriRows.map(r => [r.nama_kategori?.toLowerCase(), r.id]));
    const locMap  = Object.fromEntries(lokasiRows.map(r => [r.nama_lokasi?.toLowerCase(), r.id]));
    const satMap  = Object.fromEntries(satuanRows.map(r => [r.nilai?.toLowerCase(), r.id]));
    const asalMap = Object.fromEntries(asalRows.map(r => [r.nilai?.toLowerCase(), r.id]));

    // Map kode_aset yang sudah ada di DB → data record-nya (untuk UPDATE stok)
    const dbBulkMap = Object.fromEntries(existingBulk.map(r => [r.kode_aset?.toLowerCase(), r]));

    // Set untuk cek duplikat internal dalam satu file (satu kode = satu baris saja per file)
    const fileKodeAset = new Set();

    const errors    = [];
    const toInsert  = [];
    const toUpdate  = []; // { id, tambahStok, namaAset, kodeAset }

    rows.forEach((row, i) => {
      const rowNum = i + 2;
      const get = (key) => {
        const found = Object.keys(row).find(k => k.toLowerCase().includes(key.toLowerCase()));
        return found ? String(row[found]).trim() : '';
      };
      const getDate = (key) => {
        const found = Object.keys(row).find(k => k.toLowerCase().includes(key.toLowerCase()));
        if (!found) return null;
        const val = row[found];
        if (val instanceof Date) {
          const y = val.getFullYear();
          const m = String(val.getMonth() + 1).padStart(2, '0');
          const d = String(val.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
        const str = String(val).trim();
        return str || null;
      };

      const kodeAset     = get('kode aset') || get('kode_aset');
      const namaKategori = get('kategori');
      const namaAset     = get('nama aset') || get('nama_aset');
      const spesifikasi  = get('spesifikasi');
      const asalUsul     = get('asal usul') || get('asal_usul');
      const tglMasuk     = getDate('tanggal');
      const totalStok    = get('total stok') || get('stok');
      const satuan       = get('satuan');
      const namaLokasi   = get('lokasi');

      const rowErrors = [];

      // Validasi field wajib
      if (!kodeAset)     rowErrors.push('Kode Aset wajib diisi.');
      if (!namaAset)     rowErrors.push('Nama Aset wajib diisi.');
      if (!namaKategori) rowErrors.push('Kategori wajib diisi.');
      if (!asalUsul)     rowErrors.push('Asal Usul wajib diisi.');
      if (!satuan)       rowErrors.push('Satuan wajib diisi.');
      if (!tglMasuk)     rowErrors.push('Tanggal Masuk wajib diisi.');

      // Validasi format tanggal
      if (tglMasuk && isNaN(Date.parse(tglMasuk))) rowErrors.push(`Format tanggal "${tglMasuk}" tidak valid. Gunakan format YYYY-MM-DD.`);

      // Validasi stok
      const stokNum = Number(totalStok);
      if (!totalStok || isNaN(stokNum) || stokNum <= 0) {
        rowErrors.push(`Total Stok "${totalStok}" tidak valid. Harus berupa angka lebih dari 0.`);
      }

      // Resolusi ID referensi
      const kategoriId = katMap[namaKategori?.toLowerCase()];
      if (namaKategori && !kategoriId) rowErrors.push(`Kategori "${namaKategori}" tidak ditemukan. Periksa sheet Referensi Data.`);

      const asalId = asalMap[asalUsul?.toLowerCase()];
      if (asalUsul && !asalId) rowErrors.push(`Asal Usul "${asalUsul}" tidak ditemukan. Periksa sheet Referensi Data.`);

      const satuanId = satMap[satuan?.toLowerCase()];
      if (satuan && !satuanId) rowErrors.push(`Satuan "${satuan}" tidak ditemukan. Periksa sheet Referensi Data.`);

      const lokasiId = namaLokasi ? locMap[namaLokasi?.toLowerCase()] : null;
      if (namaLokasi && lokasiId === undefined) rowErrors.push(`Lokasi "${namaLokasi}" tidak ditemukan. Periksa sheet Referensi Data.`);

      // Cek duplikat dalam file ini sendiri (tiap kode_aset hanya boleh 1 baris per file)
      if (kodeAset) {
        if (fileKodeAset.has(kodeAset.toLowerCase())) {
          rowErrors.push(`Kode Aset "${kodeAset}" muncul lebih dari sekali dalam file ini. Gabungkan menjadi satu baris.`);
        } else {
          fileKodeAset.add(kodeAset.toLowerCase());
        }
      }

      if (rowErrors.length > 0) {
        errors.push({ row: rowNum, error: rowErrors.join(' | ') });
        return;
      }

      const divisiId = req.user.role_kode === 'admin_gudang' ? (req.user.divisi_id || null) : null;

      // Cek apakah kode_aset sudah ada di database → UPDATE stok, bukan INSERT baru
      const existing = kodeAset ? dbBulkMap[kodeAset.toLowerCase()] : null;
      if (existing) {
        // Kode aset sudah ada → tambahkan stok ke record yang ada
        toUpdate.push({
          id: existing.id,
          tambahStok: stokNum,
          namaAset,
          kodeAset,
          wasDeleted: existing.is_deleted === 1
        });
      } else {
        // Kode aset baru → INSERT
        toInsert.push([kodeAset, kategoriId, namaAset, spesifikasi || null, asalId, tglMasuk, stokNum, stokNum, satuanId, lokasiId || null, divisiId, req.user.id, 'disetujui']);
      }
    });

    // Jika ada error di fase validasi → hentikan, tidak ada yang disimpan
    if (errors.length > 0) {
      return res.status(422).json({
        error: `Impor dibatalkan: ${errors.length} baris memiliki kesalahan. Tidak ada data yang disimpan.`,
        details: errors
      });
    }

    // ── FASE 2: INSERT & UPDATE ATOMIK ────────────────────────────────────
    await conn.beginTransaction();
    const insertErrors = [];
    const auditLogs = [];
    let insertCount = 0;
    let updateCount = 0;

    // INSERT aset baru
    for (let i = 0; i < toInsert.length; i++) {
      try {
        const [result] = await conn.query(
          'INSERT INTO aset_bulk (kode_aset, kategori_id, nama_aset, spesifikasi, asal_usul_id, tanggal_masuk, total_stok, stok_tersedia, satuan_id, lokasi_gudang_id, divisi_id, created_by, status_persetujuan) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          toInsert[i]
        );
        auditLogs.push({
          userId: req.user.id,
          tabel: 'aset_bulk',
          recordId: result.insertId,
          aksi: 'create',
          keterangan: `Import massal: Menambah aset bulk baru ${toInsert[i][2]} (${toInsert[i][0]})`,
          ipAddress: req.ip
        });
        insertCount++;
      } catch (dbErr) {
        let friendlyMsg = dbErr.message;
        if (dbErr.code === 'ER_DUP_ENTRY') {
          const match = dbErr.message.match(/Duplicate entry '(.+?)' for key/);
          const dupVal = match ? match[1] : '';
          friendlyMsg = `Data "${dupVal}" sudah terdaftar (duplikat terdeteksi saat menyimpan).`;
        }
        insertErrors.push({ row: '?', error: friendlyMsg });
      }
    }

    // UPDATE stok aset yang sudah ada (termasuk yang pernah di-soft-delete)
    for (const upd of toUpdate) {
      try {
        // is_deleted = 0: pulihkan aset jika sebelumnya ada di tempat sampah
        await conn.query(
          'UPDATE aset_bulk SET total_stok = total_stok + ?, stok_tersedia = stok_tersedia + ?, is_deleted = 0 WHERE id = ?',
          [upd.tambahStok, upd.tambahStok, upd.id]
        );
        const keteranganLog = upd.wasDeleted
          ? `Import massal: Memulihkan & menambah stok ${upd.namaAset} (${upd.kodeAset}) sebanyak ${upd.tambahStok}`
          : `Import massal: Menambah stok ${upd.namaAset} (${upd.kodeAset}) sebanyak ${upd.tambahStok}`;
        auditLogs.push({
          userId: req.user.id,
          tabel: 'aset_bulk',
          recordId: upd.id,
          aksi: 'update',
          keterangan: keteranganLog,
          ipAddress: req.ip
        });
        updateCount++;
      } catch (dbErr) {
        insertErrors.push({ row: '?', error: `Gagal update stok ${upd.kodeAset}: ${dbErr.message}` });
      }
    }

    if (insertErrors.length > 0) {
      await conn.rollback();
      return res.status(422).json({
        error: `Impor dibatalkan karena terjadi kesalahan saat menyimpan. Tidak ada data yang tersimpan.`,
        details: insertErrors
      });
    }

    await conn.commit();

    // Catat audit log per record secara independen setelah commit
    for (const log of auditLogs) {
      await logAudit(log).catch(e => console.error('Audit log error:', e));
    }

    const successCount = insertCount + updateCount;
    const parts = [];
    if (insertCount > 0) parts.push(`${insertCount} aset baru ditambahkan`);
    if (updateCount > 0) parts.push(`${updateCount} aset lama ditambah stoknya`);
    res.json({ message: `Import selesai. ${parts.join(', ')}.`, successCount, insertCount, updateCount, errorCount: 0, details: [] });
  } catch (err) {
    await conn.rollback();
    console.error('Import bulk error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan server saat memproses impor.' });
  } finally {
    conn.release();
  }
});

module.exports = router;

