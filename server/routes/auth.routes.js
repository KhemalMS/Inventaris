const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { getPool } = require('../database/db');
const { authenticate, invalidateSessionCache } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /api/auth/login
 * Login dengan username & password.
 * Membuat session_token baru → sesi lama (device lain) otomatis tidak valid.
 */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }

    const pool = getPool();
    const [users] = await pool.query(
      `SELECT u.id, u.username, u.email, u.nomor_induk, u.password_hash, u.is_locked, u.lockout_until, u.failed_login_attempts, u.must_change_password, u.nama_lengkap, u.departemen, u.no_telepon, u.role_id, od.kode as role_kode, od.nilai as role_nama,
              d.id as divisi_id, d.nama as divisi_nama, d.kode as divisi_kode
       FROM users u
       JOIN opsi_dropdown od ON u.role_id = od.id
       LEFT JOIN divisi d ON u.divisi_id = d.id
       WHERE u.username = ? AND u.is_active = 1`,
      [username]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    const user = users[0];

    // --- Cek Status Lockout ---
    if (user.is_locked) {
      return res.status(403).json({ error: 'Akun Anda telah dikunci demi keamanan sistem. Notifikasi peringatan telah dikirimkan ke dasbor Administrator. Silakan hubungi tim IT untuk pemulihan akun.', is_locked: true });
    }

    if (user.lockout_until && new Date(user.lockout_until) > new Date()) {
      const remainingMs = new Date(user.lockout_until).getTime() - new Date().getTime();
      const remainingMins = Math.ceil(remainingMs / 60000);
      return res.status(429).json({
        error: `Akses ditangguhkan. Silakan coba kembali dalam ${remainingMins} menit.`,
        lockout_until: user.lockout_until
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      const newAttempts = (user.failed_login_attempts || 0) + 1;
      let lockoutUntil = null;
      let isLocked = 0;
      let errMsg = 'Username atau password salah.';
      let statusCode = 401;

      if (newAttempts === 5) { lockoutUntil = new Date(Date.now() + 3 * 60000); errMsg = 'Akses ditangguhkan. Silakan coba kembali dalam 3 menit.'; statusCode = 429; }
      else if (newAttempts === 6) { lockoutUntil = new Date(Date.now() + 5 * 60000); errMsg = 'Akses ditangguhkan. Silakan coba kembali dalam 5 menit.'; statusCode = 429; }
      else if (newAttempts === 7) { lockoutUntil = new Date(Date.now() + 10 * 60000); errMsg = 'Akses ditangguhkan. Silakan coba kembali dalam 10 menit.'; statusCode = 429; }
      else if (newAttempts >= 8) {
        isLocked = 1;
        errMsg = 'Akun Anda telah dikunci demi keamanan sistem. Notifikasi peringatan telah dikirimkan ke dasbor Administrator. Silakan hubungi tim IT untuk pemulihan akun.';
        statusCode = 403;
      }

      await pool.query(
        'UPDATE users SET failed_login_attempts = ?, lockout_until = ?, is_locked = ? WHERE id = ?',
        [newAttempts, lockoutUntil, isLocked, user.id]
      );

      return res.status(statusCode).json({ error: errMsg, is_locked: isLocked === 1, lockout_until: lockoutUntil });
    }

    // --- Password Benar: Reset Lockout State ---
    if (user.failed_login_attempts > 0 || user.lockout_until || user.is_locked) {
      await pool.query(
        'UPDATE users SET failed_login_attempts = 0, lockout_until = NULL, is_locked = 0 WHERE id = ?',
        [user.id]
      );
    }

    // Generate session token baru (unik per login)
    const sessionToken = crypto.randomBytes(32).toString('hex');
    await pool.query('UPDATE users SET session_token = ? WHERE id = ?', [sessionToken, user.id]);
    
    // Invalidate cache di memori agar session baru segera digunakan
    invalidateSessionCache(user.id);

    // --- INTERCEPT: Wajib ganti password jika ditandai oleh admin ---
    if (user.must_change_password) {
      // Beri token sementara khusus (scope terbatas, hanya untuk force-change)
      const tempToken = jwt.sign(
        { id: user.id, scope: 'force_change_password' },
        process.env.JWT_SECRET,
        { expiresIn: '15m' }
      );
      return res.json({
        requires_password_change: true,
        temp_token: tempToken,
        nama_lengkap: user.nama_lengkap
      });
    }
    // --- END INTERCEPT ---

    // Generate JWT — sertakan sessionToken di payload
    const token = jwt.sign(
      {
        id: user.id,
        username: user.username,
        nama_lengkap: user.nama_lengkap,
        role_id: user.role_id,
        role_kode: user.role_kode,
        role_nama: user.role_nama,
        divisi_id:   user.divisi_id   || null,
        divisi_kode: user.divisi_kode || null,
        divisi_nama: user.divisi_nama || null,
        sessionToken   // ← kunci validasi single-session
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    // Ambil hak akses dari database langsung saat login (agar frontend langsung tahu hak aksesnya)
    let allowed_paths = null;
    let allowed_features = null;
    if (user.role_kode !== 'super_admin') {
      const [paths] = await pool.query(
        'SELECT menu_path FROM hak_akses_halaman WHERE role_kode = ?',
        [user.role_kode]
      );
      allowed_paths = paths.map(p => p.menu_path);

      const [features] = await pool.query(
        'SELECT fitur_key FROM hak_akses_fitur WHERE role_kode = ?',
        [user.role_kode]
      );
      allowed_features = features.map(f => f.fitur_key);
    }

    res.json({
      message: 'Login berhasil',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        nomor_induk: user.nomor_induk,
        nama_lengkap: user.nama_lengkap,
        departemen: user.departemen,
        no_telepon: user.no_telepon,
        role_id: user.role_id,
        role_kode: user.role_kode,
        role_nama: user.role_nama,
        divisi_id:   user.divisi_id   || null,
        divisi_kode: user.divisi_kode || null,
        divisi_nama: user.divisi_nama || null,
        allowed_paths,
        allowed_features
      }
    });
  } catch (error) {
    console.error('Error login:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/auth/force-change-password
 * Ganti password sementara (dari token scope force_change_password)
 */
router.post('/force-change-password', async (req, res) => {
  try {
    const { temp_token, new_password, confirm_password } = req.body;
    if (!temp_token || !new_password || !confirm_password) {
      return res.status(400).json({ error: 'Token, password baru, dan konfirmasi wajib diisi.' });
    }
    if (new_password !== confirm_password) {
      return res.status(400).json({ error: 'Password baru dan konfirmasi tidak cocok.' });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
    }

    // Verifikasi temp token
    let payload;
    try {
      payload = jwt.verify(temp_token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Token tidak valid atau sudah kedaluwarsa. Silakan login ulang.' });
    }
    if (payload.scope !== 'force_change_password') {
      return res.status(403).json({ error: 'Token tidak memiliki izin untuk operasi ini.' });
    }

    const pool = getPool();
    const hashedPassword = await bcrypt.hash(new_password, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?',
      [hashedPassword, payload.id]
    );

    const { logAudit } = require('../utils/auditLogger');
    await logAudit({
      userId: payload.id, tabel: 'users', recordId: payload.id, aksi: 'update',
      keterangan: `User mengganti password wajib setelah reset admin`, ipAddress: req.ip
    });

    res.json({ message: 'Password berhasil diperbarui. Silakan login menggunakan password baru Anda.' });
  } catch (error) {
    console.error('Error force-change-password:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/auth/me
 * Ambil data user yang sedang login
 */
router.get('/me', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [users] = await pool.query(
      `SELECT u.id, u.username, u.email, u.nomor_induk, u.nama_lengkap, u.departemen, u.no_telepon,
              u.role_id, od.kode as role_kode, od.nilai as role_nama,
              d.id as divisi_id, d.nama as divisi_nama, d.kode as divisi_kode
       FROM users u
       JOIN opsi_dropdown od ON u.role_id = od.id
       LEFT JOIN divisi d ON u.divisi_id = d.id
       WHERE u.id = ? AND u.is_active = 1`,
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({ error: 'User tidak ditemukan.' });
    }

    const userData = users[0];

    // Super admin punya akses ke semua halaman & fitur (null = tidak dibatasi)
    let allowed_paths = null;
    let allowed_features = null;
    if (userData.role_kode !== 'super_admin') {
      const [paths] = await pool.query(
        'SELECT menu_path FROM hak_akses_halaman WHERE role_kode = ?',
        [userData.role_kode]
      );
      allowed_paths = paths.map(p => p.menu_path);

      const [features] = await pool.query(
        'SELECT fitur_key FROM hak_akses_fitur WHERE role_kode = ?',
        [userData.role_kode]
      );
      allowed_features = features.map(f => f.fitur_key);
    }

    res.json({ user: { ...userData, allowed_paths, allowed_features } });
  } catch (error) {
    console.error('Error get me:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/auth/logout
 * Hapus session token dari database
 */
router.post('/logout', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    await pool.query('UPDATE users SET session_token = NULL WHERE id = ?', [req.user.id]);
    // ✅ Hapus session dari cache agar tidak ada sisa sesi aktif
    invalidateSessionCache(req.user.id);
    res.json({ message: 'Logout berhasil.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/auth/register
 * Pendaftaran akun baru — langsung nonaktif (perlu persetujuan admin/manajemen)
 */
router.post('/register', async (req, res) => {
  try {
    const { username, email, nomor_induk, password, nama_lengkap, departemen, no_telepon } = req.body;

    if (!username || !email || !nomor_induk || !password || !nama_lengkap) {
      return res.status(400).json({ error: 'Username, email, nomor induk, password, dan nama lengkap wajib diisi.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password minimal 6 karakter.' });
    }

    const pool = getPool();

    // Ambil role default: staff (kode = 'staff' atau role terendah)
    const [roles] = await pool.query(
      "SELECT id FROM opsi_dropdown WHERE kategori = 'role' AND kode = 'staff' LIMIT 1"
    );
    // Jika tidak ada role 'staff', ambil role pertama yang bukan super_admin
    let defaultRoleId = roles.length > 0 ? roles[0].id : null;
    if (!defaultRoleId) {
      const [anyRole] = await pool.query(
        "SELECT id FROM opsi_dropdown WHERE kategori = 'role' AND kode != 'super_admin' LIMIT 1"
      );
      if (anyRole.length === 0) return res.status(500).json({ error: 'Konfigurasi role tidak ditemukan.' });
      defaultRoleId = anyRole[0].id;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // is_active = 0 → akun pending menunggu persetujuan
    const [result] = await pool.query(
      `INSERT INTO users (username, email, nomor_induk, password_hash, nama_lengkap, role_id, departemen, no_telepon, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [username, email, nomor_induk, hashedPassword, nama_lengkap, defaultRoleId, departemen || null, no_telepon || null]
    );

    res.status(201).json({ message: 'Pendaftaran berhasil! Akun Anda menunggu persetujuan dari admin. Silakan hubungi admin IT untuk aktivasi.' });
  } catch (error) {
    console.error('Error register:', error.message);
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Username, email, atau nomor induk sudah terdaftar.' });
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * GET /api/auth/pending
 * Daftar akun yang menunggu persetujuan — hanya super_admin & manajemen
 */
router.get('/pending', authenticate, async (req, res) => {
  try {
    if (!['super_admin', 'manajemen'].includes(req.user.role_kode)) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.email, u.nomor_induk, u.nama_lengkap, u.departemen, u.no_telepon, u.created_at,
              od.nilai as role_nama
       FROM users u
       JOIN opsi_dropdown od ON u.role_id = od.id
       WHERE u.is_active = 0
       ORDER BY u.created_at DESC`
    );
    res.json({ data: rows });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/auth/approve/:id
 * Setujui pendaftaran — aktifkan akun & bisa ubah role
 */
router.post('/approve/:id', authenticate, async (req, res) => {
  try {
    if (!['super_admin', 'manajemen'].includes(req.user.role_kode)) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }
    const { role_id } = req.body;
    const pool = getPool();
    const [user] = await pool.query('SELECT * FROM users WHERE id = ? AND is_active = 0', [req.params.id]);
    if (user.length === 0) return res.status(404).json({ error: 'Akun pending tidak ditemukan.' });

    const updateRoleId = role_id || user[0].role_id;
    await pool.query(
      'UPDATE users SET is_active = 1, role_id = ? WHERE id = ?',
      [updateRoleId, req.params.id]
    );

    const { logAudit } = require('../utils/auditLogger');
    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: parseInt(req.params.id), aksi: 'update',
      dataSebelum: { is_active: 0 }, dataSesudah: { is_active: 1, role_id: updateRoleId },
      keterangan: `Menyetujui pendaftaran user: ${user[0].username}`, ipAddress: req.ip
    });

    res.json({ message: `Akun "${user[0].nama_lengkap}" berhasil disetujui dan diaktifkan.` });
  } catch (error) {
    console.error('Error approve:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/auth/reject/:id
 * Tolak & hapus pendaftaran
 */
router.post('/reject/:id', authenticate, async (req, res) => {
  try {
    if (!['super_admin', 'manajemen'].includes(req.user.role_kode)) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }
    const pool = getPool();
    const [user] = await pool.query('SELECT * FROM users WHERE id = ? AND is_active = 0', [req.params.id]);
    if (user.length === 0) return res.status(404).json({ error: 'Akun pending tidak ditemukan.' });

    await pool.query('DELETE FROM users WHERE id = ?', [req.params.id]);

    const { logAudit } = require('../utils/auditLogger');
    await logAudit({
      userId: req.user.id, tabel: 'users', recordId: parseInt(req.params.id), aksi: 'delete',
      dataSebelum: { ...user[0], password_hash: '***' },
      keterangan: `Menolak pendaftaran user: ${user[0].username}`, ipAddress: req.ip
    });

    res.json({ message: `Pendaftaran "${user[0].nama_lengkap}" berhasil ditolak dan dihapus.` });
  } catch (error) {
    console.error('Error reject:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
