-- =============================================
-- ROLLBACK: Hapus Fitur Unit Fisik Aset Bulk
-- Dibuat: 2026-06-03
-- Deskripsi: Menghapus tabel unit_aset_bulk beserta tabel relasi
--            dan kolom stok kondisi dari aset_bulk.
--            Aset massal kembali ke model berbasis kuantitas (float).
-- =============================================

USE inventaris_pln;

SET FOREIGN_KEY_CHECKS = 0;

-- Hapus tabel anak terlebih dahulu (ada FK ke unit_aset_bulk)
DROP TABLE IF EXISTS perbaikan_bulk_units;
DROP TABLE IF EXISTS peminjaman_bulk_units;
DROP TABLE IF EXISTS unit_aset_bulk;

SET FOREIGN_KEY_CHECKS = 1;

-- Hapus kolom stok kondisi dari aset_bulk (jika masih ada)
ALTER TABLE aset_bulk
  DROP COLUMN IF EXISTS stok_utuh,
  DROP COLUMN IF EXISTS stok_parsial,
  DROP COLUMN IF EXISTS stok_kosong,
  DROP COLUMN IF EXISTS stok_dipinjam;

-- Pastikan stok_tersedia masih ada (sudah ada di schema asli)
-- Tidak perlu ALTER — kolom ini sudah ada dari awal.

SELECT 'Rollback selesai. Tabel unit_aset_bulk dan kolom stok kondisi telah dihapus.' AS status;
