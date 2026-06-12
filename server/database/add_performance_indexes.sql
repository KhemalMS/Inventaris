-- ============================================================
-- Migration: Tambah Indeks untuk Optimasi Query Performa
-- Dibuat: 2026-05-27
-- Tujuan: Mempercepat query filter yang sering digunakan di
--         asset.routes.js, dashboard.routes.js, dll.
-- 
-- CARA JALANKAN:
--   mysql -u root -p inventaris_pln < add_performance_indexes.sql
-- atau copy-paste di MySQL Workbench / phpMyAdmin
-- ============================================================

-- CATATAN: Gunakan IF NOT EXISTS agar aman dijalankan ulang
-- MySQL 8.0+ mendukung CREATE INDEX IF NOT EXISTS
-- Untuk MySQL 5.7, uncomment versi ALTER TABLE di bawah

-- ── Tabel: aset_individual ────────────────────────────────────────────────────
-- Query yang sering filter: is_deleted, status_persetujuan, kondisi_id, kategori_id, divisi_id
ALTER TABLE aset_individual
  ADD INDEX IF NOT EXISTS idx_ai_filter        (is_deleted, status_persetujuan),
  ADD INDEX IF NOT EXISTS idx_ai_kondisi       (kondisi_id),
  ADD INDEX IF NOT EXISTS idx_ai_kategori      (kategori_id),
  ADD INDEX IF NOT EXISTS idx_ai_divisi        (divisi_id),
  ADD INDEX IF NOT EXISTS idx_ai_created_by    (created_by);

-- ── Tabel: aset_bulk ──────────────────────────────────────────────────────────
ALTER TABLE aset_bulk
  ADD INDEX IF NOT EXISTS idx_ab_filter        (is_deleted, status_persetujuan),
  ADD INDEX IF NOT EXISTS idx_ab_divisi        (divisi_id),
  ADD INDEX IF NOT EXISTS idx_ab_created_by    (created_by);

-- ── Tabel: peminjaman ─────────────────────────────────────────────────────────
-- Query: WHERE status = ? / WHERE status IN (...)
-- Query: WHERE aset_individual_id = ?
-- Query: WHERE tanggal_rencana_kembali < CURDATE()
ALTER TABLE peminjaman
  ADD INDEX IF NOT EXISTS idx_p_status         (status),
  ADD INDEX IF NOT EXISTS idx_p_aset           (aset_individual_id),
  ADD INDEX IF NOT EXISTS idx_p_due_date       (tanggal_rencana_kembali),
  ADD INDEX IF NOT EXISTS idx_p_peminjam       (peminjam_id);

-- ── Tabel: peminjaman_bulk ────────────────────────────────────────────────────
ALTER TABLE peminjaman_bulk
  ADD INDEX IF NOT EXISTS idx_pb_status        (status),
  ADD INDEX IF NOT EXISTS idx_pb_aset          (aset_bulk_id),
  ADD INDEX IF NOT EXISTS idx_pb_peminjam      (peminjam_id);

-- ── Tabel: booking_aset ───────────────────────────────────────────────────────
-- Query: WHERE status = ? AND tipe_aset = ? AND aset_id = ?
-- Query: WHERE status = 'aktif' AND tanggal_mulai >= CURDATE()
ALTER TABLE booking_aset
  ADD INDEX IF NOT EXISTS idx_ba_status_tipe   (status, tipe_aset, aset_id),
  ADD INDEX IF NOT EXISTS idx_ba_tanggal       (tanggal_mulai, tanggal_selesai),
  ADD INDEX IF NOT EXISTS idx_ba_diproses_oleh (diproses_oleh);

-- ── Tabel: audit_log ──────────────────────────────────────────────────────────
-- Query: WHERE tabel_terkait = ? ORDER BY created_at DESC
-- Query: WHERE user_id = ? ORDER BY created_at DESC
-- Query: WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
ALTER TABLE audit_log
  ADD INDEX IF NOT EXISTS idx_al_tabel_date    (tabel_terkait, created_at),
  ADD INDEX IF NOT EXISTS idx_al_user_date     (user_id, created_at),
  ADD INDEX IF NOT EXISTS idx_al_aksi          (aksi);

-- ── Tabel: disposal ───────────────────────────────────────────────────────────
ALTER TABLE disposal
  ADD INDEX IF NOT EXISTS idx_d_status         (status),
  ADD INDEX IF NOT EXISTS idx_d_aset_ind       (aset_individual_id),
  ADD INDEX IF NOT EXISTS idx_d_aset_bulk      (aset_bulk_id);

-- ── Tabel: perbaikan_aset ─────────────────────────────────────────────────────
ALTER TABLE perbaikan_aset
  ADD INDEX IF NOT EXISTS idx_pa_status        (status),
  ADD INDEX IF NOT EXISTS idx_pa_aset          (aset_individual_id);

-- ── Tabel: user_notification_reads ───────────────────────────────────────────
-- Dicek setiap kali endpoint /api/notifications dipanggil
ALTER TABLE user_notification_reads
  ADD INDEX IF NOT EXISTS idx_unr_user         (user_id);

-- ── Tabel: users ──────────────────────────────────────────────────────────────
-- Auth middleware query: WHERE id = ? / WHERE is_locked = 1
ALTER TABLE users
  ADD INDEX IF NOT EXISTS idx_u_locked         (is_locked),
  ADD INDEX IF NOT EXISTS idx_u_divisi         (divisi_id);

-- ── Tabel: opsi_dropdown ─────────────────────────────────────────────────────
-- Sering digunakan dengan WHERE kategori = ? AND is_active = 1
ALTER TABLE opsi_dropdown
  ADD INDEX IF NOT EXISTS idx_od_kategori      (kategori, is_active);

-- ── Verifikasi hasil ──────────────────────────────────────────────────────────
-- Jalankan query ini untuk melihat semua index yang ada:
-- SHOW INDEX FROM aset_individual;
-- SHOW INDEX FROM peminjaman;
-- SHOW INDEX FROM audit_log;
