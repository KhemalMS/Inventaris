-- ==========================================================================
-- AUDIT TRAIL PROTECTION SCRIPT
-- Sistem Inventaris Aset IT — PLN Batam
-- 
-- Tujuan: Membuat MySQL user terbatas yang hanya bisa INSERT ke audit_log,
-- tidak bisa UPDATE atau DELETE, sehingga data audit tidak bisa dimanipulasi.
--
-- Cara penggunaan:
-- 1. Login ke MySQL sebagai root/superuser
-- 2. Ganti 'password_aman_123' dengan password yang kuat
-- 3. Jalankan script ini: mysql -u root -p < audit_log_protection.sql
-- 4. Ubah DB_USER di .env menjadi 'inventaris_app' (user terbatas)
-- ==========================================================================

-- 1. Buat user aplikasi yang terbatas (jika belum ada)
CREATE USER IF NOT EXISTS 'inventaris_app'@'localhost' IDENTIFIED BY 'GANTI_DENGAN_PASSWORD_KUAT';

-- 2. Berikan hak akses lengkap ke semua tabel KECUALI audit_log
GRANT SELECT, INSERT, UPDATE, DELETE ON inventaris_pln.* TO 'inventaris_app'@'localhost';

-- 3. Cabut hak UPDATE dan DELETE khusus dari audit_log
REVOKE UPDATE, DELETE ON inventaris_pln.audit_log FROM 'inventaris_app'@'localhost';

-- 4. Pastikan user hanya bisa INSERT ke audit_log (append-only)
-- SELECT masih diizinkan untuk laporan, INSERT untuk mencatat aktivitas
-- UPDATE dan DELETE: DITOLAK bahkan oleh user app
GRANT SELECT, INSERT ON inventaris_pln.audit_log TO 'inventaris_app'@'localhost';

-- 5. Terapkan perubahan
FLUSH PRIVILEGES;

-- 6. Verifikasi: Tampilkan privilege user baru
SHOW GRANTS FOR 'inventaris_app'@'localhost';

-- ==========================================================================
-- CATATAN PENTING:
-- 
-- Setelah menjalankan script ini:
-- 1. Update server/.env: DB_USER=inventaris_app, DB_PASSWORD=<password_baru>
-- 2. Restart server: node index.js atau npm start
-- 3. User root MySQL sebaiknya TIDAK digunakan oleh aplikasi di production
--
-- Untuk menghapus user (jika perlu reset):
--   DROP USER IF EXISTS 'inventaris_app'@'localhost';
-- ==========================================================================
