const express = require('express');
const { getPool } = require('../database/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { getBookingDivisiFilter } = require('../utils/queryHelper');
const { logAudit } = require('../utils/auditLogger');
const { generateCode } = require('../utils/codeGenerator');
const { autoExpireBookings } = require('../utils/bookingExpiry');
const upload = require('../middleware/upload');

const router = express.Router();

// ─── GET /api/bookings ─────────────────────────────────────────────────
router.get('/', authenticate, async (req, res) => {
  try {
    // Auto-expire booking kadaluarsa sebelum mengembalikan data
    await autoExpireBookings();

    const pool = getPool();
    const { status } = req.query;

    let query = `SELECT * FROM view_booking_lengkap WHERE 1=1`;
    const params = [];
    
    // Gunakan fungsi helper untuk pembatasan data antar divisi
    const filter = getBookingDivisiFilter(req.user, 'aset_divisi_id', 'diproses_oleh');
    query += filter.filterString;
    params.push(...filter.filterParams);

    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }

    query += ' ORDER BY created_at DESC';

    const [rows] = await pool.query(query, params);
    res.json({ data: rows });
  } catch (error) {
    console.error('[GET /bookings] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── GET /api/bookings/my — Booking jatuh tempo milik user ini ─────────
router.get('/my', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const today = new Date().toISOString().split('T')[0];

    const [rows] = await pool.query(`
      SELECT * FROM view_booking_lengkap
      WHERE status = 'aktif'
        AND diproses_oleh = ?
        AND tanggal_mulai <= ?
        AND tanggal_selesai >= ?
      ORDER BY tanggal_mulai ASC
    `, [req.user.id, today, today]);

    res.json({ data: rows });
  } catch (error) {
    console.error('[GET /bookings/my] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

// ─── GET /api/bookings/asset/:tipe_aset/:id ────────────────────────────
router.get('/asset/:tipe_aset/:id', authenticate, async (req, res) => {
  try {
    const { tipe_aset, id } = req.params;
    const pool = getPool();

    const [rows] = await pool.query(`
      SELECT * FROM booking_aset
      WHERE tipe_aset = ? AND aset_id = ?
      AND status IN ('aktif', 'digunakan')
      AND tanggal_selesai >= CURDATE()
      ORDER BY tanggal_mulai ASC
    `, [tipe_aset, id]);

    res.json({ data: rows });
  } catch (error) {
    console.error('[GET /bookings/asset] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server saat memeriksa jadwal aset.' });
  }
});

// ─── POST /api/bookings — Buat booking baru ────────────────────────────
// Efek samping:
//   - Individual: kondisi aset → 'dipesan'
//   - Bulk:       stok_tersedia dikurangi jumlah yang dibooking
router.post('/', authenticate, async (req, res) => {
  try {
    const { tipe_aset, aset_id, jumlah_bulk, tanggal_mulai, tanggal_selesai, nama_pic, departemen_pic, keperluan } = req.body;

    if (!tipe_aset || !aset_id || !tanggal_mulai || !tanggal_selesai || !nama_pic || !keperluan) {
      return res.status(400).json({ error: 'Data wajib (aset, tanggal jangkauan, PIC, keperluan) belum terisi.' });
    }
    if (new Date(tanggal_mulai) > new Date(tanggal_selesai)) {
      return res.status(400).json({ error: 'Tanggal mulai tidak boleh melebihi tanggal selesai.' });
    }

    const pool = getPool();
    let stok_sebelum = null;
    let kondisi_id_sebelum = null;

    if (tipe_aset === 'individual') {
      // Cek overlap booking aktif/digunakan
      const [overlaps] = await pool.query(`
        SELECT id, nama_pic FROM booking_aset
        WHERE tipe_aset = 'individual' AND aset_id = ? AND status IN ('aktif','digunakan')
        AND (
          (tanggal_mulai <= ? AND tanggal_selesai >= ?) OR
          (tanggal_mulai <= ? AND tanggal_selesai >= ?) OR
          (tanggal_mulai >= ? AND tanggal_selesai <= ?)
        )
      `, [aset_id, tanggal_mulai, tanggal_mulai, tanggal_selesai, tanggal_selesai, tanggal_mulai, tanggal_selesai]);

      if (overlaps.length > 0) {
        return res.status(400).json({ error: `Aset ini sudah dibooking oleh ${overlaps[0].nama_pic} untuk rentang tanggal tersebut.` });
      }

      // Cek ketersediaan kondisi untuk referensi
      const [asetRows] = await pool.query('SELECT kondisi_id FROM aset_individual WHERE id = ? AND is_deleted = 0', [aset_id]);
      if (asetRows.length === 0) return res.status(404).json({ error: 'Aset tidak ditemukan.' });
      kondisi_id_sebelum = asetRows[0].kondisi_id;

      // Status aset_individual baru akan diubah ke 'dipesan' pada saat Approve.

    } else if (tipe_aset === 'bulk') {
      if (!jumlah_bulk || parseFloat(jumlah_bulk) <= 0) {
        return res.status(400).json({ error: 'Jumlah booking harus lebih dari 0.' });
      }

      const [bulkRows] = await pool.query(`
        SELECT (ab.stok_tersedia - COALESCE((SELECT SUM(jumlah_bulk) FROM booking_aset WHERE aset_id = ab.id AND tipe_aset='bulk' AND status='aktif'), 0)) AS stok_tersedia 
        FROM aset_bulk ab WHERE id = ? AND is_deleted = 0
      `, [aset_id]);
      if (bulkRows.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });

      const stokSkrg = parseFloat(bulkRows[0].stok_tersedia);
      if (stokSkrg < parseFloat(jumlah_bulk)) {
        return res.status(400).json({ error: `Stok tidak mencukupi. Tersedia: ${stokSkrg}.` });
      }

      stok_sebelum = stokSkrg;
      // Stok baru akan dipotong pada saat Approve.
    }

    const isAdmin = ['super_admin', 'admin_gudang'].includes(req.user.role_kode);
    const statusAwal = isAdmin ? 'aktif' : 'diajukan';

    // Jika Admin yang buat, langsung potong stok / ubah kondisi karena status otomatis 'aktif'
    if (isAdmin) {
      if (tipe_aset === 'individual') {
        const [dipesan] = await pool.query("SELECT id FROM opsi_dropdown WHERE kode = 'dipesan' LIMIT 1");
        if (dipesan.length > 0) {
          await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [dipesan[0].id, aset_id]);
        }
      }
      // Untuk tipe bulk, stok_tersedia dihitung dinamis dari booking yang aktif, jadi tidak perlu update fisik tabel aset_bulk.
    }

    const [result] = await pool.query(`
      INSERT INTO booking_aset
        (tipe_aset, aset_id, jumlah_bulk, tanggal_mulai, tanggal_selesai, nama_pic, departemen_pic, keperluan, diproses_oleh, stok_sebelum, kondisi_id_sebelum, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      tipe_aset, aset_id,
      tipe_aset === 'bulk' ? parseFloat(jumlah_bulk) : null,
      tanggal_mulai, tanggal_selesai, nama_pic, departemen_pic || null, keperluan,
      req.user.id, stok_sebelum, kondisi_id_sebelum, statusAwal
    ]);

    await logAudit({
      userId: req.user.id, tabel: 'booking_aset', recordId: result.insertId,
      aksi: 'create', dataSesudah: { tipe_aset, aset_id, tanggal_mulai, tanggal_selesai, jumlah_bulk, status: statusAwal },
      keterangan: `Booking PIC ${nama_pic}. ${tipe_aset === 'bulk' ? `Stok ditahan ${jumlah_bulk} unit.` : 'Status aset → Dipesan.'}`,
      ipAddress: req.ip
    });

    res.status(201).json({ message: 'Aset berhasil di-booking.', id: result.insertId, status: statusAwal });
  } catch (error) {
    console.error('[POST /bookings] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan sistem.' });
  }
});

// ─── PUT /api/bookings/:id/approve — Setujui booking ───────────────────
router.put('/:id/approve', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();

    const [bookings] = await pool.query('SELECT * FROM booking_aset WHERE id = ?', [id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking tidak ditemukan.' });
    if (bookings[0].status !== 'diajukan') return res.status(400).json({ error: 'Hanya booking berstatus Diajukan yang bisa disetujui.' });

    const booking = bookings[0];

    // Cek stok/kondisi saat approval dan potong
    if (booking.tipe_aset === 'individual') {
      const [aset] = await pool.query('SELECT ai.*, od.kode as kondisi_kode FROM aset_individual ai JOIN opsi_dropdown od ON ai.kondisi_id = od.id WHERE ai.id = ? AND ai.is_deleted = 0', [booking.aset_id]);
      if (aset.length === 0) return res.status(404).json({ error: 'Aset individual tidak ditemukan.' });
      if (!['tersedia_baru', 'tersedia_lama', 'dipesan'].includes(aset[0].kondisi_kode)) {
        return res.status(400).json({ error: `Aset tidak tersedia untuk di-approve. Kondisi saat ini: ${aset[0].kondisi_kode}` });
      }
      
      const [dipesan] = await pool.query("SELECT id FROM opsi_dropdown WHERE kode = 'dipesan' LIMIT 1");
      if (dipesan.length > 0) {
        await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [dipesan[0].id, booking.aset_id]);
      }
    } else if (booking.tipe_aset === 'bulk') {
      const [aset] = await pool.query(`
        SELECT (ab.stok_tersedia - COALESCE((SELECT SUM(jumlah_bulk) FROM booking_aset WHERE aset_id = ab.id AND tipe_aset='bulk' AND status='aktif'), 0)) AS stok_tersedia 
        FROM aset_bulk ab WHERE id = ? AND is_deleted = 0
      `, [booking.aset_id]);
      if (aset.length === 0) return res.status(404).json({ error: 'Aset bulk tidak ditemukan.' });
      if (aset[0].stok_tersedia < booking.jumlah_bulk) {
        return res.status(400).json({ error: `Stok fisik tidak mencukupi untuk di-approve. Tersedia: ${aset[0].stok_tersedia}` });
      }

      // stok_tersedia dihitung secara dinamis, jadi tidak perlu UPDATE tabel aset_bulk saat approve.
    }

    await pool.query(
      "UPDATE booking_aset SET status = 'aktif', disetujui_oleh = ?, tanggal_disetujui = NOW() WHERE id = ?",
      [req.user.id, id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'booking_aset', recordId: parseInt(id),
      aksi: 'update', dataSebelum: { status: 'diajukan' }, dataSesudah: { status: 'aktif' },
      keterangan: `Booking ID ${id} disetujui. Stok/Unit resmi dialokasikan.`, ipAddress: req.ip
    });

    res.json({ message: 'Booking berhasil disetujui. Stok telah dipotong.' });
  } catch (error) {
    console.error('[PUT /bookings/approve] Error:', error.message);
    res.status(500).json({ error: 'Kesalahan server.' });
  }
});

// ─── PUT /api/bookings/:id/reject — Tolak booking ──────────────────────
router.put('/:id/reject', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();

    const [bookings] = await pool.query('SELECT * FROM booking_aset WHERE id = ?', [id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking tidak ditemukan.' });
    const booking = bookings[0];
    if (booking.status !== 'diajukan') return res.status(400).json({ error: 'Hanya booking berstatus Diajukan yang bisa ditolak.' });

    // Karena stok BELUM dipotong jika masih 'diajukan', kita tidak perlu rollback stok/kondisi di sini.
    // Update status saja.
    
    await pool.query(
      "UPDATE booking_aset SET status = 'ditolak', disetujui_oleh = ?, tanggal_disetujui = NOW() WHERE id = ?",
      [req.user.id, id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'booking_aset', recordId: parseInt(id),
      aksi: 'update', dataSebelum: { status: 'diajukan' }, dataSesudah: { status: 'ditolak' },
      keterangan: `Booking ID ${id} ditolak.`, ipAddress: req.ip
    });

    res.json({ message: 'Booking berhasil ditolak.' });
  } catch (error) {
    console.error('[PUT /bookings/reject] Error:', error.message);
    res.status(500).json({ error: 'Kesalahan server.' });
  }
});

// ─── POST /api/bookings/:id/checkout — Ambil Barang (Booking → Digunakan) ─
router.post('/:id/checkout', authenticate, requireRole('super_admin', 'admin_gudang', 'operator'), upload.booking.single('foto_checkout'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Foto serah terima barang wajib diunggah saat checkout.' });
    }
    const { id } = req.params;
    const { lokasi_pemasangan_id, catatan_lokasi_detail, tujuan_peminjaman, jenis_transaksi = 'peminjaman', unitIds: rawUnitIds } = req.body;
    const foto_checkout = `/uploads/bookings/${req.file.filename}`;
    const pool = getPool();

    // Ambil data booking
    const [bookings] = await pool.query(`
      SELECT b.*,
             IF(b.tipe_aset = 'individual', ai.nama_aset, ab.nama_aset) AS nama_aset,
             IF(b.tipe_aset = 'individual', ai.divisi_id, ab.divisi_id) AS aset_divisi_id
      FROM booking_aset b
      LEFT JOIN aset_individual ai ON b.tipe_aset = 'individual' AND b.aset_id = ai.id
      LEFT JOIN aset_bulk ab ON b.tipe_aset = 'bulk' AND b.aset_id = ab.id
      WHERE b.id = ?
    `, [id]);

    if (bookings.length === 0) return res.status(404).json({ error: 'Booking tidak ditemukan.' });
    const booking = bookings[0];

    // Operator hanya boleh checkout booking yang asetnya berada di divisinya sendiri
    const isAdmin = ['super_admin', 'admin_gudang'].includes(req.user.role_kode);
    if (!isAdmin) {
      if (!req.user.divisi_id || booking.aset_divisi_id !== req.user.divisi_id) {
        return res.status(403).json({ error: 'Anda hanya dapat mengambil barang dari divisi Anda sendiri.' });
      }
    }

    if (booking.status !== 'aktif') {
      return res.status(400).json({ error: `Booking tidak dapat di-checkout. Status saat ini: ${booking.status}.` });
    }

    let kodePeminjaman;
    let loanId;
    const statusTransaksi = 'aktif'; // Pemasangan dimulai dari 'aktif', foto terpasang dikonfirmasi via finish-install

    if (booking.tipe_aset === 'individual') {
      // Generate kode
      kodePeminjaman = await generateCode('format_peminjaman', pool);

      // Buat record peminjaman tertaut booking (isi peminjam_id = user yang checkout)
      const [res1] = await pool.query(`
        INSERT INTO peminjaman (
          kode_peminjaman, aset_individual_id, jenis_transaksi, nama_pic, departemen_pic,
          tujuan_peminjaman, lokasi_pemasangan_id, catatan_lokasi_detail,
          status, diproses_oleh, peminjam_id, tanggal_pinjam, booking_id, foto_pengambilan
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)
      `, [
        kodePeminjaman, booking.aset_id, jenis_transaksi, booking.nama_pic, booking.departemen_pic || null,
        tujuan_peminjaman || booking.keperluan,
        lokasi_pemasangan_id || null, catatan_lokasi_detail || null,
        statusTransaksi, req.user.id, booking.diproses_oleh, booking.id, foto_checkout
      ]);
      loanId = res1.insertId;

      // Ubah kondisi aset → dipinjam
      const [kondisiDipinjam] = await pool.query("SELECT id FROM opsi_dropdown WHERE kode = 'dipinjam' LIMIT 1");
      if (kondisiDipinjam.length > 0) {
        await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [kondisiDipinjam[0].id, booking.aset_id]);
      }

    } else {
      // --- BULK ASSET CHECKOUT ---
      kodePeminjaman = await generateCode('format_peminjaman_bulk', pool);

      const [res2] = await pool.query(`
        INSERT INTO peminjaman_bulk (
          kode_peminjaman, aset_bulk_id, jenis_transaksi, nama_pic, departemen_pic,
          jumlah_dipinjam, tujuan_peminjaman, catatan,
          status, diproses_oleh, peminjam_id, tanggal_pinjam, booking_id, foto_pengambilan
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)
      `, [
        kodePeminjaman, booking.aset_id, jenis_transaksi, booking.nama_pic, booking.departemen_pic || null,
        booking.jumlah_bulk, tujuan_peminjaman || booking.keperluan, null,
        statusTransaksi, req.user.id, booking.diproses_oleh, booking.id, foto_checkout
      ]);
      loanId = res2.insertId;

      // Update stok pillar di aset_bulk
      await pool.query(
        'UPDATE aset_bulk SET stok_tersedia = GREATEST(0, stok_tersedia - ?) WHERE id = ?',
        [booking.jumlah_bulk, booking.aset_id]
      );
    }

    const statusBookingBaru = 'digunakan'; // Booking tetap 'digunakan' hingga pemasangan diverifikasi admin
    
    // Ubah status booking + simpan foto checkout + checkout_oleh + tanggal_checkout
    await pool.query(
      "UPDATE booking_aset SET status = ?, foto_checkout = ?, checkout_oleh = ?, tanggal_checkout = NOW() WHERE id = ?",
      [statusBookingBaru, foto_checkout, req.user.id, id]
    );

    await logAudit({
      userId: req.user.id, tabel: 'booking_aset', recordId: parseInt(id),
      aksi: 'update', dataSebelum: { status: 'aktif' }, dataSesudah: { status: statusBookingBaru },
      keterangan: `Booking checkout → Peminjaman ${kodePeminjaman} (${jenis_transaksi}) dibuat otomatis.`,
      ipAddress: req.ip
    });

    res.json({
      message: `Barang berhasil diambil. Peminjaman ${kodePeminjaman} telah tercatat.`,
      kode_peminjaman: kodePeminjaman,
      loan_id: loanId
    });
  } catch (error) {
    console.error('[POST /bookings/checkout] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan sistem.' });
  }
});

// ─── PUT /api/bookings/:id/cancel — Batalkan booking ──────────────────
router.put('/:id/cancel', authenticate, requireRole('super_admin', 'admin_gudang', 'manajemen'), async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();

    const [bookings] = await pool.query('SELECT * FROM booking_aset WHERE id = ?', [id]);
    if (bookings.length === 0) return res.status(404).json({ error: 'Booking tidak ditemukan.' });
    const booking = bookings[0];
    if (booking.status !== 'aktif') return res.status(400).json({ error: 'Hanya booking berstatus Aktif yang bisa dibatalkan.' });

    // Pulihkan stok/kondisi aset
    await _rollbackAsset(pool, booking);

    await pool.query("UPDATE booking_aset SET status = 'dibatalkan' WHERE id = ?", [id]);

    await logAudit({
      userId: req.user.id, tabel: 'booking_aset', recordId: parseInt(id),
      aksi: 'update', dataSebelum: { status: 'aktif' }, dataSesudah: { status: 'dibatalkan' },
      keterangan: `Booking ID ${id} dibatalkan. Stok/status aset dipulihkan.`, ipAddress: req.ip
    });

    res.json({ message: 'Booking dibatalkan. Stok/status aset telah dipulihkan.' });
  } catch (error) {
    console.error('[PUT /bookings/cancel] Error:', error.message);
    res.status(500).json({ error: 'Kesalahan server.' });
  }
});

// ─── Helper: rollback stok/kondisi saat booking dibatalkan ────────────
async function _rollbackAsset(pool, booking) {
  if (booking.tipe_aset === 'individual' && booking.status === 'aktif') {
    const [aset] = await pool.query('SELECT kondisi_id_sebelum FROM booking_aset WHERE id = ?', [booking.id]);
    if (aset.length > 0 && aset[0].kondisi_id_sebelum) {
      await pool.query('UPDATE aset_individual SET kondisi_id = ? WHERE id = ?', [aset[0].kondisi_id_sebelum, booking.aset_id]);
    }
  }
  // Untuk tipe bulk, pembatalan akan otomatis mengembalikan "stok tersedia" yang dihitung secara dinamis.
}

// ─── PUT /api/bookings/:id/foto — Ganti foto checkout ──────────────────────
router.put('/:id/foto', authenticate, requireRole('super_admin', 'admin_gudang'), upload.booking.single('foto_checkout'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File foto wajib diunggah.' });
    const pool = getPool();
    const [rows] = await pool.query('SELECT id FROM booking_aset WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Booking tidak ditemukan.' });
    const foto_checkout = `/uploads/bookings/${req.file.filename}`;
    await pool.query('UPDATE booking_aset SET foto_checkout = ? WHERE id = ?', [foto_checkout, req.params.id]);
    await logAudit({ userId: req.user.id, tabel: 'booking_aset', recordId: parseInt(req.params.id), aksi: 'update', dataSesudah: { foto_checkout }, keterangan: `Mengganti foto checkout booking ID ${req.params.id}`, ipAddress: req.ip });
    res.json({ message: 'Foto checkout berhasil diperbarui.', foto_checkout });
  } catch (error) {
    console.error('[PUT /bookings/foto] Error:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
