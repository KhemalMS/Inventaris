-- =============================================
-- Sistem Manajemen Siklus Hidup Aset IT - PLN Batam
-- Database Schema (MySQL)
-- =============================================

CREATE DATABASE IF NOT EXISTS inventaris_pln
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE inventaris_pln;

-- =============================================
-- 1. OPSI_DROPDOWN - Konfigurasi dinamis semua enum
-- =============================================
CREATE TABLE IF NOT EXISTS opsi_dropdown (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kategori VARCHAR(50) NOT NULL COMMENT 'role | satuan | asal_usul | kondisi_aset | tipe_lokasi | tipe_disposal | kondisi_kembali',
  nilai VARCHAR(100) NOT NULL COMMENT 'Nama opsi yang ditampilkan',
  kode VARCHAR(50) NOT NULL COMMENT 'Kode internal unik per kategori',
  urutan INT DEFAULT 0 COMMENT 'Urutan tampilan',
  is_active TINYINT(1) DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_kategori_kode (kategori, kode)
) ENGINE=InnoDB;

-- =============================================
-- 2. USERS - Pengguna sistem
-- =============================================
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(100) NOT NULL UNIQUE,
  nomor_induk VARCHAR(50) NOT NULL UNIQUE COMMENT 'NIK / NIP',
  password_hash VARCHAR(255) NOT NULL,
  failed_login_attempts INT DEFAULT 0,
  lockout_until DATETIME NULL,
  is_locked TINYINT(1) DEFAULT 0,
  nama_lengkap VARCHAR(100) NOT NULL,
  role_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=role',
  departemen VARCHAR(100),
  no_telepon VARCHAR(20),
  session_token VARCHAR(64) NULL COMMENT 'Token sesi aktif - single session control',
  is_active TINYINT(1) DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES opsi_dropdown(id)
) ENGINE=InnoDB;

-- =============================================
-- 3. HAK_PERSETUJUAN - Delegasi approval
-- =============================================
CREATE TABLE IF NOT EXISTS hak_persetujuan (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  jenis_persetujuan VARCHAR(50) NOT NULL COMMENT 'peminjaman | peminjaman_bulk | disposal',
  is_active TINYINT(1) DEFAULT 1,
  ditetapkan_oleh INT COMMENT 'FK ke users (super_admin)',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (ditetapkan_oleh) REFERENCES users(id),
  UNIQUE KEY uk_user_jenis (user_id, jenis_persetujuan)
) ENGINE=InnoDB;

-- =============================================
-- 4. KATEGORI_ASET - Klasifikasi aset
-- =============================================
CREATE TABLE IF NOT EXISTS kategori_aset (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama_kategori VARCHAR(100) NOT NULL UNIQUE,
  tipe_aset ENUM('individual', 'bulk') NOT NULL,
  satuan_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=satuan',
  deskripsi TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (satuan_id) REFERENCES opsi_dropdown(id)
) ENGINE=InnoDB;

-- =============================================
-- 5. LOKASI - Lokasi fisik
-- =============================================
CREATE TABLE IF NOT EXISTS lokasi (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama_lokasi VARCHAR(100) NOT NULL UNIQUE,
  tipe_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=tipe_lokasi',
  alamat TEXT,
  penanggung_jawab VARCHAR(100),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (tipe_id) REFERENCES opsi_dropdown(id)
) ENGINE=InnoDB;

-- =============================================
-- 6. ASET_INDIVIDUAL - Aset per unit (SN unik)
-- =============================================
CREATE TABLE IF NOT EXISTS aset_individual (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_aset VARCHAR(50) NOT NULL UNIQUE COMMENT 'Input manual, harus unik',
  serial_number VARCHAR(100) NOT NULL UNIQUE,
  kategori_id INT NOT NULL,
  nama_aset VARCHAR(150) NOT NULL,
  merek VARCHAR(100),
  model VARCHAR(100),
  spesifikasi TEXT,
  asal_usul_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=asal_usul',
  tanggal_masuk DATE NOT NULL,
  kondisi_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=kondisi_aset',
  catatan_kondisi TEXT,
  lokasi_gudang_id INT,
  foto_aset VARCHAR(255),
  is_deleted TINYINT(1) DEFAULT 0 COMMENT 'Soft delete',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by INT NULL,
  FOREIGN KEY (kategori_id) REFERENCES kategori_aset(id),
  FOREIGN KEY (asal_usul_id) REFERENCES opsi_dropdown(id),
  FOREIGN KEY (kondisi_id) REFERENCES opsi_dropdown(id),
  FOREIGN KEY (lokasi_gudang_id) REFERENCES lokasi(id),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =============================================
-- 7. ASET_BULK - Aset terukur (kabel, dll)
-- =============================================
CREATE TABLE IF NOT EXISTS aset_bulk (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_aset VARCHAR(50) NOT NULL UNIQUE COMMENT 'Input manual, harus unik',
  kategori_id INT NOT NULL,
  nama_aset VARCHAR(150) NOT NULL,
  merek VARCHAR(100),
  spesifikasi TEXT,
  asal_usul_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=asal_usul',
  tanggal_masuk DATE NOT NULL,
  total_stok FLOAT NOT NULL DEFAULT 0,
  stok_tersedia FLOAT NOT NULL DEFAULT 0,
  satuan_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=satuan',
  lokasi_gudang_id INT,
  is_deleted TINYINT(1) DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_by INT NULL,
  FOREIGN KEY (kategori_id) REFERENCES kategori_aset(id),
  FOREIGN KEY (asal_usul_id) REFERENCES opsi_dropdown(id),
  FOREIGN KEY (satuan_id) REFERENCES opsi_dropdown(id),
  FOREIGN KEY (lokasi_gudang_id) REFERENCES lokasi(id),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =============================================
-- 8. PEMINJAMAN - Peminjaman aset individual
-- =============================================
CREATE TABLE IF NOT EXISTS peminjaman (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_peminjaman VARCHAR(50) NOT NULL UNIQUE,
  aset_individual_id INT NOT NULL,
  peminjam_id INT NOT NULL COMMENT 'Auto-fill jika role peminjam',
  diproses_oleh INT COMMENT 'User dengan hak persetujuan',
  tanggal_pinjam DATETIME,
  tanggal_rencana_kembali DATETIME,
  tujuan_peminjaman TEXT,
  lokasi_pemasangan_id INT,
  catatan_lokasi_detail VARCHAR(255) COMMENT 'Rak 3, Slot B2',
  status ENUM('diajukan', 'disetujui', 'aktif', 'dikembalikan', 'ditolak') DEFAULT 'diajukan',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (aset_individual_id) REFERENCES aset_individual(id),
  FOREIGN KEY (peminjam_id) REFERENCES users(id),
  FOREIGN KEY (diproses_oleh) REFERENCES users(id),
  FOREIGN KEY (lokasi_pemasangan_id) REFERENCES lokasi(id)
) ENGINE=InnoDB;

-- =============================================
-- 9. PENGEMBALIAN - Pencatatan kondisi kembali
-- =============================================
CREATE TABLE IF NOT EXISTS pengembalian (
  id INT AUTO_INCREMENT PRIMARY KEY,
  peminjaman_id INT NOT NULL,
  diterima_oleh INT NOT NULL,
  tanggal_kembali DATETIME NOT NULL,
  kondisi_kembali_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=kondisi_kembali',
  catatan_kondisi TEXT COMMENT 'Adaptor hilang, dll',
  status_setelah_kembali_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=kondisi_aset',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (peminjaman_id) REFERENCES peminjaman(id),
  FOREIGN KEY (diterima_oleh) REFERENCES users(id),
  FOREIGN KEY (kondisi_kembali_id) REFERENCES opsi_dropdown(id),
  FOREIGN KEY (status_setelah_kembali_id) REFERENCES opsi_dropdown(id)
) ENGINE=InnoDB;

-- =============================================
-- 10. PEMINJAMAN_BULK - Pemotongan stok aset bulk
-- =============================================
CREATE TABLE IF NOT EXISTS peminjaman_bulk (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_peminjaman VARCHAR(50) NOT NULL UNIQUE,
  aset_bulk_id INT NOT NULL,
  peminjam_id INT NOT NULL COMMENT 'Auto-fill jika login sebagai peminjam',
  diproses_oleh INT COMMENT 'User dengan hak persetujuan',
  jumlah_dipinjam FLOAT NOT NULL COMMENT 'Panjang dalam satuan aset',
  tanggal_pinjam DATETIME,
  tujuan_peminjaman TEXT,
  lokasi_pemasangan_id INT,
  catatan TEXT,
  status ENUM('diajukan', 'disetujui', 'aktif', 'dikembalikan', 'ditolak') DEFAULT 'diajukan',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (aset_bulk_id) REFERENCES aset_bulk(id),
  FOREIGN KEY (peminjam_id) REFERENCES users(id),
  FOREIGN KEY (diproses_oleh) REFERENCES users(id),
  FOREIGN KEY (lokasi_pemasangan_id) REFERENCES lokasi(id)
) ENGINE=InnoDB;

-- =============================================
-- 11. DISPOSAL - Lelang & Pemusnahan
-- =============================================
CREATE TABLE IF NOT EXISTS disposal (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_disposal VARCHAR(50) NOT NULL UNIQUE,
  aset_individual_id INT NOT NULL,
  tipe_disposal_id INT NOT NULL COMMENT 'FK ke opsi_dropdown kategori=tipe_disposal',
  diajukan_oleh INT NOT NULL,
  disetujui_oleh INT COMMENT 'User dengan hak persetujuan disposal',
  tanggal_pengajuan DATETIME NOT NULL,
  tanggal_persetujuan DATETIME,
  tanggal_eksekusi DATETIME,
  nilai_lelang DECIMAL(15,2) COMMENT 'NULL jika pemusnahan',
  nomor_berita_acara VARCHAR(100),
  keterangan TEXT,
  status ENUM('diajukan', 'disetujui', 'ditolak', 'selesai') DEFAULT 'diajukan',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (aset_individual_id) REFERENCES aset_individual(id),
  FOREIGN KEY (tipe_disposal_id) REFERENCES opsi_dropdown(id),
  FOREIGN KEY (diajukan_oleh) REFERENCES users(id),
  FOREIGN KEY (disetujui_oleh) REFERENCES users(id)
) ENGINE=InnoDB;

-- =============================================
-- 12. AUDIT_LOG - Jejak audit
-- =============================================
CREATE TABLE IF NOT EXISTS audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  tabel_terkait VARCHAR(50) NOT NULL,
  record_id INT NOT NULL,
  aksi ENUM('create', 'update', 'delete', 'status_change') NOT NULL,
  data_sebelum JSON,
  data_sesudah JSON,
  keterangan TEXT,
  ip_address VARCHAR(45),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- =============================================
-- 13. USER_NOTIFICATION_READS - Status baca notifikasi
-- =============================================
CREATE TABLE IF NOT EXISTS user_notification_reads (
  user_id INT NOT NULL,
  notification_id VARCHAR(100) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, notification_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
