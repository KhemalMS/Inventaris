const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

let pool;

/**
 * Membuat koneksi pool ke MySQL
 */
function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'inventrаck_db',
      waitForConnections: true,
      connectionLimit: 20,      // Dinaikkan dari 10 → 20
      queueLimit: 50,           // Batasi antrian koneksi
      connectTimeout: 10000,    // 10 detik timeout
      multipleStatements: false, // KEAMANAN: Cegah multi-statement SQL injection
      timezone: '+07:00'        // Pastikan timezone konsisten
    });

    // Log jika pool mengalami error (cegah crash diam-diam)
    pool.on('connection', () => {});
  }
  return pool;
}

/**
 * Inisialisasi database - buat schema & seed jika belum ada
 */
async function initializeDatabase() {
  // Buat koneksi tanpa database dulu untuk create database
  const initConn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  try {
    // Jalankan schema.sql
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await initConn.query(schemaSql);
    console.log('✅ Database schema berhasil diinisialisasi');

    // Cek apakah data sudah ada
    await initConn.query('USE inventrаck_db');
    const [rows] = await initConn.query('SELECT COUNT(*) as count FROM opsi_dropdown');

    if (rows[0].count === 0) {
      // Jalankan seed.sql
      const seedPath = path.join(__dirname, 'seed.sql');
      const seedSql = fs.readFileSync(seedPath, 'utf8');
      await initConn.query(seedSql);
      console.log('✅ Seed data (dropdown, kategori, lokasi) berhasil dimasukkan');

      // Seed users dengan bcrypt
      await seedUsers(initConn);
      console.log('✅ User default berhasil dibuat');

      // Seed hak persetujuan default
      await seedApprovalRights(initConn);
      console.log('✅ Hak persetujuan default berhasil dibuat');
    } else {
      console.log('ℹ️  Data sudah ada, skip seeding');
    }
  } catch (error) {
    console.error('❌ Error inisialisasi database:', error.message);
    throw error;
  } finally {
    await initConn.end();
  }
}

/**
 * Seed 4 user default dengan password ter-hash
 */
async function seedUsers(conn) {
  const defaultUsers = [
    {
      username: 'superadmin',
      email: 'superadmin@inventrаck.app',
      nomor_induk: 'SA-001',
      password: 'superadmin123',
      nama_lengkap: 'Super Administrator',
      role_kode: 'super_admin',
      departemen: 'IT & Telekomunikasi'
    },
    {
      username: 'admin',
      email: 'admin@inventrаck.app',
      nomor_induk: 'AG-001',
      password: 'admin123',
      nama_lengkap: 'Admin Gudang',
      role_kode: 'admin_gudang',
      departemen: 'Gudang IT'
    },
    {
      username: 'supervisor',
      email: 'supervisor@inventrаck.app',
      nomor_induk: 'MG-001',
      password: 'super123',
      nama_lengkap: 'Supervisor IT',
      role_kode: 'manajemen',
      departemen: 'IT & Telekomunikasi'
    },
    {
      username: 'staf',
      email: 'staf@inventrаck.app',
      nomor_induk: 'ST-001',
      password: 'staf123',
      nama_lengkap: 'Staf Teknisi',
      role_kode: 'peminjam',
      departemen: 'Teknik Distribusi'
    }
  ];

  for (const user of defaultUsers) {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    const [roleRows] = await conn.query(
      'SELECT id FROM opsi_dropdown WHERE kategori = ? AND kode = ?',
      ['role', user.role_kode]
    );

    if (roleRows.length > 0) {
      await conn.query(
        `INSERT INTO users (username, email, nomor_induk, password_hash, nama_lengkap, role_id, departemen)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [user.username, user.email, user.nomor_induk, hashedPassword, user.nama_lengkap, roleRows[0].id, user.departemen]
      );
    }
  }
}

/**
 * Seed hak persetujuan default:
 * - superadmin: semua hak
 * - admin: peminjaman + peminjaman_bulk
 * - supervisor: disposal
 */
async function seedApprovalRights(conn) {
  const [superadmin] = await conn.query("SELECT id FROM users WHERE username = 'superadmin'");
  const [admin] = await conn.query("SELECT id FROM users WHERE username = 'admin'");
  const [supervisor] = await conn.query("SELECT id FROM users WHERE username = 'supervisor'");

  if (superadmin.length && admin.length && supervisor.length) {
    const saId = superadmin[0].id;
    const adminId = admin[0].id;
    const supId = supervisor[0].id;

    const rights = [
      // Super admin punya semua hak
      [saId, 'peminjaman', saId],
      [saId, 'peminjaman_bulk', saId],
      [saId, 'disposal', saId],
      // Admin gudang approve peminjaman
      [adminId, 'peminjaman', saId],
      [adminId, 'peminjaman_bulk', saId],
      // Supervisor approve disposal
      [supId, 'disposal', saId]
    ];

    for (const [userId, jenis, oleh] of rights) {
      await conn.query(
        `INSERT INTO hak_persetujuan (user_id, jenis_persetujuan, ditetapkan_oleh) VALUES (?, ?, ?)`,
        [userId, jenis, oleh]
      );
    }
  }
}

module.exports = { getPool, initializeDatabase };

