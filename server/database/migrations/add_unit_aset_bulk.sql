-- =============================================
-- MIGRASI: Fitur Unit Aset Bulk (per-unit tracking)
-- Dibuat: 2026-05-29
-- Deskripsi: Menambahkan tabel unit_aset_bulk dan kolom stok kondisi
--            ke aset_bulk & peminjaman_bulk untuk tracking per-unit.
-- =============================================

-- CATATAN: Jalankan file ini hanya SEKALI pada database produksi/staging.
-- Untuk rollback, gunakan script terpisah (tidak disertakan di sini).

-- -------------------------------------------------
-- 1. CREATE TABLE unit_aset_bulk
--    Merepresentasikan satu unit fisik dari sebuah aset bulk.
--    Contoh kode_unit: FR32-001, FR32-002, dst.
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS `unit_aset_bulk` (
  `id`            INT           NOT NULL AUTO_INCREMENT,
  `aset_bulk_id`  INT           NOT NULL COMMENT 'FK ke aset_bulk.id',
  `kode_unit`     VARCHAR(50)   NOT NULL COMMENT 'Kode unik per unit, misal FR32-001',
  `kondisi`       ENUM('utuh','parsial','kosong','dipinjam') NOT NULL DEFAULT 'utuh',
  `catatan`       TEXT          NULL,
  `is_deleted`    TINYINT(1)    NOT NULL DEFAULT 0,
  `created_at`    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_by`    INT           NULL COMMENT 'FK ke users.id, NULL jika user dihapus',

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_kode_unit` (`kode_unit`),
  INDEX `idx_aset_bulk_id` (`aset_bulk_id`),
  INDEX `idx_kondisi` (`kondisi`),

  CONSTRAINT `fk_unit_aset_bulk_aset`
    FOREIGN KEY (`aset_bulk_id`) REFERENCES `aset_bulk` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,

  CONSTRAINT `fk_unit_aset_bulk_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Satu baris = satu unit fisik dari aset bulk yang dapat dilacak kondisinya';


-- -------------------------------------------------
-- 2. ALTER TABLE aset_bulk
--    Tambahkan kolom penghitung stok per kondisi.
--    TIDAK menghapus stok_tersedia & total_stok agar kode lama tetap berjalan.
-- -------------------------------------------------
ALTER TABLE `aset_bulk`
  ADD COLUMN IF NOT EXISTS `stok_utuh`     INT NOT NULL DEFAULT 0 COMMENT 'Jumlah unit berkondisi utuh'       AFTER `stok_tersedia`,
  ADD COLUMN IF NOT EXISTS `stok_parsial`  INT NOT NULL DEFAULT 0 COMMENT 'Jumlah unit berkondisi parsial'    AFTER `stok_utuh`,
  ADD COLUMN IF NOT EXISTS `stok_kosong`   INT NOT NULL DEFAULT 0 COMMENT 'Jumlah unit berkondisi kosong'     AFTER `stok_parsial`,
  ADD COLUMN IF NOT EXISTS `stok_dipinjam` INT NOT NULL DEFAULT 0 COMMENT 'Jumlah unit sedang dipinjam'       AFTER `stok_kosong`;


-- -------------------------------------------------
-- 3. ALTER TABLE peminjaman_bulk
--    Tambahkan kolom untuk menghubungkan peminjaman dengan unit fisik tertentu
--    dan mencatat kondisi saat dipinjam/dikembalikan.
-- -------------------------------------------------
ALTER TABLE `peminjaman_bulk`
  ADD COLUMN IF NOT EXISTS `unit_aset_bulk_id`    INT  NULL
    COMMENT 'FK ke unit_aset_bulk.id, diisi saat peminjaman per-unit'
    AFTER `jumlah_dipinjam`,
  ADD COLUMN IF NOT EXISTS `kondisi_dipinjam`     ENUM('utuh','parsial') NULL
    COMMENT 'Kondisi unit saat dipinjam'
    AFTER `unit_aset_bulk_id`,
  ADD COLUMN IF NOT EXISTS `kondisi_dikembalikan` ENUM('utuh','parsial','kosong') NULL
    COMMENT 'Kondisi unit saat dikembalikan'
    AFTER `kondisi_dipinjam`;

-- Tambahkan FK terpisah (jika kolom berhasil ditambahkan)
-- Gunakan nama constraint yang unik agar tidak konflik jika dijalankan ulang
ALTER TABLE `peminjaman_bulk`
  ADD CONSTRAINT `fk_peminjaman_bulk_unit`
    FOREIGN KEY (`unit_aset_bulk_id`) REFERENCES `unit_aset_bulk` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- -------------------------------------------------
-- Selesai. Verifikasi dengan:
--   DESCRIBE unit_aset_bulk;
--   SHOW COLUMNS FROM aset_bulk LIKE 'stok_%';
--   SHOW COLUMNS FROM peminjaman_bulk LIKE 'unit_%';
--   SHOW COLUMNS FROM peminjaman_bulk LIKE 'kondisi_%';
-- -------------------------------------------------
