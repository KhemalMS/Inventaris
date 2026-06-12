const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');

const router = express.Router();

// =============================================
// OPSI DROPDOWN CRUD (Super Admin only)
// =============================================

/**
 * GET /api/config/dropdown
 * Ambil semua opsi dropdown, grouped by kategori
 */
router.get('/dropdown', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const { kategori } = req.query;

    let query = 'SELECT * FROM opsi_dropdown';
    let params = [];

    if (kategori) {
      query += ' WHERE kategori = ?';
      params.push(kategori);
    }

    query += ' ORDER BY kategori, urutan ASC';

    const [rows] = await pool.query(query, params);
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get dropdown:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/config/dropdown/categories
 * Ambil semua kategori unik yang ada di opsi_dropdown
 */
router.get('/dropdown/categories', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT DISTINCT kategori FROM opsi_dropdown ORDER BY kategori ASC'
    );
    res.json({ data: rows.map(r => r.kategori) });
  } catch (error) {
    console.error('Error get dropdown categories:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/config/dropdown/:kategori
 * Ambil opsi dropdown aktif per kategori (untuk form dropdown)
 */
router.get('/dropdown/:kategori', async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, nilai, kode FROM opsi_dropdown WHERE kategori = ? AND is_active = 1 ORDER BY urutan ASC',
      [req.params.kategori]
    );
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get dropdown by kategori:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/config/dropdown
 * Tambah opsi dropdown baru (Super Admin)
 */
router.post('/dropdown', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { kategori, nilai, kode, urutan } = req.body;

    if (!kategori || !nilai || !kode) {
      return res.status(400).json({ error: 'Kategori, nilai, dan kode wajib diisi.' });
    }

    const pool = getPool();
    const [result] = await pool.query(
      'INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES (?, ?, ?, ?)',
      [kategori, nilai, kode, urutan || 0]
    );

    await logAudit({
      userId: req.user.id,
      tabel: 'opsi_dropdown',
      recordId: result.insertId,
      aksi: 'create',
      dataSesudah: { kategori, nilai, kode, urutan },
      keterangan: `Menambah opsi dropdown: ${kategori} - ${nilai}`,
      ipAddress: req.ip
    });

    res.status(201).json({ message: 'Opsi dropdown berhasil ditambahkan.', id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Kode sudah ada untuk kategori ini.' });
    }
    console.error('Error create dropdown:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * PUT /api/config/dropdown/:id
 * Update opsi dropdown (Super Admin)
 */
router.put('/dropdown/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { nilai, kode, urutan, is_active } = req.body;
    const pool = getPool();

    const [existing] = await pool.query('SELECT * FROM opsi_dropdown WHERE id = ?', [req.params.id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Opsi dropdown tidak ditemukan.' });
    }
    const opt = existing[0];

    // Guard: kode sistem tidak boleh diubah
    if (opt.is_system && kode && kode !== opt.kode) {
      return res.status(403).json({
        error: `Kode "${opt.kode}" adalah kode sistem yang digunakan oleh logika aplikasi dan tidak dapat diubah. Anda masih dapat mengubah label (nilai) dan urutan tampilan.`
      });
    }

    // Jika is_system, paksa gunakan kode lama agar tidak berubah
    const finalKode = opt.is_system ? opt.kode : (kode || opt.kode);

    await pool.query(
      'UPDATE opsi_dropdown SET nilai = ?, kode = ?, urutan = ?, is_active = ? WHERE id = ?',
      [nilai || opt.nilai, finalKode, urutan ?? opt.urutan, is_active ?? opt.is_active, req.params.id]
    );

    await logAudit({
      userId: req.user.id,
      tabel: 'opsi_dropdown',
      recordId: parseInt(req.params.id),
      aksi: 'update',
      dataSebelum: opt,
      dataSesudah: { nilai, kode: finalKode, urutan, is_active },
      keterangan: `Mengubah opsi dropdown ID ${req.params.id}`,
      ipAddress: req.ip
    });

    res.json({ message: 'Opsi dropdown berhasil diperbarui.' });
  } catch (error) {
    console.error('Error update dropdown:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * DELETE /api/config/dropdown/:id
 * Hapus opsi dropdown secara permanen (Super Admin)
 */
router.delete('/dropdown/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM opsi_dropdown WHERE id = ?', [req.params.id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Opsi dropdown tidak ditemukan.' });
    }

    const opt = existing[0];

    // Guard: opsi sistem tidak dapat dihapus
    if (opt.is_system) {
      return res.status(403).json({
        error: `Opsi "${opt.nilai}" (kode: ${opt.kode}) adalah opsi sistem yang tidak dapat dihapus karena digunakan oleh logika inti aplikasi.`
      });
    }

    // Auto-cleanup related configurations
    if (opt.kategori === 'role') {
      await pool.query('DELETE FROM hak_akses_halaman WHERE role_kode = ?', [opt.kode]);
      await pool.query('DELETE FROM hak_persetujuan WHERE role_kode = ?', [opt.kode]);
      await pool.query('DELETE FROM hak_akses_fitur WHERE role_kode = ?', [opt.kode]);
    } else if (opt.kategori === 'jenis_persetujuan') {
      await pool.query('DELETE FROM hak_persetujuan WHERE jenis_persetujuan = ?', [opt.kode]);
    }

    await pool.query('DELETE FROM opsi_dropdown WHERE id = ?', [req.params.id]);

    await logAudit({
      userId: req.user.id,
      tabel: 'opsi_dropdown',
      recordId: parseInt(req.params.id),
      aksi: 'delete',
      dataSebelum: existing[0],
      keterangan: `Menghapus permanen opsi dropdown: ${existing[0].kategori} - ${existing[0].nilai}`,
      ipAddress: req.ip
    });

    res.json({ message: 'Opsi dropdown berhasil dihapus permanen beserta data konfigurasi terkait.' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(400).json({ error: 'Tidak dapat menghapus opsi permanen karena masih digunakan oleh data lain di sistem.' });
    }
    console.error('Error delete dropdown:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// HAK PERSETUJUAN (Super Admin only)
// =============================================

/**
 * GET /api/config/roles
 * Ambil semua role aktif dari opsi_dropdown (public endpoint)
 */
router.get('/roles', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, nilai, kode FROM opsi_dropdown WHERE kategori = ? AND is_active = 1 ORDER BY urutan ASC',
      ['role']
    );
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get roles:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/config/jenis-persetujuan
 * Ambil semua jenis persetujuan aktif dari opsi_dropdown
 */
router.get('/jenis-persetujuan', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, nilai, kode FROM opsi_dropdown WHERE kategori = ? AND is_active = 1 ORDER BY urutan ASC',
      ['jenis_persetujuan']
    );
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get jenis persetujuan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/config/approval-rights
 * Ambil semua hak persetujuan berbasis role
 */
router.get('/approval-rights', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT id, role_kode, jenis_persetujuan, is_active, created_at
       FROM hak_persetujuan
       ORDER BY role_kode, jenis_persetujuan`
    );
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get approval rights:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/config/approval-rights
 * Tambah hak persetujuan untuk role (Super Admin)
 */
router.post('/approval-rights', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { role_kode, jenis_persetujuan } = req.body;

    if (!role_kode || !jenis_persetujuan) {
      return res.status(400).json({ error: 'Role dan jenis persetujuan wajib diisi.' });
    }

    const pool = getPool();
    // Validasi role_kode dari database
    const [validRoles] = await pool.query(
      'SELECT kode FROM opsi_dropdown WHERE kategori = ? AND kode = ? AND is_active = 1',
      ['role', role_kode]
    );
    if (validRoles.length === 0) {
      return res.status(400).json({ error: `Role '${role_kode}' tidak ditemukan atau tidak aktif.` });
    }
    // Validasi jenis_persetujuan dari database
    const [validJenis] = await pool.query(
      'SELECT kode FROM opsi_dropdown WHERE kategori = ? AND kode = ? AND is_active = 1',
      ['jenis_persetujuan', jenis_persetujuan]
    );
    if (validJenis.length === 0) {
      return res.status(400).json({ error: `Jenis persetujuan '${jenis_persetujuan}' tidak ditemukan atau tidak aktif.` });
    }
    const [result] = await pool.query(

      'INSERT INTO hak_persetujuan (role_kode, jenis_persetujuan, ditetapkan_oleh) VALUES (?, ?, ?)',
      [role_kode, jenis_persetujuan, req.user.id]
    );

    await logAudit({
      userId: req.user.id,
      tabel: 'hak_persetujuan',
      recordId: result.insertId,
      aksi: 'create',
      dataSesudah: { role_kode, jenis_persetujuan },
      keterangan: `Menambah hak persetujuan ${jenis_persetujuan} untuk role ${role_kode}`,
      ipAddress: req.ip
    });

    res.status(201).json({ message: 'Hak persetujuan berhasil ditambahkan.', id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Hak persetujuan ini sudah ada untuk role tersebut.' });
    }
    console.error('Error create approval right:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * DELETE /api/config/approval-rights
 * Hapus hak persetujuan (Super Admin)
 */
router.delete('/approval-rights', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { role_kode, jenis_persetujuan } = req.body;
    if (!role_kode || !jenis_persetujuan) {
      return res.status(400).json({ error: 'role_kode dan jenis_persetujuan wajib diisi.' });
    }
    const pool = getPool();
    const [existing] = await pool.query(
      'SELECT id FROM hak_persetujuan WHERE role_kode = ? AND jenis_persetujuan = ?',
      [role_kode, jenis_persetujuan]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Hak persetujuan tidak ditemukan.' });
    }

    await pool.query('DELETE FROM hak_persetujuan WHERE role_kode = ? AND jenis_persetujuan = ?', [role_kode, jenis_persetujuan]);

    await logAudit({
      userId: req.user.id,
      tabel: 'hak_persetujuan',
      recordId: existing[0].id,
      aksi: 'delete',
      dataSebelum: { role_kode, jenis_persetujuan },
      keterangan: `Mencabut hak persetujuan ${jenis_persetujuan} dari role ${role_kode}`,
      ipAddress: req.ip
    });

    res.json({ message: 'Hak persetujuan berhasil dihapus.' });
  } catch (error) {
    console.error('Error delete approval right:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// HAK AKSES HALAMAN (Super Admin only)
// =============================================

/**
 * GET /api/config/page-access
 * Ambil semua hak akses halaman per role
 */
router.get('/page-access', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, role_kode, menu_path, created_at FROM hak_akses_halaman ORDER BY role_kode, menu_path'
    );
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get page-access:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/config/page-access
 * Beri hak akses halaman ke role
 */
router.post('/page-access', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { role_kode, menu_path } = req.body;
    if (!role_kode || !menu_path) {
      return res.status(400).json({ error: 'role_kode dan menu_path wajib diisi.' });
    }
    const pool = getPool();
    const [result] = await pool.query(
      'INSERT IGNORE INTO hak_akses_halaman (role_kode, menu_path) VALUES (?, ?)',
      [role_kode, menu_path]
    );
    await logAudit({
      userId: req.user.id, tabel: 'hak_akses_halaman', recordId: result.insertId,
      aksi: 'create', dataSesudah: { role_kode, menu_path },
      keterangan: `Memberi akses halaman ${menu_path} ke role ${role_kode}`, ipAddress: req.ip
    });
    res.status(201).json({ message: 'Hak akses berhasil ditambahkan.' });
  } catch (error) {
    console.error('Error post page-access:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * DELETE /api/config/page-access
 * Cabut hak akses halaman dari role (by role_kode + menu_path)
 */
router.delete('/page-access', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { role_kode, menu_path } = req.body;
    if (!role_kode || !menu_path) {
      return res.status(400).json({ error: 'role_kode dan menu_path wajib diisi.' });
    }
    const pool = getPool();
    const [existing] = await pool.query(
      'SELECT id FROM hak_akses_halaman WHERE role_kode = ? AND menu_path = ?',
      [role_kode, menu_path]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Hak akses tidak ditemukan.' });
    }
    await pool.query('DELETE FROM hak_akses_halaman WHERE role_kode = ? AND menu_path = ?', [role_kode, menu_path]);
    await logAudit({
      userId: req.user.id, tabel: 'hak_akses_halaman', recordId: existing[0].id,
      aksi: 'delete', dataSebelum: { role_kode, menu_path },
      keterangan: `Mencabut akses halaman ${menu_path} dari role ${role_kode}`, ipAddress: req.ip
    });
    res.json({ message: 'Hak akses berhasil dicabut.' });
  } catch (error) {
    console.error('Error delete page-access:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// HAK AKSES FITUR / AKSI (Super Admin only)
// =============================================

/**
 * GET /api/config/feature-access
 * Ambil semua hak akses fitur per role
 */
router.get('/feature-access', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, role_kode, fitur_key, created_at FROM hak_akses_fitur ORDER BY role_kode, fitur_key'
    );
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get feature-access:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/config/feature-access
 * Beri hak akses fitur ke role
 */
router.post('/feature-access', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { role_kode, fitur_key } = req.body;
    if (!role_kode || !fitur_key) {
      return res.status(400).json({ error: 'role_kode dan fitur_key wajib diisi.' });
    }
    const pool = getPool();
    await pool.query(
      'INSERT IGNORE INTO hak_akses_fitur (role_kode, fitur_key) VALUES (?, ?)',
      [role_kode, fitur_key]
    );
    await logAudit({
      userId: req.user.id, tabel: 'hak_akses_fitur', aksi: 'create',
      dataSesudah: { role_kode, fitur_key },
      keterangan: `Memberi akses fitur ${fitur_key} ke role ${role_kode}`, ipAddress: req.ip
    });
    res.status(201).json({ message: 'Hak akses fitur berhasil ditambahkan.' });
  } catch (error) {
    console.error('Error post feature-access:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * DELETE /api/config/feature-access
 * Cabut hak akses fitur dari role
 */
router.delete('/feature-access', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { role_kode, fitur_key } = req.body;
    if (!role_kode || !fitur_key) {
      return res.status(400).json({ error: 'role_kode dan fitur_key wajib diisi.' });
    }
    const pool = getPool();
    const [existing] = await pool.query(
      'SELECT id FROM hak_akses_fitur WHERE role_kode = ? AND fitur_key = ?',
      [role_kode, fitur_key]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Hak akses fitur tidak ditemukan.' });
    }
    await pool.query('DELETE FROM hak_akses_fitur WHERE role_kode = ? AND fitur_key = ?', [role_kode, fitur_key]);
    await logAudit({
      userId: req.user.id, tabel: 'hak_akses_fitur', recordId: existing[0].id,
      aksi: 'delete', dataSebelum: { role_kode, fitur_key },
      keterangan: `Mencabut akses fitur ${fitur_key} dari role ${role_kode}`, ipAddress: req.ip
    });
    res.json({ message: 'Hak akses fitur berhasil dicabut.' });
  } catch (error) {
    console.error('Error delete feature-access:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
