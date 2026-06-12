const express = require('express');
const bcrypt = require('bcryptjs');
const { getPool } = require('../database/db');
const { authenticate } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');

const router = express.Router();

/** GET /api/profile - Ambil data profil pengguna yang sedang login */
router.get('/', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(`
      SELECT u.id, u.username, u.email, u.nomor_induk, u.nama_lengkap,
             u.departemen, u.no_telepon,
             od.nilai as role_nama, od.kode as role_kode,
             d.nama as divisi_nama, u.created_at
      FROM users u
      JOIN opsi_dropdown od ON u.role_id = od.id
      LEFT JOIN divisi d ON u.divisi_id = d.id
      WHERE u.id = ?
    `, [req.user.id]);

    if (rows.length === 0) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    res.json({ data: rows[0] });
  } catch (error) {
    console.error('Error get profile:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/profile - Update data diri pengguna yang sedang login */
router.put('/', authenticate, async (req, res) => {
  try {
    const { nama_lengkap, email, no_telepon, departemen } = req.body;
    const pool = getPool();

    const [existing] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (existing.length === 0) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    if (!nama_lengkap || !email) {
      return res.status(400).json({ error: 'Nama lengkap dan email wajib diisi.' });
    }

    await pool.query(
      'UPDATE users SET nama_lengkap = ?, email = ?, no_telepon = ?, departemen = ? WHERE id = ?',
      [nama_lengkap, email, no_telepon || null, departemen || null, req.user.id]
    );

    // Ambil data terbaru untuk dikembalikan ke client
    const [updated] = await pool.query(`
      SELECT u.id, u.username, u.email, u.nomor_induk, u.nama_lengkap,
             u.departemen, u.no_telepon,
             od.nilai as role_nama, od.kode as role_kode,
             d.nama as divisi_nama, u.created_at
      FROM users u
      JOIN opsi_dropdown od ON u.role_id = od.id
      LEFT JOIN divisi d ON u.divisi_id = d.id
      WHERE u.id = ?
    `, [req.user.id]);

    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: req.user.id, aksi: 'update',
      dataSebelum: { nama_lengkap: existing[0].nama_lengkap, email: existing[0].email, no_telepon: existing[0].no_telepon, departemen: existing[0].departemen },
      dataSesudah: { nama_lengkap, email, no_telepon, departemen },
      keterangan: 'Pengguna memperbarui data profil sendiri',
      ipAddress: req.ip
    });

    res.json({ message: 'Profil berhasil diperbarui.', data: updated[0] });
  } catch (error) {
    console.error('Error update profile:', error.message);
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Email sudah digunakan oleh pengguna lain.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/profile/change-password - Ganti password pengguna yang sedang login */
router.put('/change-password', authenticate, async (req, res) => {
  try {
    const { password_lama, password_baru, konfirmasi_password } = req.body;

    if (!password_lama || !password_baru || !konfirmasi_password) {
      return res.status(400).json({ error: 'Semua field password wajib diisi.' });
    }
    if (password_baru !== konfirmasi_password) {
      return res.status(400).json({ error: 'Password baru dan konfirmasi password tidak cocok.' });
    }
    if (password_baru.length < 6) {
      return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    }

    const pool = getPool();
    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const isMatch = await bcrypt.compare(password_lama, rows[0].password_hash);
    if (!isMatch) return res.status(400).json({ error: 'Password lama tidak sesuai.' });

    const hashedPassword = await bcrypt.hash(password_baru, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?',
      [hashedPassword, req.user.id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: req.user.id, aksi: 'update',
      keterangan: 'Pengguna mengganti password sendiri',
      ipAddress: req.ip
    });

    res.json({ message: 'Password berhasil diperbarui.' });
  } catch (error) {
    console.error('Error change password:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
