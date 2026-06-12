const express = require('express');
const bcrypt = require('bcryptjs');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');

const router = express.Router();

// =============================================
// KATEGORI ASET
// =============================================

/** GET /api/master/kategori */
router.get('/kategori', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(`
      SELECT ka.*
      FROM kategori_aset ka
      WHERE ka.is_deleted = 0
      ORDER BY ka.nama_kategori
    `);
    res.json({ data: rows });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/master/kategori */
router.post('/kategori', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { nama_kategori, deskripsi, tipe_kondisi } = req.body;
    if (!nama_kategori) {
      return res.status(400).json({ error: 'Nama kategori wajib diisi.' });
    }
    const pool = getPool();
    const [result] = await pool.query(
      'INSERT INTO kategori_aset (nama_kategori, deskripsi, tipe_kondisi) VALUES (?, ?, ?)',
      [nama_kategori, deskripsi || null, tipe_kondisi || 'standar']
    );
    await logAudit({ userId: req.user.id, tabel: 'kategori_aset', recordId: result.insertId, aksi: 'create', dataSesudah: req.body, keterangan: `Menambah kategori: ${nama_kategori}`, ipAddress: req.ip });
    res.status(201).json({ message: 'Kategori berhasil ditambahkan.', id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Nama kategori sudah ada.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
})

/** PUT /api/master/kategori/:id */
router.put('/kategori/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { nama_kategori, deskripsi, tipe_kondisi } = req.body;
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM kategori_aset WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

    await pool.query('UPDATE kategori_aset SET nama_kategori = ?, deskripsi = ?, tipe_kondisi = ? WHERE id = ?',
      [nama_kategori || existing[0].nama_kategori, deskripsi ?? existing[0].deskripsi, tipe_kondisi || existing[0].tipe_kondisi || 'standar', req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'kategori_aset', recordId: parseInt(req.params.id), aksi: 'update', dataSebelum: existing[0], dataSesudah: req.body, keterangan: `Mengubah kategori ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Kategori berhasil diperbarui.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/master/kategori/:id */
router.delete('/kategori/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM kategori_aset WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Kategori tidak ditemukan.' });

    // Cek apakah masih ada aset AKTIF yang menggunakan kategori ini
    const [asetCount] = await pool.query('SELECT COUNT(*) as c FROM aset_individual WHERE kategori_id = ? AND is_deleted = 0', [req.params.id]);
    const [bulkCount] = await pool.query('SELECT COUNT(*) as c FROM aset_bulk WHERE kategori_id = ? AND is_deleted = 0', [req.params.id]);
    if (asetCount[0].c > 0 || bulkCount[0].c > 0) {
      return res.status(400).json({ error: `Kategori masih digunakan oleh ${asetCount[0].c + bulkCount[0].c} aset aktif. Hapus atau pindahkan aset tersebut terlebih dahulu.` });
    }

    // Soft delete – tidak melanggar foreign key constraint
    await pool.query('UPDATE kategori_aset SET is_deleted = 1 WHERE id = ?', [req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'kategori_aset', recordId: parseInt(req.params.id), aksi: 'delete', dataSebelum: existing[0], keterangan: `Menghapus kategori: ${existing[0].nama_kategori}`, ipAddress: req.ip });
    res.json({ message: 'Kategori berhasil dihapus.' });
  } catch (error) {
    console.error('Error delete kategori:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// LOKASI
// =============================================

/** GET /api/master/lokasi */
router.get('/lokasi', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(`
      SELECT l.*, od.nilai as tipe_nama, od.kode as tipe_kode
      FROM lokasi l
      JOIN opsi_dropdown od ON l.tipe_id = od.id
      ORDER BY l.nama_lokasi
    `);
    res.json({ data: rows });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/master/lokasi */
router.post('/lokasi', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { nama_lokasi, tipe_id, alamat, penanggung_jawab } = req.body;
    if (!nama_lokasi || !tipe_id) return res.status(400).json({ error: 'Nama lokasi dan tipe wajib diisi.' });

    const pool = getPool();
    const [result] = await pool.query('INSERT INTO lokasi (nama_lokasi, tipe_id, alamat, penanggung_jawab) VALUES (?, ?, ?, ?)',
      [nama_lokasi, tipe_id, alamat || null, penanggung_jawab || null]);
    await logAudit({ userId: req.user.id, tabel: 'lokasi', recordId: result.insertId, aksi: 'create', dataSesudah: req.body, keterangan: `Menambah lokasi: ${nama_lokasi}`, ipAddress: req.ip });
    res.status(201).json({ message: 'Lokasi berhasil ditambahkan.', id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Nama lokasi sudah ada.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/master/lokasi/:id */
router.put('/lokasi/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { nama_lokasi, tipe_id, alamat, penanggung_jawab } = req.body;
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM lokasi WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Lokasi tidak ditemukan.' });

    await pool.query('UPDATE lokasi SET nama_lokasi = ?, tipe_id = ?, alamat = ?, penanggung_jawab = ? WHERE id = ?',
      [nama_lokasi || existing[0].nama_lokasi, tipe_id || existing[0].tipe_id, alamat ?? existing[0].alamat, penanggung_jawab ?? existing[0].penanggung_jawab, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'lokasi', recordId: parseInt(req.params.id), aksi: 'update', dataSebelum: existing[0], dataSesudah: req.body, keterangan: `Mengubah lokasi ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Lokasi berhasil diperbarui.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/master/lokasi/:id */
router.delete('/lokasi/:id', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM lokasi WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Lokasi tidak ditemukan.' });

    // Cek apakah lokasi masih digunakan oleh aset
    const [indivCount] = await pool.query(
      'SELECT COUNT(*) as c FROM aset_individual WHERE lokasi_gudang_id = ? AND is_deleted = 0',
      [req.params.id]
    );
    const [bulkCount] = await pool.query(
      'SELECT COUNT(*) as c FROM aset_bulk WHERE lokasi_gudang_id = ? AND is_deleted = 0',
      [req.params.id]
    );

    if (indivCount[0].c > 0 || bulkCount[0].c > 0) {
      const total = indivCount[0].c + bulkCount[0].c;
      return res.status(400).json({
        error: `Lokasi tidak dapat dihapus karena masih digunakan oleh ${total} aset aktif. Pindahkan aset ke lokasi lain terlebih dahulu.`
      });
    }

    await pool.query('DELETE FROM lokasi WHERE id = ?', [req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'lokasi', recordId: parseInt(req.params.id), aksi: 'delete', dataSebelum: existing[0], keterangan: `Menghapus lokasi: ${existing[0].nama_lokasi}`, ipAddress: req.ip });
    res.json({ message: 'Lokasi berhasil dihapus.' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(400).json({ error: 'Lokasi masih direferensikan oleh data lain dan tidak dapat dihapus.' });
    }
    console.error('Error delete lokasi:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});


// =============================================
// USER MANAGEMENT
// =============================================

/** GET /api/master/users */
router.get('/users', authenticate, requireRole('super_admin', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(`
      SELECT u.id, u.username, u.email, u.nomor_induk, u.nama_lengkap, u.departemen, u.no_telepon, u.is_active,
             u.is_locked, u.lockout_until,
             u.role_id, od.kode as role_kode, od.nilai as role_nama,
             u.divisi_id, d.nama as divisi_nama, d.kode as divisi_kode,
             u.created_at
      FROM users u
      JOIN opsi_dropdown od ON u.role_id = od.id
      LEFT JOIN divisi d ON u.divisi_id = d.id
      ORDER BY u.nama_lengkap
    `);
    res.json({ data: rows });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/master/users - Hanya super_admin & manajemen */
router.post('/users', authenticate, requireRole('super_admin', 'manajemen'), async (req, res) => {
  try {
    const { username, email, nomor_induk, password, nama_lengkap, role_id, divisi_id, departemen, no_telepon } = req.body;
    if (!username || !email || !nomor_induk || !password || !nama_lengkap || !role_id) {
      return res.status(400).json({ error: 'Semua field wajib diisi.' });
    }

    // Hanya super_admin yang bisa membuat user dengan role super_admin
    const pool = getPool();
    const [roleCheck] = await pool.query('SELECT kode FROM opsi_dropdown WHERE id = ?', [role_id]);
    if (roleCheck.length > 0 && roleCheck[0].kode === 'super_admin' && req.user.role_kode !== 'super_admin') {
      return res.status(403).json({ error: 'Hanya Super Admin yang dapat membuat akun Super Admin.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO users (username, email, nomor_induk, password_hash, nama_lengkap, role_id, divisi_id, departemen, no_telepon) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [username, email, nomor_induk, hashedPassword, nama_lengkap, role_id, divisi_id || null, departemen || null, no_telepon || null]
    );
    await logAudit({ userId: req.user.id, tabel: 'users', recordId: result.insertId, aksi: 'create', dataSesudah: { username, email, nomor_induk, nama_lengkap, role_id, divisi_id, departemen }, keterangan: `Menambah user: ${username}`, ipAddress: req.ip });
    res.status(201).json({ message: 'User berhasil ditambahkan.', id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Username, email, atau nomor induk sudah digunakan.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/master/users/:id - super_admin & manajemen */
router.put('/users/:id', authenticate, requireRole('super_admin', 'manajemen'), async (req, res) => {
  try {
    const { email, nomor_induk, nama_lengkap, role_id, divisi_id, departemen, no_telepon, is_active, password } = req.body;
    const pool = getPool();

    // Ambil data user target beserta role_kode-nya
    const [existing] = await pool.query(
      `SELECT u.*, od.kode as role_kode FROM users u JOIN opsi_dropdown od ON u.role_id = od.id WHERE u.id = ?`,
      [req.params.id]
    );
    if (existing.length === 0) return res.status(404).json({ error: 'User tidak ditemukan.' });

    const target = existing[0];

    // Manajemen tidak boleh mengedit akun super_admin
    if (target.role_kode === 'super_admin' && req.user.role_kode !== 'super_admin') {
      return res.status(403).json({ error: 'Manajemen tidak dapat mengedit akun Super Admin.' });
    }

    // Hanya super_admin yang bisa mengubah role
    if (role_id && parseInt(role_id) !== target.role_id && req.user.role_kode !== 'super_admin') {
      return res.status(403).json({ error: 'Hanya Super Admin yang dapat mengubah role pengguna.' });
    }

    // Manajemen tidak boleh menetapkan role super_admin
    if (role_id && req.user.role_kode !== 'super_admin') {
      const [roleCheck] = await pool.query('SELECT kode FROM opsi_dropdown WHERE id = ?', [role_id]);
      if (roleCheck.length > 0 && roleCheck[0].kode === 'super_admin') {
        return res.status(403).json({ error: 'Hanya Super Admin yang dapat menetapkan role Super Admin.' });
      }
    }

    let query = 'UPDATE users SET username = ?, email = ?, nomor_induk = ?, nama_lengkap = ?, role_id = ?, divisi_id = ?, departemen = ?, no_telepon = ?, is_active = ?';
    let params = [
      req.body.username || target.username,
      email || target.email,
      nomor_induk || target.nomor_induk,
      nama_lengkap || target.nama_lengkap,
      role_id || target.role_id,
      divisi_id !== undefined ? (divisi_id || null) : target.divisi_id,
      departemen ?? target.departemen,
      no_telepon ?? target.no_telepon,
      is_active ?? target.is_active
    ];

    if (password) {
      query += ', password_hash = ?';
      params.push(await bcrypt.hash(password, 10));
    }
    query += ' WHERE id = ?';
    params.push(req.params.id);

    await pool.query(query, params);
    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: parseInt(req.params.id), aksi: 'update',
      dataSebelum: { ...target, password_hash: '***' },
      dataSesudah: { username: req.body.username, email, nomor_induk, nama_lengkap, role_id, divisi_id, departemen, is_active },
      keterangan: `Mengubah data user: ${target.username} (oleh ${req.user.role_kode})`,
      ipAddress: req.ip
    });
    res.json({ message: 'Data pengguna berhasil diperbarui.' });
  } catch (error) {
    console.error('Error update user:', error.message);
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Username, email, atau nomor induk sudah digunakan oleh pengguna lain.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/master/users/:id/unlock - Buka kunci akun (Hard Lockout) */
router.post('/users/:id/unlock', authenticate, requireRole('super_admin', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT id, username, nama_lengkap FROM users WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'User tidak ditemukan.' });

    await pool.query(
      'UPDATE users SET is_locked = 0, failed_login_attempts = 0, lockout_until = NULL WHERE id = ?',
      [req.params.id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: existing[0].id, aksi: 'update',
      keterangan: `Membuka kunci (unlock) akun: ${existing[0].username}`, ipAddress: req.ip
    });

    res.json({ message: `Akun ${existing[0].nama_lengkap} berhasil dibuka. Pengguna dapat login kembali.` });
  } catch (error) {
    console.error('Error unlock user:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/master/users/:id - Nonaktifkan user (soft delete). Hanya super_admin & manajemen */
router.delete('/users/:id', authenticate, requireRole('super_admin', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();

    // JOIN dengan opsi_dropdown agar mendapatkan role_kode
    const [existing] = await pool.query(
      `SELECT u.*, od.kode as role_kode
       FROM users u
       JOIN opsi_dropdown od ON u.role_id = od.id
       WHERE u.id = ?`,
      [req.params.id]
    );

    if (existing.length === 0) {
      return res.status(404).json({ error: 'User tidak ditemukan.' });
    }

    const target = existing[0];

    // Tidak boleh hapus diri sendiri (gunakan == agar tidak ada masalah type)
    // eslint-disable-next-line eqeqeq
    if (target.id == req.user.id) {
      return res.status(400).json({ error: 'Tidak dapat menonaktifkan akun Anda sendiri.' });
    }

    // Manajemen tidak boleh menonaktifkan akun super_admin
    if (target.role_kode === 'super_admin' && req.user.role_kode !== 'super_admin') {
      return res.status(403).json({ error: 'Hanya Super Admin yang dapat menonaktifkan akun Super Admin.' });
    }

    // Soft delete: nonaktifkan dan hapus session agar langsung ter-logout
    await pool.query(
      'UPDATE users SET is_active = 0, session_token = NULL WHERE id = ?',
      [target.id]
    );

    await logAudit({
      userId: req.user.id,
      tabel: 'users',
      recordId: target.id,
      aksi: 'delete',
      dataSebelum: { ...target, password_hash: '***' },
      keterangan: `Menonaktifkan user: ${target.username} (${target.role_kode})`,
      ipAddress: req.ip
    });

    res.json({ message: `Pengguna '${target.nama_lengkap}' berhasil dinonaktifkan.` });
  } catch (error) {
    console.error('Error delete user:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server: ' + error.message });
  }
});

/** POST /api/master/users/:id/reset-password - Super Admin me-generate password acak untuk user */
router.post('/users/:id/reset-password', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT id, username, nama_lengkap FROM users WHERE id = ? AND is_active = 1', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'User tidak ditemukan.' });

    const target = existing[0];
    if (target.id === req.user.id) return res.status(400).json({ error: 'Tidak dapat mereset password akun Anda sendiri.' });

    // Generate password acak: 2 huruf besar + 2 angka + 2 huruf kecil + 2 simbol = 8 karakter aman
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghjkmnpqrstuvwxyz';
    const digits = '23456789';
    const symbols = '@#!$%';
    const allChars = upper + lower + digits + symbols;
    const randomChar = (str) => str[Math.floor(Math.random() * str.length)];
    let tempPassword = randomChar(upper) + randomChar(upper) + randomChar(digits) + randomChar(digits) + randomChar(lower) + randomChar(lower) + randomChar(symbols) + randomChar(allChars);
    // Shuffle the password
    tempPassword = tempPassword.split('').sort(() => 0.5 - Math.random()).join('');

    const hashedPassword = await bcrypt.hash(tempPassword, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 1, session_token = NULL WHERE id = ?',
      [hashedPassword, target.id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: target.id, aksi: 'update',
      keterangan: `Reset password oleh admin untuk user: ${target.username}`, ipAddress: req.ip
    });

    res.json({
      message: `Password ${target.nama_lengkap} berhasil direset. Berikan password sementara ini kepada pengguna — ia WAJIB menggantinya saat login berikutnya.`,
      temp_password: tempPassword
    });
  } catch (error) {
    console.error('Error reset-password:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});


// =============================================
// DIVISI
// =============================================

/** GET /api/master/divisi - Daftar divisi (semua role bisa akses untuk dropdown) */
router.get('/divisi', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT * FROM divisi ORDER BY nama');
    res.json({ data: rows });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/master/divisi - Tambah divisi (super_admin only) */
router.post('/divisi', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { nama, kode, deskripsi } = req.body;
    if (!nama || !kode) return res.status(400).json({ error: 'Nama dan kode divisi wajib diisi.' });

    const pool = getPool();
    const [result] = await pool.query(
      'INSERT INTO divisi (nama, kode, deskripsi) VALUES (?, ?, ?)',
      [nama.trim(), kode.trim().toUpperCase(), deskripsi || null]
    );
    await logAudit({ userId: req.user.id, tabel: 'divisi', recordId: result.insertId, aksi: 'CREATE', keterangan: `Menambah divisi: ${nama}`, ipAddress: req.ip });
    res.status(201).json({ message: `Divisi '${nama}' berhasil ditambahkan.` });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Nama atau kode divisi sudah ada.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/master/divisi/:id - Edit divisi (super_admin only) */
router.put('/divisi/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { nama, kode, deskripsi } = req.body;
    if (!nama || !kode) return res.status(400).json({ error: 'Nama dan kode divisi wajib diisi.' });

    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM divisi WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Divisi tidak ditemukan.' });

    await pool.query(
      'UPDATE divisi SET nama = ?, kode = ?, deskripsi = ? WHERE id = ?',
      [nama.trim(), kode.trim().toUpperCase(), deskripsi || null, req.params.id]
    );
    await logAudit({ userId: req.user.id, tabel: 'divisi', recordId: parseInt(req.params.id), aksi: 'UPDATE', keterangan: `Mengubah divisi: ${existing[0].nama} → ${nama}`, ipAddress: req.ip });
    res.json({ message: `Divisi berhasil diperbarui.` });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Nama atau kode divisi sudah digunakan.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/master/divisi/:id - Hapus divisi (super_admin only) */
router.delete('/divisi/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [existing] = await pool.query('SELECT * FROM divisi WHERE id = ?', [req.params.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Divisi tidak ditemukan.' });

    // Cek apakah masih ada user atau aset yang menggunakan divisi ini
    const [[{ jumlah_user }]] = await pool.query('SELECT COUNT(*) as jumlah_user FROM users WHERE divisi_id = ?', [req.params.id]);
    const [[{ jumlah_aset }]] = await pool.query(
      'SELECT (SELECT COUNT(*) FROM aset_individual WHERE divisi_id = ?) + (SELECT COUNT(*) FROM aset_bulk WHERE divisi_id = ?) as jumlah_aset',
      [req.params.id, req.params.id]
    );
    if (jumlah_user > 0 || jumlah_aset > 0) {
      return res.status(409).json({ error: `Divisi masih digunakan oleh ${jumlah_user} pengguna dan ${jumlah_aset} aset.` });
    }

    await pool.query('DELETE FROM divisi WHERE id = ?', [req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'divisi', recordId: parseInt(req.params.id), aksi: 'DELETE', keterangan: `Menghapus divisi: ${existing[0].nama}`, ipAddress: req.ip });
    res.json({ message: `Divisi '${existing[0].nama}' berhasil dihapus.` });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(400).json({ error: 'Divisi ini tidak dapat dihapus karena masih direferensikan oleh data lain.' });
    }
    console.error('Error delete divisi:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/master/divisi/patch-null - Patch semua data NULL ke divisi EOS (super_admin only) */
router.post('/divisi/patch-null', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { target_divisi_id } = req.body;
    const pool = getPool();

    // Ambil divisi tujuan (default: EOS)
    let divisiId = target_divisi_id;
    if (!divisiId) {
      const [eos] = await pool.query(`SELECT id FROM divisi WHERE kode = 'EOS' LIMIT 1`);
      if (eos.length === 0) return res.status(404).json({ error: 'Divisi EOS tidak ditemukan.' });
      divisiId = eos[0].id;
    }

    const [r1] = await pool.query('UPDATE aset_individual SET divisi_id = ? WHERE divisi_id IS NULL', [divisiId]);
    const [r2] = await pool.query('UPDATE aset_bulk SET divisi_id = ? WHERE divisi_id IS NULL', [divisiId]);
    const [r3] = await pool.query('UPDATE users SET divisi_id = ? WHERE divisi_id IS NULL', [divisiId]);

    res.json({
      message: 'Patch selesai.',
      aset_individual: r1.affectedRows,
      aset_bulk: r2.affectedRows,
      users: r3.affectedRows
    });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server: ' + error.message });
  }
});

module.exports = router;
