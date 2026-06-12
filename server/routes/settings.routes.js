const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');

const router = express.Router();

// GET /api/settings - Mengambil semua pengaturan format kode
router.get('/', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT kunci, nilai, deskripsi FROM pengaturan_sistem ORDER BY kunci ASC');
    res.json({ data: rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// PUT /api/settings - Menyimpan pengaturan format kode
router.put('/', authenticate, requireRole('super_admin'), async (req, res) => {
  const conn = await getPool().getConnection();
  try {
    const { settings } = req.body; // array of { kunci, nilai }
    if (!settings || !Array.isArray(settings)) {
      return res.status(400).json({ error: 'Data settings tidak valid.' });
    }

    await conn.beginTransaction();

    for (const s of settings) {
      if (s.kunci && s.nilai) {
        // Update format
        await conn.query('UPDATE pengaturan_sistem SET nilai = ? WHERE kunci = ?', [s.nilai, s.kunci]);
      }
    }

    await conn.commit();

    await logAudit({
      userId: req.user.id,
      tabel: 'pengaturan_sistem',
      recordId: null,
      aksi: 'update',
      dataSesudah: { settings },
      keterangan: 'Memperbarui format kode auto-generate',
      ipAddress: req.ip
    });

    res.json({ message: 'Pengaturan format kode berhasil disimpan.' });
  } catch (error) {
    await conn.rollback();
    console.error(error);
    res.status(500).json({ error: 'Terjadi kesalahan saat menyimpan pengaturan.' });
  } finally {
    conn.release();
  }
});

module.exports = router;
