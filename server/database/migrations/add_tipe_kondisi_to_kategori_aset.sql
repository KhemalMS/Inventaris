-- Migration: Tambah kolom tipe_kondisi ke tabel kategori_aset
-- Tujuan: Membedakan kategori aset 'standar' (Baik/Rusak) dari 'berisi' (Utuh/Parsial/Kosong)
-- File: server/database/migrations/add_tipe_kondisi_to_kategori_aset.sql

ALTER TABLE kategori_aset
  ADD COLUMN IF NOT EXISTS tipe_kondisi ENUM('standar', 'berisi') NOT NULL DEFAULT 'standar'
  AFTER deskripsi;

-- Keterangan nilai:
-- 'standar' : Aset elektronik/mekanik → kondisi: Tersedia / Rusak Ringan / Rusak Berat
-- 'berisi'  : Aset dengan isi (freon, tabung pemadam, gas) → kondisi: Utuh / Parsial / Kosong
