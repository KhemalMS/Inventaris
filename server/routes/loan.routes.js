const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { getDivisiFilter } = require('../utils/queryHelper');
const { logAudit } = require('../utils/auditLogger');
const { generateCode } = require('../utils/codeGenerator');
const upload = require('../middleware/upload');
const path = require('path');

const router = express.Router();

// =============================================
// PEMINJAMAN ASET INDIVIDUAL
// =============================================

/** GET /api/loans - Daftar peminjaman */
router.get('/', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const { status, jenis_transaksi, page = 1, limit = 25 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let query = `
      SELECT p.*, ai.kode_aset, ai.nama_aset, ai.serial_number,
             ai.divisi_id,
             ka.nama_kategori,
             l.nama_lokasi as lokasi_pemasangan,
             up.divisi_id as peminjam_divisi
      FROM peminjaman p
      JOIN aset_individual ai ON p.aset_individual_id = ai.id
      LEFT JOIN kategori_aset ka ON ai.kategori_id = ka.id
      LEFT JOIN lokasi l ON p.lokasi_pemasangan_id = l.id
      LEFT JOIN users up ON p.peminjam_id = up.id
      WHERE 1=1
    `;
    let params = [];

    const filter = getDivisiFilter(req.user, 'ai.divisi_id');
    if (!filter.filterString && !['super_admin', 'manajemen', 'admin_gudang', 'operator'].includes(req.user.role_kode)) {
      query += ' AND (p.departemen_pic = ? OR p.peminjam_id = ?)';
      params.push(req.user.departemen || '', req.user.id);
    } else {
      query += filter.filterString;
      params.push(...filter.filterParams);
    }

    if (status) { query += ' AND p.status = ?'; params.push(status); }
    if (jenis_transaksi) { query += ' AND p.jenis_transaksi = ?'; params.push(jenis_transaksi); }

    query += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    const [rows] = await pool.query(query, params);
    res.json({ data: rows });
  } catch (error) {
    console.error('Error get loans:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/loans - Pengajuan Peminjaman / Pemasangan Aset Individual */
router.post('/', authenticate, async (req, res) => {
  try {
    const { 
      aset_individual_id, tujuan_peminjaman, lokasi_pemasangan_id, catatan_lokasi_detail, 
      tanggal_rencana_kembali, jenis_transaksi, nama_pic, departemen_pic, kontak_pic 
    } = req.body;

    if (!aset_individual_id || !nama_pic || !jenis_transaksi) {
      return res.status(400).json({ error: 'Aset, Nama PIC, dan Jenis Transaksi wajib diisi.' });
    }

    if (jenis_transaksi === 'peminjaman' && !tanggal_rencana_kembali) {
      return res.status(400).json({ error: 'Tanggal rencana kembali wajib untuk Peminjaman Sementara.' });
    }

    const pool = getPool();

    // Cek aset tersedia (hanya tersedia_baru/lama — aset dipesan hanya bisa diproses via Checkout Booking)
    const [aset] = await pool.query(
      `SELECT ai.*, od.kode as kondisi_kode FROM aset_individual ai JOIN opsi_dropdown od ON ai.kondisi_id = od.id WHERE ai.id = ? AND ai.is_deleted = 0`,
      [aset_individual_id]
    );
    if (aset.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
    if (!['tersedia_baru', 'tersedia_lama'].includes(aset[0].kondisi_kode)) {
      return res.status(400).json({ error: `Aset tidak dapat diproses. Kondisi saat ini: ${aset[0].kondisi_kode}. Jika aset sedang di-booking, gunakan tombol "Ambil Barang" di halaman Booking Aset.` });
    }

    // Generate kode
    const kodePeminjaman = await generateCode('format_peminjaman', pool);

    // Insert sebagai DIAJUKAN — aset dan stok belum berubah sampai disetujui
    const [result] = await pool.query(
      `INSERT INTO peminjaman (
        kode_peminjaman, aset_individual_id, peminjam_id, jenis_transaksi, nama_pic, departemen_pic, kontak_pic,
        tujuan_peminjaman, lokasi_pemasangan_id, catatan_lokasi_detail, tanggal_rencana_kembali, 
        status, diproses_oleh, tanggal_pinjam
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        kodePeminjaman, aset_individual_id, req.user.id, jenis_transaksi, nama_pic, departemen_pic || null, kontak_pic || null,
        tujuan_peminjaman || null, lokasi_pemasangan_id || null, catatan_lokasi_detail || null, 
        jenis_transaksi === 'peminjaman' ? tanggal_rencana_kembali : null,
        'diajukan',
        req.user.id
      ]
    );

    await logAudit({ 
      userId: req.user.id, tabel: 'peminjaman', recordId: result.insertId, aksi: 'create', 
      dataSesudah: { kode_peminjaman: kodePeminjaman, jenis_transaksi, nama_pic }, 
      keterangan: `Pengajuan distribusi aset (${jenis_transaksi}) ke PIC: ${nama_pic} — Menunggu persetujuan`, ipAddress: req.ip 
    });
    
    res.status(201).json({ message: 'Pengajuan berhasil dibuat dan menunggu persetujuan Admin.', kode_peminjaman: kodePeminjaman, id: result.insertId });
  } catch (error) {
    console.error('Error create loan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/loans/:id/approve — Admin menyetujui pengajuan. Status → 'disetujui' (belum aktif) */
router.put('/:id/approve', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [loan] = await pool.query('SELECT p.*, u.divisi_id as peminjam_divisi FROM peminjaman p JOIN users u ON p.peminjam_id = u.id WHERE p.id = ? AND p.status = "diajukan"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Pengajuan tidak ditemukan atau sudah diproses.' });
    const l = loan[0];

    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && l.peminjam_divisi !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menyetujui pengajuan dari divisi Anda sendiri.' });
    }

    // Cek aset masih tersedia
    const [aset] = await pool.query(
      'SELECT ai.*, od.kode as kondisi_kode FROM aset_individual ai JOIN opsi_dropdown od ON ai.kondisi_id = od.id WHERE ai.id = ? AND ai.is_deleted = 0',
      [l.aset_individual_id]
    );
    if (aset.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
    if (!['tersedia_baru', 'tersedia_lama'].includes(aset[0].kondisi_kode)) {
      return res.status(400).json({ error: `Aset tidak dapat diproses. Kondisi saat ini: ${aset[0].kondisi_kode}.` });
    }

    // Jika pemasangan: langsung aktif (skip 'disetujui')
    // Kondisi aset 'dipasang' baru di-set setelah admin verifikasi foto terpasang
    const statusAkhir = l.jenis_transaksi === 'pemasangan' ? 'aktif' : 'disetujui';
    await pool.query('UPDATE peminjaman SET status = ?, diproses_oleh = ? WHERE id = ?', [statusAkhir, req.user.id, req.params.id]);

    await logAudit({ userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status: 'diajukan' }, dataSesudah: { status: statusAkhir }, keterangan: `Menyetujui pengajuan: ${l.kode_peminjaman}. ${statusAkhir === 'disetujui' ? 'Menunggu pengambilan barang.' : 'Pemasangan aktif, menunggu foto terpasang.'}`, ipAddress: req.ip });
    res.json({ message: statusAkhir === 'disetujui' ? 'Pengajuan disetujui. Pegawai dapat mengambil barang dan mengunggah foto konfirmasi.' : 'Distribusi aset berhasil disetujui. Silakan foto barang setelah dipasang.' });
  } catch (error) {
    console.error('Error approve loan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/loans/:id/pickup — Pegawai mengambil barang + wajib unggah foto. Status → 'aktif' */
router.post('/:id/pickup', authenticate, upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto pengambilan barang wajib diunggah sebagai bukti serah terima.' });
    }
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman WHERE id = ? AND status = "disetujui"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi tidak ditemukan atau belum disetujui admin.' });
    const l = loan[0];

    const fotoPath = `/uploads/transactions/${req.file.filename}`;

    // Update status jadi aktif + simpan foto
    await pool.query('UPDATE peminjaman SET status = "aktif", foto_pengambilan = ?, tanggal_pinjam = NOW() WHERE id = ?', [fotoPath, l.id]);

    // Update kondisi aset → 'dipinjam'
    const [kdDipinjam] = await pool.query("SELECT id FROM opsi_dropdown WHERE kategori = 'kondisi_aset' AND kode = 'dipinjam' LIMIT 1");
    if (kdDipinjam.length > 0) {
      await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [kdDipinjam[0].id, l.aset_individual_id]);
    }

    await logAudit({ userId: req.user.id, tabel: 'peminjaman', recordId: l.id, aksi: 'status_change', dataSebelum: { status: 'disetujui' }, dataSesudah: { status: 'aktif', foto_pengambilan: fotoPath }, keterangan: `Barang diambil & difoto oleh: ${req.user.nama_lengkap || req.user.username}. Kode: ${l.kode_peminjaman}`, ipAddress: req.ip });
    res.json({ message: 'Konfirmasi pengambilan barang berhasil. Status peminjaman sekarang Aktif.', foto: fotoPath });
  } catch (error) {
    console.error('Error pickup:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/loans/:id/reject — Tolak barang keluar individual */
router.put('/:id/reject', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { catatan } = req.body;
    const pool = getPool();
    const [loan] = await pool.query('SELECT p.*, u.divisi_id as peminjam_divisi FROM peminjaman p JOIN users u ON p.peminjam_id = u.id WHERE p.id = ? AND p.status = "diajukan"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Pengajuan tidak ditemukan atau sudah diproses.' });
    
    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && loan[0].peminjam_divisi !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menolak pengajuan dari divisi Anda sendiri.' });
    }
    await pool.query('UPDATE peminjaman SET status = "ditolak", diproses_oleh = ? WHERE id = ?', [req.user.id, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status: 'diajukan' }, dataSesudah: { status: 'ditolak' }, keterangan: `Menolak distribusi: ${loan[0].kode_peminjaman}. Catatan: ${catatan || '-'}`, ipAddress: req.ip });
    res.json({ message: 'Pengajuan distribusi berhasil ditolak.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/loans/:id/extend - Perpanjang Tanggal Kembali */
router.put('/:id/extend', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { tanggal_rencana_kembali_baru } = req.body;
    if (!tanggal_rencana_kembali_baru) return res.status(400).json({ error: 'Tanggal pengembalian baru wajib diisi.' });

    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman WHERE id = ? AND status = "aktif"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi aktif tidak ditemukan.' });

    if (loan[0].jenis_transaksi !== 'peminjaman') {
      return res.status(400).json({ error: 'Hanya tipe Peminjaman Sementara yang dapat diperpanjang.' });
    }

    await pool.query(
      "UPDATE peminjaman SET tanggal_rencana_kembali = ? WHERE id = ?",
      [tanggal_rencana_kembali_baru, req.params.id]
    );

    await logAudit({ 
      userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'update', 
      dataSebelum: { tanggal_rencana_kembali: loan[0].tanggal_rencana_kembali }, 
      dataSesudah: { tanggal_rencana_kembali: tanggal_rencana_kembali_baru }, 
      keterangan: `Memperpanjang tanggal pengembalian aset: ${loan[0].kode_peminjaman}`, ipAddress: req.ip 
    });
    
    res.json({ message: 'Tanggal pengembalian berhasil diperpanjang.' });
  } catch (error) {
    console.error('Error extend loan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// Proses pengembalian / Penarikan Alat (wajib foto)
router.post('/:id/return', authenticate, requireRole('super_admin', 'admin_gudang', 'supervisor', 'operator'), upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto kondisi barang saat dikembalikan wajib diunggah.' });
    }
    const { kondisi_kembali_id, catatan_kondisi, status_setelah_kembali_id } = req.body;

    if (!kondisi_kembali_id || !status_setelah_kembali_id) {
      return res.status(400).json({ error: 'Kondisi kembali dan status setelah kembali wajib diisi.' });
    }

    const pool = getPool();
    const [loan] = await pool.query(`
      SELECT p.*, 
             u_peminjam.divisi_id as peminjam_divisi_id, 
             u_diproses.divisi_id as diproses_divisi_id,
             ai.divisi_id as aset_divisi_id, ai.nama_aset
      FROM peminjaman p 
      LEFT JOIN users u_peminjam ON p.peminjam_id = u_peminjam.id
      LEFT JOIN users u_diproses ON p.diproses_oleh = u_diproses.id
      LEFT JOIN aset_individual ai ON p.aset_individual_id = ai.id
      WHERE p.id = ? AND p.status = "aktif"
    `, [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi aktif tidak ditemukan.' });

    const l = loan[0];
    
    // RBAC Validation — aturan seragam untuk individual & bulk:
    // Operator boleh mengembalikan jika: dia adalah peminjam (peminjam_id) ATAU pengaju (diproses_oleh)
    const userRole = req.user.role_kode;
    const isSuperAdmin = userRole === 'super_admin';
    const isOperatorSelf = userRole === 'operator' && 
                           (String(req.user.id) === String(l.peminjam_id) || String(req.user.id) === String(l.diproses_oleh));
    const isDivisionalAdmin = ['admin_gudang', 'supervisor'].includes(userRole) && req.user.divisi_id && 
                              (String(req.user.divisi_id) === String(l.peminjam_divisi_id) ||
                               String(req.user.divisi_id) === String(l.diproses_divisi_id) ||
                               String(req.user.divisi_id) === String(l.aset_divisi_id));

    if (!isSuperAdmin && !isOperatorSelf && !isDivisionalAdmin) {
      return res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk mengembalikan aset ini.' });
    }

    const fotoPath = `/uploads/transactions/${req.file.filename}`;

    // Buat record pengembalian dengan foto
    await pool.query(
      'INSERT INTO pengembalian (peminjaman_id, diterima_oleh, tanggal_kembali, kondisi_kembali_id, catatan_kondisi, status_setelah_kembali_id, foto_pengembalian) VALUES (?, ?, NOW(), ?, ?, ?, ?)',
      [req.params.id, req.user.id, kondisi_kembali_id, catatan_kondisi || null, status_setelah_kembali_id, fotoPath]
    );

    // Update status peminjaman dan simpan foto pengembalian
    await pool.query("UPDATE peminjaman SET status = 'dikembalikan', foto_pengembalian = ? WHERE id = ?", [fotoPath, req.params.id]);

    // Update kondisi aset
    await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [status_setelah_kembali_id, loan[0].aset_individual_id]);

    // Jika peminjaman ini berasal dari Booking → otomatis selesaikan booking
    if (l.booking_id) {
      await pool.query("UPDATE booking_aset SET status = 'selesai' WHERE id = ? AND status = 'digunakan'", [l.booking_id]);
      await logAudit({
        userId: req.user.id, tabel: 'booking_aset', recordId: l.booking_id, aksi: 'update',
        dataSebelum: { status: 'digunakan' }, dataSesudah: { status: 'selesai' },
        keterangan: `Booking otomatis Selesai karena aset ${l.kode_peminjaman} telah dikembalikan.`,
        ipAddress: req.ip
      });
    }

    await logAudit({ 
      userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'status_change', 
      dataSebelum: { status: 'aktif' }, dataSesudah: { status: 'dikembalikan', foto_pengembalian: fotoPath }, 
      keterangan: `Aset ${l.nama_aset || l.kode_peminjaman} milik ${l.nama_pic} telah dikembalikan. (Diproses oleh: ${req.user.nama_lengkap || req.user.username})`, ipAddress: req.ip 
    });
    res.json({ message: 'Pengembalian / Penarikan aset berhasil dicatat.', foto: fotoPath });
  } catch (error) {
    console.error('Error return:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/loans/:id/finish-install - Submit foto pemasangan permanen (Operator) */
router.post('/:id/finish-install', authenticate, upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto bukti barang terpasang wajib diunggah.' });
    }
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman WHERE id = ? AND status = "aktif"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi pemasangan aktif tidak ditemukan.' });

    if (loan[0].jenis_transaksi !== 'pemasangan') {
      return res.status(400).json({ error: 'Hanya transaksi bertipe pemasangan yang dapat menggunakan fitur ini.' });
    }

    const fotoPath = `/uploads/transactions/${req.file.filename}`;

    // Update status peminjaman menjadi 'menunggu_verifikasi'
    await pool.query('UPDATE peminjaman SET status = "menunggu_verifikasi", foto_pengembalian = ? WHERE id = ?', [fotoPath, req.params.id]);

    await logAudit({
      userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'status_change',
      dataSebelum: { status: 'aktif' }, dataSesudah: { status: 'menunggu_verifikasi', foto_pengembalian: fotoPath },
      keterangan: `Pemasangan selesai. Foto diunggah. Menunggu verifikasi admin.`, ipAddress: req.ip
    });

    res.json({ message: 'Bukti pemasangan berhasil dikirim. Menunggu verifikasi Admin.', foto: fotoPath });
  } catch (error) {
    console.error('Error finish install:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/loans/:id/verify-install - Admin verifikasi foto pemasangan */
router.put('/:id/verify-install', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { action, catatan } = req.body; // action: 'approve' atau 'reject'
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman WHERE id = ? AND status = "menunggu_verifikasi"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi tidak ditemukan atau belum disubmit operator.' });

    if (action === 'approve') {
      await pool.query('UPDATE peminjaman SET status = "selesai" WHERE id = ?', [req.params.id]);
      
      // Update kondisi aset → 'dipasang' (baru dilakukan setelah foto diverifikasi)
      const [kdPasang] = await pool.query("SELECT id FROM opsi_dropdown WHERE kode = 'dipasang' LIMIT 1");
      if (kdPasang.length > 0) {
        await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [kdPasang[0].id, loan[0].aset_individual_id]);
      }

      // Update lokasi aset secara permanen jika ada lokasi pemasangan
      if (loan[0].lokasi_pemasangan_id) {
        await pool.query('UPDATE aset_individual SET lokasi_gudang_id = ? WHERE id = ?', [loan[0].lokasi_pemasangan_id, loan[0].aset_individual_id]);
      }

      if (loan[0].booking_id) {
        await pool.query("UPDATE booking_aset SET status = 'selesai' WHERE id = ?", [loan[0].booking_id]);
      }

      await logAudit({
        userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'status_change',
        dataSebelum: { status: 'menunggu_verifikasi' }, dataSesudah: { status: 'selesai' },
        keterangan: `Verifikasi pemasangan disetujui.`, ipAddress: req.ip
      });

      res.json({ message: 'Pemasangan berhasil diverifikasi dan diselesaikan.' });
    } else if (action === 'reject') {
      await pool.query('UPDATE peminjaman SET status = "aktif" WHERE id = ?', [req.params.id]);
      await logAudit({
        userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'status_change',
        dataSebelum: { status: 'menunggu_verifikasi' }, dataSesudah: { status: 'aktif' },
        keterangan: `Verifikasi pemasangan ditolak. Catatan: ${catatan || '-'}`, ipAddress: req.ip
      });
      res.json({ message: 'Pemasangan ditolak, status dikembalikan agar operator memfoto ulang.' });
    } else {
      res.status(400).json({ error: 'Action tidak valid.' });
    }
  } catch (error) {
    console.error('Error verify install:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// DISTRIBUSI ASET BULK
// =============================================

/** GET /api/loans/bulk */
router.get('/bulk', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    let query = `
      SELECT pb.*, ab.kode_aset, ab.nama_aset, ab.divisi_id, od_satuan.nilai as satuan_nama,
             ka.nama_kategori,
             l.nama_lokasi as lokasi_pemasangan,
             up.divisi_id as peminjam_divisi
      FROM peminjaman_bulk pb
      JOIN aset_bulk ab ON pb.aset_bulk_id = ab.id
      LEFT JOIN kategori_aset ka ON ab.kategori_id = ka.id
      LEFT JOIN opsi_dropdown od_satuan ON ab.satuan_id = od_satuan.id
      LEFT JOIN lokasi l ON pb.lokasi_pemasangan_id = l.id
      LEFT JOIN users up ON pb.peminjam_id = up.id
      WHERE 1=1
    `;
    let params = [];

    const filter = getDivisiFilter(req.user, 'ab.divisi_id');
    if (!filter.filterString && !['super_admin', 'manajemen', 'admin_gudang', 'operator'].includes(req.user.role_kode)) {
      query += ' AND (pb.departemen_pic = ? OR pb.peminjam_id = ?)';
      params.push(req.user.departemen || '', req.user.id);
    } else {
      query += filter.filterString;
      params.push(...filter.filterParams);
    }

    query += ' ORDER BY pb.created_at DESC';
    const [rows] = await pool.query(query, params);
    res.json({ data: rows });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/loans/bulk - Pengajuan Distribusi Bulk */
router.post('/bulk', authenticate, async (req, res) => {
  try {
    const { 
      aset_bulk_id, jumlah_dipinjam, tujuan_peminjaman, lokasi_pemasangan_id, catatan,
      jenis_transaksi, nama_pic, departemen_pic, kontak_pic 
    } = req.body;
    
    if (!aset_bulk_id || !jumlah_dipinjam || !nama_pic || !jenis_transaksi) {
      return res.status(400).json({ error: 'Aset, jumlah, nama PIC, dan jenis transaksi wajib diisi.' });
    }

    const pool = getPool();
    const [aset] = await pool.query('SELECT * FROM aset_bulk WHERE id = ? AND is_deleted = 0', [aset_bulk_id]);
    if (aset.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });
    if (aset[0].stok_tersedia < jumlah_dipinjam) return res.status(400).json({ error: `Stok tidak mencukupi. Tersedia: ${aset[0].stok_tersedia}` });

    const kodePeminjaman = await generateCode('format_peminjaman_bulk', pool);

    // Stok BELUM dipotong — tunggu pickup setelah disetujui
    const [result] = await pool.query(
      `INSERT INTO peminjaman_bulk (
        kode_peminjaman, aset_bulk_id, peminjam_id, jenis_transaksi, nama_pic, departemen_pic, kontak_pic,
        jumlah_dipinjam, tujuan_peminjaman, lokasi_pemasangan_id, catatan, 
        status, diproses_oleh, tanggal_pinjam
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        kodePeminjaman, aset_bulk_id, req.user.id, jenis_transaksi, nama_pic, departemen_pic || null, kontak_pic || null,
        jumlah_dipinjam, tujuan_peminjaman || null, lokasi_pemasangan_id || null, catatan || null,
        'diajukan',
        req.user.id
      ]
    );

    await logAudit({ 
      userId: req.user.id, tabel: 'peminjaman_bulk', recordId: result.insertId, aksi: 'create', 
      dataSesudah: { kode_peminjaman: kodePeminjaman, jumlah_dipinjam }, 
      keterangan: `Pengajuan distribusi bulk (${jenis_transaksi}) ke PIC ${nama_pic} — Menunggu persetujuan`, ipAddress: req.ip 
    });
    
    res.status(201).json({ message: 'Pengajuan distribusi berhasil dibuat dan menunggu persetujuan Admin.', kode_peminjaman: kodePeminjaman });
  } catch (error) {
    console.error('[POST /loans/bulk] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});



/** PUT /api/loans/bulk/:id/approve — Admin menyetujui. Status → 'disetujui' (stok dipotong saat pickup) */
router.put('/bulk/:id/approve', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [loan] = await pool.query('SELECT pb.*, u.divisi_id as peminjam_divisi FROM peminjaman_bulk pb JOIN users u ON pb.peminjam_id = u.id WHERE pb.id = ? AND pb.status = "diajukan"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Pengajuan tidak ditemukan atau sudah diproses.' });
    const l = loan[0];

    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && l.peminjam_divisi !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menyetujui pengajuan dari divisi Anda sendiri.' });
    }

    // Cek stok mencukupi
    const [aset] = await pool.query('SELECT * FROM aset_bulk WHERE id = ? AND is_deleted = 0', [l.aset_bulk_id]);
    if (aset.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });
    if (aset[0].stok_tersedia < l.jumlah_dipinjam) {
      return res.status(400).json({ error: `Stok tidak mencukupi. Tersedia: ${aset[0].stok_tersedia}` });
    }

    // Jika pemasangan: langsung aktif dan potong stok
    const statusAkhir = l.jenis_transaksi === 'pemasangan' ? 'aktif' : 'disetujui';
    await pool.query('UPDATE peminjaman_bulk SET status = ?, diproses_oleh = ? WHERE id = ?', [statusAkhir, req.user.id, req.params.id]);

    if (statusAkhir === 'aktif') {
      await pool.query(
        'UPDATE aset_bulk SET stok_tersedia = GREATEST(0, stok_tersedia - ?) WHERE id = ?',
        [l.jumlah_dipinjam, l.aset_bulk_id]
      );
    }

    await logAudit({ userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status: 'diajukan' }, dataSesudah: { status: statusAkhir }, keterangan: `Menyetujui distribusi bulk: ${l.kode_peminjaman}.`, ipAddress: req.ip });
    res.json({ message: statusAkhir === 'disetujui' ? 'Pengajuan disetujui. Pegawai dapat mengambil barang dan mengunggah foto konfirmasi.' : 'Distribusi bulk berhasil disetujui.' });
  } catch (error) {
    console.error('Error approve bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});


/** PUT /api/loans/bulk/:id/reject — Tolak barang keluar bulk */
router.put('/bulk/:id/reject', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { catatan } = req.body;
    const pool = getPool();
    const [loan] = await pool.query('SELECT pb.*, u.divisi_id as peminjam_divisi FROM peminjaman_bulk pb JOIN users u ON pb.peminjam_id = u.id WHERE pb.id = ? AND pb.status = "diajukan"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Pengajuan tidak ditemukan atau sudah diproses.' });
    
    // Validasi divisi untuk admin_gudang
    if (req.user.role_kode === 'admin_gudang' && req.user.divisi_id && loan[0].peminjam_divisi !== req.user.divisi_id) {
      return res.status(403).json({ error: 'Anda hanya dapat menolak pengajuan dari divisi Anda sendiri.' });
    }
    await pool.query('UPDATE peminjaman_bulk SET status = "ditolak", diproses_oleh = ? WHERE id = ?', [req.user.id, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'status_change', dataSebelum: { status: 'diajukan' }, dataSesudah: { status: 'ditolak' }, keterangan: `Menolak distribusi bulk: ${loan[0].kode_peminjaman}. Catatan: ${catatan || '-'}`, ipAddress: req.ip });
    res.json({ message: 'Pengajuan distribusi bulk berhasil ditolak.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});
/** POST /api/loans/bulk/:id/pickup — Pegawai ambil barang bulk + wajib foto */
router.post('/bulk/:id/pickup', authenticate, upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto pengambilan barang wajib diunggah sebagai bukti serah terima.' });
    }
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman_bulk WHERE id = ? AND status = "disetujui"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi tidak ditemukan atau belum disetujui admin.' });
    const l = loan[0];

    // Cek stok mencukupi sebelum memotong
    const [aset] = await pool.query('SELECT stok_tersedia FROM aset_bulk WHERE id = ? AND is_deleted = 0', [l.aset_bulk_id]);
    if (aset.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });
    if (aset[0].stok_tersedia < l.jumlah_dipinjam) {
      return res.status(400).json({ error: `Stok tidak mencukupi. Tersedia: ${aset[0].stok_tersedia}` });
    }

    const fotoPath = `/uploads/transactions/${req.file.filename}`;
    await pool.query('UPDATE peminjaman_bulk SET status = "aktif", foto_pengambilan = ?, tanggal_pinjam = NOW() WHERE id = ?', [fotoPath, l.id]);

    // Potong stok tersedia
    await pool.query(
      'UPDATE aset_bulk SET stok_tersedia = GREATEST(0, stok_tersedia - ?) WHERE id = ?',
      [l.jumlah_dipinjam, l.aset_bulk_id]
    );

    await logAudit({ userId: req.user.id, tabel: 'peminjaman_bulk', recordId: l.id, aksi: 'status_change', dataSebelum: { status: 'disetujui' }, dataSesudah: { status: 'aktif', foto_pengambilan: fotoPath }, keterangan: `Barang bulk diambil & difoto. Stok terpotong ${l.jumlah_dipinjam}. Kode: ${l.kode_peminjaman}`, ipAddress: req.ip });
    res.json({ message: 'Konfirmasi pengambilan barang bulk berhasil. Stok terpotong.', foto: fotoPath });
  } catch (error) {
    console.error('Error pickup bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});


// Mengembalikan aset bulk (partial/full) — wajib foto + jumlah yang dikembalikan
router.post('/bulk/:id/return', authenticate, requireRole('super_admin', 'admin_gudang', 'supervisor', 'operator'), upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto kondisi barang saat dikembalikan wajib diunggah.' });
    }
    const { jumlah_kembali, catatan } = req.body;
    const loanId = req.params.id;

    if (!jumlah_kembali || isNaN(Number(jumlah_kembali)) || Number(jumlah_kembali) <= 0) {
      return res.status(400).json({ error: 'Jumlah yang dikembalikan wajib diisi dengan angka lebih dari 0.' });
    }

    const pool = getPool();
    const [loans] = await pool.query(`
      SELECT pb.*, 
             u_peminjam.divisi_id as peminjam_divisi_id, 
             u_diproses.divisi_id as diproses_divisi_id,
             ab.divisi_id as aset_divisi_id
      FROM peminjaman_bulk pb 
      LEFT JOIN users u_peminjam ON pb.peminjam_id = u_peminjam.id 
      LEFT JOIN users u_diproses ON pb.diproses_oleh = u_diproses.id
      LEFT JOIN aset_bulk ab ON pb.aset_bulk_id = ab.id 
      WHERE pb.id = ?
    `, [loanId]);
    if (loans.length === 0) return res.status(404).json({ error: 'Data distribusi bulk tidak ditemukan.' });
    
    const loan = loans[0];
    
    // RBAC Validation — aturan seragam untuk individual & bulk:
    // Operator boleh mengembalikan jika: dia adalah peminjam (peminjam_id) ATAU pengaju (diproses_oleh)
    const userRole = req.user.role_kode;
    const isSuperAdmin = userRole === 'super_admin';
    const isOperatorSelf = userRole === 'operator' && 
                           (String(req.user.id) === String(loan.peminjam_id) || String(req.user.id) === String(loan.diproses_oleh));
    const isDivisionalAdmin = ['admin_gudang', 'supervisor'].includes(userRole) && req.user.divisi_id && 
                              (String(req.user.divisi_id) === String(loan.peminjam_divisi_id) ||
                               String(req.user.divisi_id) === String(loan.diproses_divisi_id) ||
                               String(req.user.divisi_id) === String(loan.aset_divisi_id));

    if (!isSuperAdmin && !isOperatorSelf && !isDivisionalAdmin) {
      return res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk mengembalikan aset ini.' });
    }

    if (!['aktif', 'kembali_sebagian'].includes(loan.status)) {
      return res.status(400).json({ error: 'Distribusi ini sudah selesai / dikembalikan.' });
    }
    if (loan.jenis_transaksi !== 'peminjaman') {
      return res.status(400).json({ error: 'Hanya distribusi bertipe peminjaman yang dapat dikembalikan.' });
    }

    const qtyKembali = Number(jumlah_kembali);

    // Hitung total yang sudah dikembalikan sebelumnya (untuk kasus kembali_sebagian)
    const [sudahKembaliRows] = await pool.query(
      'SELECT COALESCE(SUM(jumlah_kembali), 0) AS total FROM pengembalian WHERE peminjaman_bulk_id = ?',
      [loanId]
    );
    const qtySudahKembali = Number(sudahKembaliRows[0].total);
    const qtyTotalKembali = qtySudahKembali + qtyKembali;
    const qtyTidakKembali = loan.jumlah_dipinjam - qtyTotalKembali;

    if (qtyKembali <= 0) {
      return res.status(400).json({ error: 'Jumlah yang dikembalikan harus lebih dari 0.' });
    }
    if (qtyTotalKembali > loan.jumlah_dipinjam) {
      const sisaBelumKembali = loan.jumlah_dipinjam - qtySudahKembali;
      return res.status(400).json({ 
        error: `Jumlah kembali (${qtyKembali}) melebihi sisa yang belum dikembalikan (${sisaBelumKembali}).` 
      });
    }

    const statusAkhir = qtyTotalKembali >= loan.jumlah_dipinjam ? 'selesai' : 'kembali_sebagian';
    const fotoPath = `/uploads/transactions/${req.file.filename}`;

    const updatedCatatan = loan.catatan 
      ? `${loan.catatan}\n[Return]: Kembali ${qtyKembali}. Tidak kembali/hilang ${qtyTidakKembali}. Catatan: ${catatan || '-'}`
      : `[Return]: Kembali ${qtyKembali}. Tidak kembali/hilang ${qtyTidakKembali}. Catatan: ${catatan || '-'}`;

    await pool.query(
      'UPDATE peminjaman_bulk SET status = ?, catatan = ?, foto_pengembalian = ? WHERE id = ?',
      [statusAkhir, updatedCatatan, fotoPath, loanId]
    );

    // Kembalikan stok: tambah stok_tersedia sebesar yang dikembalikan
    // Stok yang hilang/tidak kembali mengurangi total_stok secara permanen
    await pool.query(`
      UPDATE aset_bulk SET 
        stok_tersedia = stok_tersedia + ?,
        total_stok    = GREATEST(0, total_stok - ?)
      WHERE id = ?
    `, [qtyKembali, qtyTidakKembali, loan.aset_bulk_id]);

    if (loan.booking_id) {
      await pool.query('UPDATE booking_aset SET status = "selesai" WHERE id = ? AND status != "selesai"', [loan.booking_id]);
    }

    await logAudit({ 
      userId: req.user.id, tabel: 'peminjaman_bulk', recordId: loanId, aksi: 'status_change', 
      dataSebelum: { status: loan.status }, 
      dataSesudah: { status: statusAkhir, kembali: qtyKembali, hilang: qtyTidakKembali, foto_pengembalian: fotoPath }, 
      keterangan: `Pengembalian bulk: ${qtyKembali} kembali, ${qtyTidakKembali} hilang/tidak kembali. Status → ${statusAkhir}.`, 
      ipAddress: req.ip 
    });

    res.json({ 
      message: `Aset bulk: ${qtyKembali} dikembalikan${qtyTidakKembali > 0 ? `, ${qtyTidakKembali} hilang/tidak kembali` : ''}.`,
      status: statusAkhir,
      foto: fotoPath 
    });
  } catch (error) {
    console.error('[POST /loans/bulk/return] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/loans/bulk/:id/finish-install - Submit foto pemasangan permanen bulk */
router.post('/bulk/:id/finish-install', authenticate, upload.single('foto'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto bukti barang terpasang wajib diunggah.' });
    }
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman_bulk WHERE id = ? AND status = "aktif"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi pemasangan aktif tidak ditemukan.' });

    if (loan[0].jenis_transaksi !== 'pemasangan') {
      return res.status(400).json({ error: 'Hanya transaksi bertipe pemasangan yang dapat menggunakan fitur ini.' });
    }

    const fotoPath = `/uploads/transactions/${req.file.filename}`;

    await pool.query('UPDATE peminjaman_bulk SET status = "menunggu_verifikasi", foto_pengembalian = ? WHERE id = ?', [fotoPath, req.params.id]);

    await logAudit({
      userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'status_change',
      dataSebelum: { status: 'aktif' }, dataSesudah: { status: 'menunggu_verifikasi', foto_pengembalian: fotoPath },
      keterangan: `Pemasangan bulk selesai. Foto diunggah. Menunggu verifikasi admin.`, ipAddress: req.ip
    });

    res.json({ message: 'Bukti pemasangan berhasil dikirim. Menunggu verifikasi Admin.', foto: fotoPath });
  } catch (error) {
    console.error('Error finish install bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/loans/bulk/:id/verify-install - Admin verifikasi foto pemasangan bulk */
router.put('/bulk/:id/verify-install', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { action, catatan } = req.body;
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman_bulk WHERE id = ? AND status = "menunggu_verifikasi"', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Transaksi tidak ditemukan atau belum disubmit operator.' });

    if (action === 'approve') {
      await pool.query('UPDATE peminjaman_bulk SET status = "selesai" WHERE id = ?', [req.params.id]);
      
      if (loan[0].booking_id) {
        await pool.query("UPDATE booking_aset SET status = 'selesai' WHERE id = ?", [loan[0].booking_id]);
      }

      await logAudit({
        userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'status_change',
        dataSebelum: { status: 'menunggu_verifikasi' }, dataSesudah: { status: 'selesai' },
        keterangan: `Verifikasi pemasangan bulk disetujui.`, ipAddress: req.ip
      });

      res.json({ message: 'Pemasangan berhasil diverifikasi dan diselesaikan.' });
    } else if (action === 'reject') {
      await pool.query('UPDATE peminjaman_bulk SET status = "aktif" WHERE id = ?', [req.params.id]);
      await logAudit({
        userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'status_change',
        dataSebelum: { status: 'menunggu_verifikasi' }, dataSesudah: { status: 'aktif' },
        keterangan: `Verifikasi pemasangan bulk ditolak. Catatan: ${catatan || '-'}`, ipAddress: req.ip
      });
      res.json({ message: 'Pemasangan ditolak, status dikembalikan agar operator memfoto ulang.' });
    } else {
      res.status(400).json({ error: 'Action tidak valid.' });
    }
  } catch (error) {
    console.error('Error verify install bulk:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// =============================================
// EDIT & HAPUS PERGERAKAN — hanya super_admin
// =============================================

/** PUT /api/loans/:id — Edit data pergerakan individual */
router.put('/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman WHERE id = ?', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Data pergerakan tidak ditemukan.' });

    const { nama_pic, departemen_pic, kontak_pic, tujuan_peminjaman, lokasi_pemasangan_id, catatan_lokasi_detail, tanggal_rencana_kembali } = req.body;

    await pool.query(
      `UPDATE peminjaman SET nama_pic = ?, departemen_pic = ?, kontak_pic = ?,
       tujuan_peminjaman = ?, lokasi_pemasangan_id = ?, catatan_lokasi_detail = ?, tanggal_rencana_kembali = ?
       WHERE id = ?`,
      [
        nama_pic || loan[0].nama_pic,
        departemen_pic ?? loan[0].departemen_pic,
        kontak_pic ?? loan[0].kontak_pic,
        tujuan_peminjaman || loan[0].tujuan_peminjaman,
        lokasi_pemasangan_id || null,
        catatan_lokasi_detail ?? loan[0].catatan_lokasi_detail,
        tanggal_rencana_kembali || loan[0].tanggal_rencana_kembali,
        req.params.id
      ]
    );

    await logAudit({ userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'update', dataSebelum: loan[0], dataSesudah: req.body, keterangan: `Edit pergerakan individual: ${loan[0].kode_peminjaman}`, ipAddress: req.ip });
    res.json({ message: 'Data pergerakan berhasil diperbarui.' });
  } catch (error) {
    console.error('Error edit loan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/loans/:id — Hapus pergerakan individual & pulihkan kondisi aset */
router.delete('/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman WHERE id = ?', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Data pergerakan tidak ditemukan.' });

    const l = loan[0];

    // Pulihkan kondisi aset berdasarkan status saat ini
    if (l.status === 'aktif') {
      // Masih aktif → pulihkan ke tersedia_lama
      const [kondisiLama] = await pool.query("SELECT id FROM opsi_dropdown WHERE kode = 'tersedia_lama' LIMIT 1");
      if (kondisiLama.length > 0) {
        await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [kondisiLama[0].id, l.aset_individual_id]);
      }
      // Pulihkan booking terkait jika ada
      if (l.booking_id) {
        await pool.query("UPDATE booking_aset SET status = 'aktif' WHERE id = ? AND status = 'digunakan'", [l.booking_id]);
      }
    } else {
      // Sudah dikembalikan / selesai → ambil kondisi dari record pengembalian untuk referensi audit saja
      // Kondisi aset sudah di-update saat proses pengembalian, tidak perlu diubah lagi
    }

    // Hapus record pengembalian terkait terlebih dahulu (child constraint)
    await pool.query('DELETE FROM pengembalian WHERE peminjaman_id = ?', [req.params.id]);

    // Baru hapus record peminjaman
    await pool.query('DELETE FROM peminjaman WHERE id = ?', [req.params.id]);

    await logAudit({ userId: req.user.id, tabel: 'peminjaman', recordId: parseInt(req.params.id), aksi: 'delete', dataSebelum: l, keterangan: `Hapus pergerakan individual: ${l.kode_peminjaman}`, ipAddress: req.ip });
    res.json({ message: `Pergerakan ${l.kode_peminjaman} berhasil dihapus.` });
  } catch (error) {
    console.error('Error delete loan:', error.message);

    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/loans/bulk/:id — Edit data pergerakan bulk */
router.put('/bulk/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman_bulk WHERE id = ?', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Data pergerakan bulk tidak ditemukan.' });

    const { nama_pic, departemen_pic, kontak_pic, tujuan_peminjaman, lokasi_pemasangan_id, catatan } = req.body;

    await pool.query(
      `UPDATE peminjaman_bulk SET nama_pic = ?, departemen_pic = ?, kontak_pic = ?,
       tujuan_peminjaman = ?, lokasi_pemasangan_id = ?, catatan = ?
       WHERE id = ?`,
      [
        nama_pic || loan[0].nama_pic,
        departemen_pic ?? loan[0].departemen_pic,
        kontak_pic ?? loan[0].kontak_pic,
        tujuan_peminjaman || loan[0].tujuan_peminjaman,
        lokasi_pemasangan_id || null,
        catatan ?? loan[0].catatan,
        req.params.id
      ]
    );

    await logAudit({ userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'update', dataSebelum: loan[0], dataSesudah: req.body, keterangan: `Edit pergerakan bulk: ${loan[0].kode_peminjaman}`, ipAddress: req.ip });
    res.json({ message: 'Data pergerakan bulk berhasil diperbarui.' });
  } catch (error) {
    console.error('Error edit bulk loan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** DELETE /api/loans/bulk/:id — Hapus pergerakan bulk & kembalikan stok */
router.delete('/bulk/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [loan] = await pool.query('SELECT * FROM peminjaman_bulk WHERE id = ?', [req.params.id]);
    if (loan.length === 0) return res.status(404).json({ error: 'Data pergerakan bulk tidak ditemukan.' });

    const l = loan[0];

    // Kembalikan stok jika transaksi masih aktif (belum dikembalikan sendiri)
    if (l.status === 'aktif') {
      await pool.query('UPDATE aset_bulk SET stok_tersedia = stok_tersedia + ? WHERE id = ?', [l.jumlah_dipinjam, l.aset_bulk_id]);
      if (l.booking_id) {
        await pool.query("UPDATE booking_aset SET status = 'aktif' WHERE id = ? AND status = 'digunakan'", [l.booking_id]);
      }
    }

    await pool.query('DELETE FROM peminjaman_bulk WHERE id = ?', [req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'peminjaman_bulk', recordId: parseInt(req.params.id), aksi: 'delete', dataSebelum: l, keterangan: `Hapus pergerakan bulk: ${l.kode_peminjaman}`, ipAddress: req.ip });
    res.json({ message: `Pergerakan ${l.kode_peminjaman} berhasil dihapus.` });
  } catch (error) {
    console.error('Error delete bulk loan:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
