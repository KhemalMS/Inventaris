-- Migration: Konsolidasi kondisi tersedia dan tambah kondisi aset berisi
-- Tujuan: Sederhanakan "Tersedia - Baru" dan "Tersedia - Lama" menjadi satu "Tersedia",
--         tambahkan kondisi Utuh/Parsial/Kosong untuk aset berisi (freon, tabung pemadam, dll)
-- File: server/database/migrations/konsolidasi_kondisi_tersedia.sql

-- 1. Ubah label tersedia_baru menjadi "Tersedia" saja (satu pilihan tersedia)
UPDATE opsi_dropdown
  SET nilai = 'Tersedia', urutan = 1
  WHERE kategori = 'kondisi_aset' AND kode = 'tersedia_baru';

-- 2. Sembunyikan tersedia_lama dari semua dropdown (is_active = 0)
--    CATATAN: Kode tidak dihapus agar backward compatible dengan aset lama dan
--             business logic di loan/booking routes yang masih cek:
--             kode IN ('tersedia_baru', 'tersedia_lama')
UPDATE opsi_dropdown
  SET is_active = 0
  WHERE kategori = 'kondisi_aset' AND kode = 'tersedia_lama';

-- 3. Perbarui label rusak_berat agar lebih ringkas
UPDATE opsi_dropdown
  SET nilai = 'Rusak Berat'
  WHERE kategori = 'kondisi_aset' AND kode = 'rusak_berat';

-- 4. Tambahkan tiga kondisi baru untuk aset berisi (freon, tabung pemadam, gas, dll)
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan)
  SELECT 'kondisi_aset', 'Utuh',    'utuh',    9
  WHERE NOT EXISTS (SELECT 1 FROM opsi_dropdown WHERE kategori = 'kondisi_aset' AND kode = 'utuh');

INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan)
  SELECT 'kondisi_aset', 'Parsial', 'parsial', 10
  WHERE NOT EXISTS (SELECT 1 FROM opsi_dropdown WHERE kategori = 'kondisi_aset' AND kode = 'parsial');

INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan)
  SELECT 'kondisi_aset', 'Kosong',  'kosong',  11
  WHERE NOT EXISTS (SELECT 1 FROM opsi_dropdown WHERE kategori = 'kondisi_aset' AND kode = 'kosong');
