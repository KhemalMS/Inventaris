CREATE TABLE IF NOT EXISTS `perbaikan_bulk` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `kode_perbaikan` VARCHAR(50) NOT NULL UNIQUE,
  `aset_bulk_id` INT NOT NULL,
  `jenis_perbaikan` ENUM('internal', 'eksternal') NOT NULL DEFAULT 'eksternal',
  `nama_vendor` VARCHAR(255) NULL,
  `kontak_vendor` VARCHAR(50) NULL,
  `estimasi_biaya` DECIMAL(15,2) NULL,
  `biaya_aktual` DECIMAL(15,2) NULL,
  `status` ENUM('antrian', 'dalam_proses', 'selesai', 'tidak_dapat_diperbaiki') NOT NULL DEFAULT 'antrian',
  `foto_sebelum` VARCHAR(255) NULL,
  `foto_sesudah` VARCHAR(255) NULL,
  `catatan_hasil` TEXT NULL,
  `diproses_oleh` INT NULL,
  `tanggal_masuk_servis` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `tanggal_selesai_servis` DATETIME NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`aset_bulk_id`) REFERENCES `aset_bulk`(`id`),
  FOREIGN KEY (`diproses_oleh`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  INDEX(`status`),
  INDEX(`aset_bulk_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `perbaikan_bulk_units` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `perbaikan_bulk_id` INT NOT NULL,
  `unit_aset_bulk_id` INT NOT NULL,
  `kondisi_sebelum` ENUM('utuh', 'parsial', 'kosong', 'dipinjam') NOT NULL,
  `kondisi_sesudah` ENUM('utuh', 'parsial', 'kosong', 'dipinjam') NULL,
  FOREIGN KEY (`perbaikan_bulk_id`) REFERENCES `perbaikan_bulk`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`unit_aset_bulk_id`) REFERENCES `unit_aset_bulk`(`id`),
  INDEX(`perbaikan_bulk_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
