const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');
const { generateCode } = require('../utils/codeGenerator');
const upload = require('../middleware/upload');

const router = express.Router();

// ─── GET /api/repairs ─────────────────────────────────────────────────────────
router.get('/', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const { status } = req.query;

    let query = `
      SELECT pa.*,
             ai.kode_aset, ai.nama_aset, ai.serial_number, ai.spesifikasi,
             od_sebelum.nilai AS kondisi_sebelum_nama, od_sebelum.kode AS kondisi_sebelum_kode,
             od_sesudah.nilai AS kondisi_sesudah_nama,
             u.nama_lengkap AS nama_operator
      FROM perbaikan_aset pa
      JOIN aset_individual ai  ON pa.aset_individual_id = ai.id
      JOIN opsi_dropdown od_sebelum ON pa.kondisi_sebelum_id = od_sebelum.id
      LEFT JOIN opsi_dropdown od_sesudah ON pa.kondisi_sesudah_id = od_sesudah.id
      LEFT JOIN users u ON pa.diproses_oleh = u.id
      WHERE 1=1
    `;
    const params = [];

    if (status) { query += ' AND pa.status = ?'; params.push(status); }

    query += ' ORDER BY pa.created_at DESC';

    const [rows] = await pool.query(query, params);
    res.json({ data: rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── GET /api/repairs/:id ─────────────────────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(`
      SELECT pa.*,
             ai.kode_aset, ai.nama_aset, ai.serial_number, ai.spesifikasi,
             od_sebelum.nilai AS kondisi_sebelum_nama,
             od_sesudah.nilai AS kondisi_sesudah_nama,
             u.nama_lengkap AS nama_operator
      FROM perbaikan_aset pa
      JOIN aset_individual ai ON pa.aset_individual_id = ai.id
      JOIN opsi_dropdown od_sebelum ON pa.kondisi_sebelum_id = od_sebelum.id
      LEFT JOIN opsi_dropdown od_sesudah ON pa.kondisi_sesudah_id = od_sesudah.id
      LEFT JOIN users u ON pa.diproses_oleh = u.id
      WHERE pa.id = ?
    `, [req.params.id]);

    if (rows.length === 0) return res.status(404).json({ error: 'Tiket perbaikan tidak ditemukan.' });
    res.json({ data: rows[0] });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── POST /api/repairs — Buat tiket perbaikan baru ───────────────────────────
router.post('/', authenticate, requireRole('super_admin', 'admin_gudang'), upload.repair.single('foto_kerusakan'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto kerusakan wajib diunggah sebagai bukti kondisi aset.' });
    }
    const {
      aset_individual_id, deskripsi_kerusakan, jenis_perbaikan,
      nama_vendor, kontak_vendor, estimasi_biaya
    } = req.body;

    if (!aset_individual_id || !deskripsi_kerusakan || !jenis_perbaikan) {
      return res.status(400).json({ error: 'Field wajib: aset, deskripsi kerusakan, jenis perbaikan.' });
    }

    const foto_kerusakan = `/uploads/repairs/${req.file.filename}`;
    const pool = getPool();

    // Ambil kondisi aset saat ini
    const [asets] = await pool.query(
      'SELECT ai.*, od.kode AS kondisi_kode FROM aset_individual ai JOIN opsi_dropdown od ON ai.kondisi_id = od.id WHERE ai.id = ? AND ai.is_deleted = 0',
      [aset_individual_id]
    );
    if (asets.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });

    const aset = asets[0];
    if (!aset.kondisi_kode.includes('rusak')) {
      return res.status(400).json({ error: `Hanya aset berkondisi "Rusak" yang dapat didaftarkan untuk perbaikan. Kondisi saat ini: ${aset.kondisi_kode}` });
    }

    // Cek apakah ada tiket aktif yang sudah ada untuk aset ini
    const [existingTickets] = await pool.query(
      "SELECT id FROM perbaikan_aset WHERE aset_individual_id = ? AND status IN ('antrian', 'dalam_proses')",
      [aset_individual_id]
    );
    if (existingTickets.length > 0) {
      return res.status(400).json({ error: 'Aset ini sudah memiliki tiket perbaikan yang sedang aktif.' });
    }

    // Generate kode perbaikan
    const kodePerbaikan = await generateCode('format_perbaikan', pool);

    const [result] = await pool.query(
      `INSERT INTO perbaikan_aset 
        (kode_perbaikan, aset_individual_id, kondisi_sebelum_id, deskripsi_kerusakan,
         jenis_perbaikan, nama_vendor, kontak_vendor, estimasi_biaya, foto_kerusakan, diproses_oleh)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        kodePerbaikan, aset_individual_id, aset.kondisi_id, deskripsi_kerusakan,
        jenis_perbaikan, nama_vendor || null, kontak_vendor || null,
        estimasi_biaya || null, foto_kerusakan, req.user.id
      ]
    );

    await logAudit({
      userId: req.user.id, tabel: 'perbaikan_aset', recordId: result.insertId,
      aksi: 'create', dataSesudah: { kodePerbaikan, aset_individual_id, jenis_perbaikan },
      keterangan: `Tiket perbaikan ${kodePerbaikan} dibuat untuk aset ${aset.kode_aset}`,
      ipAddress: req.ip
    });

    res.status(201).json({ message: 'Tiket perbaikan berhasil dibuat.', kode_perbaikan: kodePerbaikan, id: result.insertId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── PUT /api/repairs/:id/process — Mulai proses perbaikan ───────────────────
router.put('/:id/process', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const pool = getPool();
    const [repairs] = await pool.query('SELECT * FROM perbaikan_aset WHERE id = ?', [req.params.id]);
    if (repairs.length === 0) return res.status(404).json({ error: 'Tiket tidak ditemukan.' });
    if (repairs[0].status !== 'antrian') return res.status(400).json({ error: 'Tiket bukan dalam status antrian.' });

    const { nama_vendor, kontak_vendor, estimasi_biaya } = req.body;

    await pool.query(
      "UPDATE perbaikan_aset SET status = 'dalam_proses', nama_vendor = COALESCE(?, nama_vendor), kontak_vendor = COALESCE(?, kontak_vendor), estimasi_biaya = COALESCE(?, estimasi_biaya) WHERE id = ?",
      [nama_vendor || null, kontak_vendor || null, estimasi_biaya || null, req.params.id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'perbaikan_aset', recordId: parseInt(req.params.id),
      aksi: 'update', dataSebelum: { status: 'antrian' }, dataSesudah: { status: 'dalam_proses' },
      keterangan: `Tiket ${repairs[0].kode_perbaikan} mulai diproses`, ipAddress: req.ip
    });

    res.json({ message: 'Status perbaikan diperbarui: Dalam Proses.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── PUT /api/repairs/:id/complete — Selesaikan perbaikan ────────────────────
router.put('/:id/complete', authenticate, requireRole('super_admin', 'admin_gudang'), upload.repair.single('foto_hasil'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto hasil perbaikan wajib diunggah sebagai bukti penyelesaian.' });
    }
    const { kondisi_sesudah_id, catatan_hasil, biaya_aktual } = req.body;

    if (!kondisi_sesudah_id) {
      return res.status(400).json({ error: 'Kondisi aset setelah perbaikan wajib diisi.' });
    }

    const foto_hasil = `/uploads/repairs/${req.file.filename}`;
    const pool = getPool();
    const [repairs] = await pool.query('SELECT * FROM perbaikan_aset WHERE id = ?', [req.params.id]);
    if (repairs.length === 0) return res.status(404).json({ error: 'Tiket tidak ditemukan.' });

    const repair = repairs[0];
    if (!['antrian', 'dalam_proses'].includes(repair.status)) {
      return res.status(400).json({ error: 'Tiket sudah selesai atau tidak dapat diproses.' });
    }

    // Selesaikan tiket perbaikan
    await pool.query(
      `UPDATE perbaikan_aset SET 
         status = 'selesai', kondisi_sesudah_id = ?, catatan_hasil = ?,
         biaya_aktual = ?, foto_hasil = ?, tanggal_selesai_servis = NOW()
       WHERE id = ?`,
      [kondisi_sesudah_id, catatan_hasil || null, biaya_aktual || null, foto_hasil, req.params.id]
    );

    // Update kondisi aset kembali ke kondisi sesudah perbaikan
    await pool.query(
      'UPDATE aset_individual SET kondisi_id = ?, catatan_kondisi = ? WHERE id = ?',
      [kondisi_sesudah_id, `Selesai perbaikan ${repair.kode_perbaikan}. ${catatan_hasil || ''}`, repair.aset_individual_id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'perbaikan_aset', recordId: repair.id,
      aksi: 'update',
      dataSebelum: { status: repair.status },
      dataSesudah: { status: 'selesai', kondisi_sesudah_id, biaya_aktual, foto_hasil },
      keterangan: `Perbaikan ${repair.kode_perbaikan} selesai. Aset dikembalikan ke inventaris.`,
      ipAddress: req.ip
    });

    res.json({ message: 'Perbaikan selesai. Aset telah dikembalikan ke inventaris dengan kondisi baru.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── PUT /api/repairs/:id/irreparable — Tidak dapat diperbaiki ───────────────
router.put('/:id/irreparable', authenticate, requireRole('super_admin', 'admin_gudang'), async (req, res) => {
  try {
    const { catatan_hasil } = req.body;
    const pool = getPool();

    const [repairs] = await pool.query('SELECT * FROM perbaikan_aset WHERE id = ?', [req.params.id]);
    if (repairs.length === 0) return res.status(404).json({ error: 'Tiket tidak ditemukan.' });

    const repair = repairs[0];
    if (!['antrian', 'dalam_proses'].includes(repair.status)) {
      return res.status(400).json({ error: 'Tiket sudah selesai atau tidak dapat diubah.' });
    }

    await pool.query(
      "UPDATE perbaikan_aset SET status = 'tidak_dapat_diperbaiki', catatan_hasil = ?, tanggal_selesai_servis = NOW() WHERE id = ?",
      [catatan_hasil || null, req.params.id]
    );

    // Aset tetap berstatus "rusak", siap untuk disposal
    await pool.query(
      "UPDATE aset_individual SET catatan_kondisi = ? WHERE id = ?",
      [`Tidak dapat diperbaiki (${repair.kode_perbaikan}). ${catatan_hasil || ''} — Siap untuk Disposal/Pemusnahan.`, repair.aset_individual_id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'perbaikan_aset', recordId: repair.id,
      aksi: 'update',
      dataSebelum: { status: repair.status },
      dataSesudah: { status: 'tidak_dapat_diperbaiki' },
      keterangan: `Aset ${repair.kode_perbaikan} dinyatakan tidak dapat diperbaiki. Siap disposal.`,
      ipAddress: req.ip
    });

    res.json({ message: 'Aset ditandai tidak dapat diperbaiki. Silakan lanjutkan ke proses Disposal.' });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── PUT /api/repairs/:id/foto-kerusakan — Ganti foto kerusakan ──────────────
router.put('/:id/foto-kerusakan', authenticate, requireRole('super_admin', 'admin_gudang'), upload.repair.single('foto_kerusakan'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File foto wajib diunggah.' });
    const pool = getPool();
    const [rows] = await pool.query('SELECT id FROM perbaikan_aset WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Tiket tidak ditemukan.' });
    const foto_kerusakan = `/uploads/repairs/${req.file.filename}`;
    await pool.query('UPDATE perbaikan_aset SET foto_kerusakan = ? WHERE id = ?', [foto_kerusakan, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'perbaikan_aset', recordId: parseInt(req.params.id), aksi: 'update', dataSesudah: { foto_kerusakan }, keterangan: `Mengganti foto kerusakan tiket ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Foto kerusakan berhasil diperbarui.', foto_kerusakan });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── PUT /api/repairs/:id/foto-hasil — Ganti foto hasil perbaikan ─────────────
router.put('/:id/foto-hasil', authenticate, requireRole('super_admin', 'admin_gudang'), upload.repair.single('foto_hasil'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File foto wajib diunggah.' });
    const pool = getPool();
    const [rows] = await pool.query('SELECT id FROM perbaikan_aset WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Tiket tidak ditemukan.' });
    const foto_hasil = `/uploads/repairs/${req.file.filename}`;
    await pool.query('UPDATE perbaikan_aset SET foto_hasil = ? WHERE id = ?', [foto_hasil, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'perbaikan_aset', recordId: parseInt(req.params.id), aksi: 'update', dataSesudah: { foto_hasil }, keterangan: `Mengganti foto hasil perbaikan tiket ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Foto hasil perbaikan berhasil diperbarui.', foto_hasil });
  } catch (error) {
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
