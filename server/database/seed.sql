-- =============================================
-- Seed Data - Sistem Inventaris Aset IT PLN Batam
-- =============================================

USE inventaris_pln;

-- =============================================
-- OPSI DROPDOWN - Semua konfigurasi dinamis
-- =============================================

-- Role
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('role', 'Super Admin', 'super_admin', 1),
('role', 'Admin Gudang', 'admin_gudang', 2),
('role', 'Manajemen / Supervisor', 'manajemen', 3),
('role', 'Peminjam / Staf', 'peminjam', 4);

-- Satuan
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('satuan', 'Unit', 'unit', 1),
('satuan', 'Meter', 'meter', 2),
('satuan', 'Roll', 'roll', 3),
('satuan', 'Buah', 'buah', 4),
('satuan', 'Set', 'set', 5);

-- Asal Usul
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('asal_usul', 'Pembelian Baru', 'pembelian_baru', 1),
('asal_usul', 'Mutasi / Hibah', 'mutasi_hibah', 2),
('asal_usul', 'Penemuan Barang Lama', 'penemuan', 3);

-- Kondisi Aset
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('kondisi_aset', 'Tersedia - Baru', 'tersedia_baru', 1),
('kondisi_aset', 'Tersedia - Lama', 'tersedia_lama', 2),
('kondisi_aset', 'Dipesan / Booking', 'dipesan', 3),
('kondisi_aset', 'Rusak Ringan', 'rusak_ringan', 4),
('kondisi_aset', 'Rusak Berat (Perlu Perbaikan)', 'rusak_berat', 5),
('kondisi_aset', 'Dipinjam / Dipasang', 'dipinjam', 6),
('kondisi_aset', 'Dilelang', 'dilelang', 7),
('kondisi_aset', 'Dimusnahkan', 'dimusnahkan', 8);

-- Tipe Lokasi
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('tipe_lokasi', 'Gudang', 'gudang', 1),
('tipe_lokasi', 'Departemen', 'departemen', 2),
('tipe_lokasi', 'Site Proyek', 'site_proyek', 3),
('tipe_lokasi', 'Vendor', 'vendor', 4);

-- Tipe Disposal
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('tipe_disposal', 'Lelang', 'lelang', 1),
('tipe_disposal', 'Pemusnahan', 'pemusnahan', 2);

-- Kondisi Kembali
INSERT INTO opsi_dropdown (kategori, nilai, kode, urutan) VALUES
('kondisi_kembali', 'Normal', 'normal', 1),
('kondisi_kembali', 'Rusak Ringan', 'rusak_ringan', 2),
('kondisi_kembali', 'Rusak Berat', 'rusak_berat', 3),
('kondisi_kembali', 'Hilang Komponen', 'hilang_komponen', 4),
('kondisi_kembali', 'Mati Total', 'mati_total', 5);

-- =============================================
-- USERS - 4 akun default
-- Password di-hash via bcryptjs di db.js saat seed
-- =============================================
-- Akan di-insert via JavaScript karena perlu bcrypt hash

-- =============================================
-- KATEGORI ASET
-- =============================================
-- Ambil satuan_id untuk 'unit'
SET @satuan_unit = (SELECT id FROM opsi_dropdown WHERE kategori = 'satuan' AND kode = 'unit');
SET @satuan_meter = (SELECT id FROM opsi_dropdown WHERE kategori = 'satuan' AND kode = 'meter');
SET @satuan_roll = (SELECT id FROM opsi_dropdown WHERE kategori = 'satuan' AND kode = 'roll');

INSERT INTO kategori_aset (nama_kategori, tipe_aset, satuan_id, deskripsi) VALUES
('Server', 'individual', @satuan_unit, 'Server rack dan tower'),
('CCTV', 'individual', @satuan_unit, 'Kamera CCTV dan DVR/NVR'),
('Access Point', 'individual', @satuan_unit, 'Wireless Access Point'),
('Router', 'individual', @satuan_unit, 'Router jaringan'),
('Switch', 'individual', @satuan_unit, 'Network Switch managed/unmanaged'),
('UPS', 'individual', @satuan_unit, 'Uninterruptible Power Supply'),
('Laptop', 'individual', @satuan_unit, 'Laptop kerja'),
('Monitor', 'individual', @satuan_unit, 'Monitor display'),
('Printer', 'individual', @satuan_unit, 'Printer dan scanner'),
('Kabel UTP', 'bulk', @satuan_meter, 'Kabel UTP Cat5e/Cat6'),
('Kabel Fiber Optik', 'bulk', @satuan_meter, 'Kabel serat optik'),
('Kabel Power', 'bulk', @satuan_roll, 'Kabel listrik/power');

-- =============================================
-- LOKASI
-- =============================================
SET @tipe_gudang = (SELECT id FROM opsi_dropdown WHERE kategori = 'tipe_lokasi' AND kode = 'gudang');
SET @tipe_dept = (SELECT id FROM opsi_dropdown WHERE kategori = 'tipe_lokasi' AND kode = 'departemen');
SET @tipe_site = (SELECT id FROM opsi_dropdown WHERE kategori = 'tipe_lokasi' AND kode = 'site_proyek');

INSERT INTO lokasi (nama_lokasi, tipe_id, alamat, penanggung_jawab) VALUES
('Gudang Utama IT', @tipe_gudang, 'Gedung PLN Batam Lt. 1', 'Admin Gudang'),
('Gudang Cadangan', @tipe_gudang, 'Gedung PLN Batam Lt. B1', 'Admin Gudang'),
('Dept. IT & Telekomunikasi', @tipe_dept, 'Gedung PLN Batam Lt. 3', 'Manager IT'),
('Dept. Distribusi', @tipe_dept, 'Gedung PLN Batam Lt. 2', 'Manager Distribusi'),
('Site Tanjung Uncang', @tipe_site, 'Tanjung Uncang, Batam', 'Koordinator Lapangan'),
('Site Batu Aji', @tipe_site, 'Batu Aji, Batam', 'Koordinator Lapangan');
