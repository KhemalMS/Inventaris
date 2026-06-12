const jwt = require('jsonwebtoken');
const { getPool } = require('../database/db');
require('dotenv').config();

/**
 * Session Cache in-memory
 * 
 * Cache ini menghindari 1 DB query per request untuk validasi session.
 * Setiap entry menyimpan: session_token, divisi_id, dll + expiry timestamp.
 * Cache dihapus saat: logout, ganti password, atau TTL habis (5 menit).
 * 
 * Struktur: Map<userId, { session_token, divisi_id, ..., expiry }>
 */
const SESSION_CACHE = new Map();
const SESSION_CACHE_TTL = 5 * 60 * 1000; // 5 menit

/**
 * Hapus satu entri dari session cache (dipanggil saat logout / ganti password)
 */
function invalidateSessionCache(userId) {
  SESSION_CACHE.delete(userId);
}

/**
 * Hapus semua entri dari session cache (untuk kebutuhan admin)
 */
function clearSessionCache() {
  SESSION_CACHE.clear();
}

/**
 * Middleware: Verifikasi JWT token + validasi single-session
 * ✅ OPTIMASI: Session di-cache in-memory selama 5 menit
 *
 * Alur:
 * 1. Decode JWT → ambil sessionToken dari payload
 * 2. Cek cache: jika HIT dan session_token cocok → langsung next() (tanpa DB)
 * 3. Jika MISS → query DB, simpan ke cache, lanjutkan
 * 4. Jika session_token tidak cocok → 401 SESSION_REPLACED, hapus cache
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token tidak ditemukan. Silakan login terlebih dahulu.' });
  }

  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ error: 'Token tidak valid atau sudah kadaluarsa.' });
  }

  // Validasi single-session + ambil data divisi
  if (decoded.sessionToken) {
    try {
      const now = Date.now();
      const cached = SESSION_CACHE.get(decoded.id);

      if (cached && cached.expiry > now) {
        // ✅ Cache HIT — validasi session token dari cache (0 DB query)
        if (cached.session_token !== decoded.sessionToken) {
          SESSION_CACHE.delete(decoded.id);
          return res.status(401).json({
            error: 'Sesi Anda telah berakhir karena akun ini login dari perangkat lain.',
            code: 'SESSION_REPLACED'
          });
        }
        decoded.divisi_id   = cached.divisi_id;
        decoded.divisi_kode = cached.divisi_kode;
        decoded.divisi_nama = cached.divisi_nama;
      } else {
        // Cache MISS — query DB dan simpan ke cache
        const pool = getPool();
        const [rows] = await pool.query(
          `SELECT u.session_token, u.divisi_id, d.kode AS divisi_kode, d.nama AS divisi_nama
           FROM users u LEFT JOIN divisi d ON u.divisi_id = d.id
           WHERE u.id = ? AND u.is_active = 1`,
          [decoded.id]
        );

        if (rows.length === 0) {
          return res.status(401).json({ error: 'Akun tidak ditemukan atau tidak aktif.' });
        }

        if (rows[0].session_token !== decoded.sessionToken) {
          SESSION_CACHE.delete(decoded.id); // Pastikan cache lama dihapus
          if (rows[0].session_token === null) {
            return res.status(401).json({
              error: 'Sesi Anda telah berakhir.',
              code: 'SESSION_LOGGED_OUT'
            });
          }
          return res.status(401).json({
            error: 'Sesi Anda telah berakhir karena akun ini login dari perangkat lain.',
            code: 'SESSION_REPLACED'
          });
        }

        // Simpan ke cache
        SESSION_CACHE.set(decoded.id, {
          session_token: rows[0].session_token,
          divisi_id:     rows[0].divisi_id,
          divisi_kode:   rows[0].divisi_kode,
          divisi_nama:   rows[0].divisi_nama,
          expiry:        now + SESSION_CACHE_TTL,
        });

        decoded.divisi_id   = rows[0].divisi_id;
        decoded.divisi_kode = rows[0].divisi_kode;
        decoded.divisi_nama = rows[0].divisi_nama;
      }
    } catch (dbError) {
      console.error('Error validasi session:', dbError.message);
      return res.status(500).json({ error: 'Terjadi kesalahan server.' });
    }
  } else {
    // Token lama tanpa sessionToken: ambil divisi saja (tanpa cache — kasus ini jarang)
    try {
      const pool = getPool();
      const [userRows] = await pool.query(
        'SELECT u.divisi_id, d.kode AS divisi_kode, d.nama AS divisi_nama FROM users u LEFT JOIN divisi d ON u.divisi_id = d.id WHERE u.id = ?',
        [decoded.id]
      );
      if (userRows.length > 0) {
        decoded.divisi_id   = userRows[0].divisi_id;
        decoded.divisi_kode = userRows[0].divisi_kode;
        decoded.divisi_nama = userRows[0].divisi_nama;
      }
    } catch (dbError) {
      console.error('Error ambil divisi user:', dbError.message);
    }
  }

  req.user = decoded;
  next();
}

/**
 * Middleware: Cek role pengguna
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Tidak terautentikasi.' });
    }

    if (req.user.role_kode === 'super_admin') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role_kode)) {
      return res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk fitur ini.' });
    }

    next();
  };
}

/**
 * Middleware: Cek hak persetujuan
 * ✅ FIX: Query menggunakan user_id (bukan role_kode yang tidak ada di tabel ini)
 */
function requireApproval(jenisPersetujuan) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Tidak terautentikasi.' });
    }

    if (req.user.role_kode === 'super_admin') {
      return next();
    }

    try {
      const pool = getPool();
      const [rows] = await pool.query(
        `SELECT id FROM hak_persetujuan 
         WHERE user_id = ? AND jenis_persetujuan = ? AND is_active = 1`,
        [req.user.id, jenisPersetujuan]
      );

      if (rows.length === 0) {
        return res.status(403).json({ error: 'Anda tidak memiliki hak persetujuan untuk aksi ini.' });
      }

      next();
    } catch (error) {
      console.error('Error cek hak persetujuan:', error.message);
      return res.status(500).json({ error: 'Terjadi kesalahan server.' });
    }
  };
}

module.exports = { authenticate, requireRole, requireApproval, invalidateSessionCache, clearSessionCache };
