-- =============================================
-- MIGRASI: Tabel Relasi Peminjaman Bulk Units
-- Dibuat: 2026-05-29
-- Deskripsi: Menambahkan tabel peminjaman_bulk_units untuk relasi many-to-many 
--            antara peminjaman_bulk dan unit_aset_bulk.
-- =============================================

-- 1. Buat Tabel Relasi
CREATE TABLE IF NOT EXISTS `peminjaman_bulk_units` (
  `id`                    INT NOT NULL AUTO_INCREMENT,
  `peminjaman_bulk_id`    INT NOT NULL COMMENT 'FK ke peminjaman_bulk',
  `unit_aset_bulk_id`     INT NOT NULL COMMENT 'FK ke unit_aset_bulk',
  `kondisi_dipinjam`      ENUM('utuh', 'parsial') NOT NULL DEFAULT 'utuh',
  `kondisi_dikembalikan`  ENUM('utuh', 'parsial', 'kosong') NULL,
  `tanggal_kembali`       DATETIME NULL,
  
  PRIMARY KEY (`id`),
  INDEX `idx_peminjaman_bulk_id` (`peminjaman_bulk_id`),
  INDEX `idx_unit_aset_bulk_id` (`unit_aset_bulk_id`),
  
  CONSTRAINT `fk_peminjaman_bulk_units_pb`
    FOREIGN KEY (`peminjaman_bulk_id`) REFERENCES `peminjaman_bulk` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
    
  CONSTRAINT `fk_peminjaman_bulk_units_uab`
    FOREIGN KEY (`unit_aset_bulk_id`) REFERENCES `unit_aset_bulk` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Hapus Kolom di Tabel peminjaman_bulk
-- Karena constraint sebelumnya bergantung pada unit_aset_bulk, kita drop foreign key-nya dulu.
ALTER TABLE `peminjaman_bulk`
  DROP FOREIGN KEY `fk_peminjaman_bulk_unit`;

ALTER TABLE `peminjaman_bulk`
  DROP COLUMN `unit_aset_bulk_id`,
  DROP COLUMN `kondisi_dipinjam`,
  DROP COLUMN `kondisi_dikembalikan`;
