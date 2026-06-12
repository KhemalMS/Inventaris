-- Menambahkan kolom foto_aset ke unit_aset_bulk
ALTER TABLE `unit_aset_bulk` ADD COLUMN IF NOT EXISTS `foto_aset` VARCHAR(255) NULL AFTER `catatan`;
