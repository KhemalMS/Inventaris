-- =============================================
-- Database Views untuk Inventaris PLN
-- =============================================

USE inventaris_pln;

-- 1. View Booking Lengkap
-- Menyederhanakan IF(tipe_aset...) dan JOIN untuk tabel booking_aset
CREATE OR REPLACE VIEW view_booking_lengkap AS
SELECT 
    b.*,
    IF(b.tipe_aset = 'individual', ai.divisi_id, ab.divisi_id) AS aset_divisi_id,
    IF(b.tipe_aset = 'individual', ai.nama_aset, ab.nama_aset) AS nama_aset,
    IF(b.tipe_aset = 'individual', ai.kode_aset, ab.kode_aset) AS kode_aset,
    IF(b.tipe_aset = 'individual', ai.serial_number, NULL) AS serial_number,
    IF(b.tipe_aset = 'individual', ai.foto_aset, ab.foto_aset) AS foto_aset,
    IF(b.tipe_aset = 'individual', ai.spesifikasi, ab.spesifikasi) AS spesifikasi,
    IF(b.tipe_aset = 'individual', ka_i.nama_kategori, ka_b.nama_kategori) AS nama_kategori,
    IF(b.tipe_aset = 'individual', od_i.nilai, NULL) AS kondisi_nama,
    IF(b.tipe_aset = 'individual', ai.kategori_id, ab.kategori_id) AS kategori_id,
    ub.nama_lengkap AS nama_pembuat,
    ub.username AS username_pembuat,
    ub.departemen AS departemen_pembuat,
    uc.nama_lengkap AS nama_checkout_oleh,
    ua.nama_lengkap AS nama_disetujui_oleh
FROM booking_aset b
LEFT JOIN users ub ON b.diproses_oleh = ub.id
LEFT JOIN users uc ON b.checkout_oleh = uc.id
LEFT JOIN users ua ON b.disetujui_oleh = ua.id
LEFT JOIN aset_individual ai ON b.tipe_aset = 'individual' AND b.aset_id = ai.id
LEFT JOIN aset_bulk ab ON b.tipe_aset = 'bulk' AND b.aset_id = ab.id
LEFT JOIN kategori_aset ka_i ON ai.kategori_id = ka_i.id
LEFT JOIN kategori_aset ka_b ON ab.kategori_id = ka_b.id
LEFT JOIN opsi_dropdown od_i ON ai.kondisi_id = od_i.id;


-- 2. View Disposal Lengkap
-- Menyederhanakan IF(tipe_aset...) dan JOIN untuk tabel disposal
CREATE OR REPLACE VIEW view_disposal_lengkap AS
SELECT 
    d.*,
    IF(d.tipe_aset = 'individual', ai.divisi_id, ab.divisi_id) AS aset_divisi_id,
    IF(d.tipe_aset = 'individual', ai.nama_aset, ab.nama_aset) AS nama_aset,
    IF(d.tipe_aset = 'individual', ai.kode_aset, ab.kode_aset) AS kode_aset,
    IF(d.tipe_aset = 'individual', ai.serial_number, NULL) AS serial_number,
    u_diajukan.nama_lengkap AS nama_pengaju,
    u_disetujui.nama_lengkap AS nama_penyetuju,
    od_tipe.nilai AS tipe_disposal_nama
FROM disposal d
LEFT JOIN aset_individual ai ON d.tipe_aset = 'individual' AND d.aset_individual_id = ai.id
LEFT JOIN aset_bulk ab ON d.tipe_aset = 'bulk' AND d.aset_bulk_id = ab.id
LEFT JOIN users u_diajukan ON d.diajukan_oleh = u_diajukan.id
LEFT JOIN users u_disetujui ON d.disetujui_oleh = u_disetujui.id
LEFT JOIN opsi_dropdown od_tipe ON d.tipe_disposal_id = od_tipe.id;
