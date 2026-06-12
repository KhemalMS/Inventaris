const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole, requireApproval } = require('../middleware/auth');
const { getDivisiFilter } = require('../utils/queryHelper');
const { logAudit } = require('../utils/auditLogger');
const { generateCode } = require('../utils/codeGenerator');
const router = express.Router();

/** GET /api/disposal - Daftar disposal */
router.get('/', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const { status, page = 1, limit = 25 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let query = `SELECT * FROM view_disposal_lengkap WHERE 1=1`;
    let params = [];

    const filter = getDivisiFilter(req.user, 'aset_divisi_id');
    if (filter.filterString) {
      query += filter.filterString;
      params.push(...filter.filterParams);
    }

    if (status) { query += ' AND status = ?'; params.push(status); }
    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);

    const [rows] = await pool.query(query, params);
    
    // Hitung total nilai anggaran
    let totalQuery = `SELECT SUM(nilai_lelang) as total_anggaran FROM view_disposal_lengkap WHERE status = 'selesai'`;
    let totalParams = [];
    if (filter.filterString) {
      totalQuery += filter.filterString;
      totalParams.push(...filter.filterParams);
    }
    const [totalRow] = await pool.query(totalQuery, totalParams);

    res.json({ data: rows, meta: { total_anggaran_terdisposal: totalRow[0].total_anggaran || 0 } });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** POST /api/disposal - Ajukan disposal */
router.post('/', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { tipe_aset = 'individual', aset_individual_id, aset_bulk_id, jumlah_bulk, tipe_disposal_id, keterangan } = req.body;
    if (!tipe_disposal_id) return res.status(400).json({ error: 'Tipe disposal wajib diisi.' });

    const pool = getPool();

    if (tipe_aset === 'individual') {
      if (!aset_individual_id) return res.status(400).json({ error: 'Aset individual wajib diisi.' });
      
      const [aset] = await pool.query(
        `SELECT ai.*, od.kode as kondisi_kode FROM aset_individual ai JOIN opsi_dropdown od ON ai.kondisi_id = od.id WHERE ai.id = ?`,
        [aset_individual_id]
      );
      if (aset.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
      if (!aset[0].kondisi_kode.includes('rusak')) return res.status(400).json({ error: 'Hanya aset berstatus RUSAK yang dapat diajukan disposal.' });
    } else {
      if (!aset_bulk_id || !jumlah_bulk || jumlah_bulk <= 0) return res.status(400).json({ error: 'Aset bulk dan jumlah wajib diisi dengan benar.' });
      
      const [aset] = await pool.query(
        'SELECT stok_tersedia FROM aset_bulk WHERE id = ? AND is_deleted = 0',
        [aset_bulk_id]
      );
      if (aset.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });
      if (aset[0].stok_tersedia < jumlah_bulk) return res.status(400).json({ error: `Stok tersedia tidak mencukupi (Sisa: ${aset[0].stok_tersedia}).` });
    }

    // Generate kode disposal
    const kodeDisposal = await generateCode('format_disposal', pool);

    const [result] = await pool.query(
      'INSERT INTO disposal (kode_disposal, tipe_aset, aset_individual_id, aset_bulk_id, jumlah_bulk, tipe_disposal_id, diajukan_oleh, tanggal_pengajuan, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?)',
      [kodeDisposal, tipe_aset, aset_individual_id || null, aset_bulk_id || null, jumlah_bulk || null, tipe_disposal_id, req.user.id, keterangan || null]
    );

    // Tidak perlu update stok_tersedia secara fisik karena dihitung secara dinamis dari tabel disposal (status diajukan/disetujui)

    await logAudit({ userId: req.user.id, tabel: 'disposal', recordId: result.insertId, aksi: 'create', dataSesudah: { kode_disposal: kodeDisposal, tipe_aset }, keterangan: `Pengajuan disposal: ${kodeDisposal}`, ipAddress: req.ip });
    res.status(201).json({ message: 'Pengajuan disposal berhasil.', kode_disposal: kodeDisposal });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/disposal/:id/approve - Setujui disposal */
router.put('/:id/approve', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [disposal] = await pool.query('SELECT * FROM disposal WHERE id = ? AND status = "diajukan"', [req.params.id]);
    if (disposal.length === 0) return res.status(404).json({ error: 'Disposal tidak ditemukan or sudah diproses.' });

    await pool.query("UPDATE disposal SET status = 'disetujui', disetujui_oleh = ?, tanggal_persetujuan = NOW() WHERE id = ?", [req.user.id, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'disposal', recordId: parseInt(req.params.id), aksi: 'status_change', dataSesudah: { status: 'disetujui' }, keterangan: `Menyetujui disposal ${disposal[0].kode_disposal}`, ipAddress: req.ip });
    res.json({ message: 'Disposal berhasil disetujui.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/disposal/:id/reject - Tolak disposal */
router.put('/:id/reject', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const pool = getPool();
    const [disposal] = await pool.query('SELECT * FROM disposal WHERE id = ? AND status = "diajukan"', [req.params.id]);
    if (disposal.length === 0) return res.status(404).json({ error: 'Disposal tidak ditemukan.' });

    await pool.query("UPDATE disposal SET status = 'ditolak', disetujui_oleh = ? WHERE id = ?", [req.user.id, req.params.id]);
    
    // Tidak perlu kembalikan stok fisik karena perhitungan stok_tersedia otomatis mengabaikan disposal yang 'ditolak'

    await logAudit({ userId: req.user.id, tabel: 'disposal', recordId: parseInt(req.params.id), aksi: 'status_change', dataSesudah: { status: 'ditolak' }, keterangan: `Menolak disposal ${disposal[0].kode_disposal}`, ipAddress: req.ip });
    res.json({ message: 'Disposal berhasil ditolak.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/** PUT /api/disposal/:id/execute - Eksekusi disposal */
router.put('/:id/execute', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { nilai_lelang, nomor_berita_acara } = req.body;
    if (!nomor_berita_acara) return res.status(400).json({ error: 'Nomor berita acara wajib diisi.' });

    const pool = getPool();
    const [disposal] = await pool.query('SELECT * FROM disposal WHERE id = ? AND status = "disetujui"', [req.params.id]);
    if (disposal.length === 0) return res.status(404).json({ error: 'Disposal yang disetujui tidak ditemukan.' });

    const [tipeDisposal] = await pool.query('SELECT kode FROM opsi_dropdown WHERE id = ?', [disposal[0].tipe_disposal_id]);
    const statusKode = (tipeDisposal.length > 0 && tipeDisposal[0].kode === 'lelang') ? 'dilelang' : 'dimusnahkan';

    if (disposal[0].tipe_aset === 'individual') {
      // Ambil data aset sebelum di-NULL-kan (untuk snapshot)
      const [asetData] = await pool.query(
        `SELECT ai.nama_aset, ai.kode_aset, l.nama_lokasi
         FROM aset_individual ai
         LEFT JOIN lokasi l ON ai.lokasi_gudang_id = l.id
         WHERE ai.id = ?`,
        [disposal[0].aset_individual_id]
      );
      const snap = asetData[0] || {};

      // Update kondisi
      const [kondisi] = await pool.query(
        "SELECT id FROM opsi_dropdown WHERE kategori = 'kondisi_aset' AND kode = ?",
        [statusKode]
      );

      // Soft-delete + NULL-kan lokasi_gudang_id agar lokasi/data master bisa dihapus
      await pool.query(
        `UPDATE aset_individual
         SET is_deleted = 1,
             kondisi_id       = COALESCE(?, kondisi_id),
             lokasi_gudang_id = NULL
         WHERE id = ?`,
        [kondisi[0]?.id || null, disposal[0].aset_individual_id]
      );

      // Simpan snapshot ke record disposal agar tetap bisa dilihat di log
      await pool.query(
        `UPDATE disposal
         SET lokasi_aset_snapshot = ?,
             nama_aset_snapshot   = ?,
             kode_aset_snapshot   = ?
         WHERE id = ?`,
        [snap.nama_lokasi || null, snap.nama_aset || null, snap.kode_aset || null, req.params.id]
      );
    } else {
      // Potong stok_tersedia dan total_stok sesuai jumlah disposal
      await pool.query(
        'UPDATE aset_bulk SET stok_tersedia = GREATEST(0, stok_tersedia - ?), total_stok = GREATEST(0, total_stok - ?) WHERE id = ?',
        [disposal[0].jumlah_bulk, disposal[0].jumlah_bulk, disposal[0].aset_bulk_id]
      );

      // Jika total_stok habis, NULL-kan lokasi
      await pool.query(
        'UPDATE aset_bulk SET lokasi_gudang_id = NULL WHERE id = ? AND ROUND(total_stok, 2) <= 0',
        [disposal[0].aset_bulk_id]
      );
    }

    // Update disposal
    await pool.query(
      "UPDATE disposal SET status = 'selesai', tanggal_eksekusi = NOW(), nilai_lelang = ?, nomor_berita_acara = ? WHERE id = ?",
      [nilai_lelang || null, nomor_berita_acara, req.params.id]
    );

    await logAudit({ userId: req.user.id, tabel: 'disposal', recordId: parseInt(req.params.id), aksi: 'status_change', dataSesudah: { status: 'selesai', nilai_lelang, nomor_berita_acara }, keterangan: `Eksekusi disposal ${disposal[0].kode_disposal} - ${statusKode}`, ipAddress: req.ip });
    res.json({ message: `Disposal berhasil dieksekusi. Aset telah di-${statusKode.replace('di', '')}.` });
  } catch (error) {
    console.error('Error execute disposal:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
