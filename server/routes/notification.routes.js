const express = require('express');
const { getPool } = require('../database/db');
const { authenticate } = require('../middleware/auth');
const { getDivisiFilter } = require('../utils/queryHelper');

const router = express.Router();

/**
 * GET /api/notifications
 * Notifikasi berdasarkan role pengguna.
 * ✅ OPTIMASI: Query-query independen dijalankan paralel dengan Promise.all()
 */
router.get('/', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const { id: userId, role_kode } = req.user;
    let notifications = [];

    // Ambil ID notifikasi yang sudah dibaca oleh user ini
    const [readRecords] = await pool.query('SELECT notification_id FROM user_notification_reads WHERE user_id = ?', [userId]);
    const readIds = new Set(readRecords.map(r => r.notification_id));

    // ── Admin Gudang & Super Admin ────────────────────────────────────────
    if (role_kode === 'admin_gudang' || role_kode === 'super_admin') {

      const filterAi = getDivisiFilter(req.user, 'ai.divisi_id');
      const filterAsetDiv = getDivisiFilter(req.user, 'aset_divisi_id');

      // Bangun semua query sebagai string terlebih dahulu
      const dueLoansQuery = `
        SELECT p.kode_peminjaman, p.tanggal_rencana_kembali, p.nama_pic,
               ai.nama_aset
        FROM peminjaman p
        JOIN aset_individual ai ON p.aset_individual_id = ai.id
        WHERE p.status = 'aktif'
          AND p.tanggal_rencana_kembali IS NOT NULL
          AND p.tanggal_rencana_kembali <= DATE_ADD(NOW(), INTERVAL 3 DAY)
        ${filterAi.filterString}
        ORDER BY p.tanggal_rencana_kembali ASC LIMIT 8
      `;

      const rusakQuery = `
        SELECT ai.kode_aset, ai.nama_aset, od.nilai as kondisi_nama, ai.updated_at
        FROM aset_individual ai
        JOIN opsi_dropdown od ON ai.kondisi_id = od.id
        WHERE od.kode = 'rusak'
          AND ai.is_deleted = 0
          AND ai.id NOT IN (SELECT aset_individual_id FROM perbaikan_aset WHERE status IN ('antrian','dalam_proses'))
        ${filterAi.filterString}
        ORDER BY ai.updated_at DESC LIMIT 5
      `;

      const dueBookingQuery = `
        SELECT id, nama_pic, tanggal_mulai, tanggal_selesai, tipe_aset,
               nama_pembuat, nama_aset
        FROM view_booking_lengkap
        WHERE status = 'aktif'
          AND tanggal_mulai <= CURDATE()
          AND tanggal_selesai >= CURDATE()
        ${filterAsetDiv.filterString}
        ORDER BY tanggal_mulai ASC LIMIT 10
      `;

      // Bangun array promise — expired booking hanya untuk super_admin
      const promises = [
        pool.query(dueLoansQuery, [...filterAi.filterParams]),
        pool.query(rusakQuery, [...filterAi.filterParams]),
        pool.query(dueBookingQuery, [...filterAsetDiv.filterParams]),
        // Aset pending persetujuan
        pool.query(`
          SELECT 'individual' as tipe, ai.id, ai.nama_aset, ai.kode_aset, ai.created_at,
                 uc.nama_lengkap as dibuat_oleh
          FROM aset_individual ai
          LEFT JOIN users uc ON ai.created_by = uc.id
          WHERE ai.status_persetujuan = 'pending' AND ai.is_deleted = 0
          UNION ALL
          SELECT 'bulk' as tipe, ab.id, ab.nama_aset, ab.kode_aset, ab.created_at,
                 uc.nama_lengkap as dibuat_oleh
          FROM aset_bulk ab
          LEFT JOIN users uc ON ab.created_by = uc.id
          WHERE ab.status_persetujuan = 'pending' AND ab.is_deleted = 0
          ORDER BY created_at DESC
          LIMIT 10
        `),
        // Akun terkunci (Security Alert)
        pool.query('SELECT id, username, updated_at FROM users WHERE is_locked = 1'),
      ];

      // Expired booking hanya super_admin
      if (role_kode === 'super_admin') {
        promises.push(pool.query(`
          SELECT id, nama_pic, tanggal_selesai, nama_aset
          FROM view_booking_lengkap
          WHERE status = 'aktif'
            AND tanggal_selesai < CURDATE()
          ORDER BY tanggal_selesai ASC
          LIMIT 5
        `));
      }

      // Jalankan semua query paralel
      const results = await Promise.all(promises);
      const [[nearDueLoans], [rusak], [dueBookings], [pendingAsets], [lockedUsers]] = results;
      const expiredBookings = role_kode === 'super_admin' ? results[5][0] : [];

      // 1. Peminjaman mendekati jatuh tempo
      nearDueLoans.forEach(l => {
        const isOverdue = new Date(l.tanggal_rencana_kembali) < new Date();
        notifications.push({
          id: `near-due-${l.kode_peminjaman}`,
          icon: isOverdue ? 'warning' : 'schedule',
          color: isOverdue ? 'red' : 'yellow',
          message: isOverdue
            ? `⚠️ Terlambat: Peminjaman ${l.kode_peminjaman} (${l.nama_aset}) oleh ${l.nama_pic} sudah melewati tanggal kembali!`
            : `⏰ Hampir jatuh tempo: Peminjaman ${l.kode_peminjaman} (${l.nama_aset}) harus dikembalikan ${new Date(l.tanggal_rencana_kembali).toLocaleDateString('id-ID')}.`,
          time: l.tanggal_rencana_kembali,
          link: '/mutasi?tab=aktif'
        });
      });

      // 2. Aset rusak belum ditangani
      rusak.forEach(a => {
        notifications.push({
          id: `rusak-${a.kode_aset}`,
          icon: 'build',
          color: 'red',
          message: `🔧 Aset rusak belum ditangani: ${a.nama_aset} (${a.kode_aset}). Daftarkan ke modul Perbaikan Aset.`,
          time: a.updated_at,
          link: '/perbaikan'
        });
      });

      // 3. Booking aktif yang sudah tiba tanggal mulainya
      dueBookings.forEach(b => {
        const isTerlambat = new Date(b.tanggal_mulai) < new Date(new Date().setHours(0, 0, 0, 0));
        const buatOleh = b.nama_pembuat || b.nama_pic;
        notifications.push({
          id: `booking-due-${b.id}`,
          icon: 'event_available',
          color: isTerlambat ? 'red' : 'orange',
          message: isTerlambat
            ? `⚠️ Booking TERLAMBAT: "${b.nama_aset}" (oleh ${buatOleh}) sudah lewat tanggal mulai! Segera lakukan Pergerakan Aset sebelum ${new Date(b.tanggal_selesai).toLocaleDateString('id-ID')}.`
            : `🔔 Booking hari ini: "${b.nama_aset}" (dibooking oleh ${buatOleh}) siap digunakan. Segera lakukan Pergerakan Aset!`,
          time: b.tanggal_mulai,
          link: '/booking'
        });
      });

      // 4. Aset pending persetujuan
      pendingAsets.forEach(a => {
        notifications.push({
          id: `pending-aset-${a.tipe}-${a.id}`,
          icon: 'pending_actions',
          color: 'blue',
          message: `📋 Aset baru menunggu persetujuan: "${a.nama_aset}"${a.kode_aset ? ` (${a.kode_aset})` : ''} — diajukan oleh ${a.dibuat_oleh || 'Tidak diketahui'}. Periksa di Pergerakan Aset.`,
          time: a.created_at,
          link: '/mutasi?tab=antrean'
        });
      });

      // 5. Super Admin: booking kadaluarsa
      expiredBookings.forEach(b => {
        notifications.push({
          id: `booking-expired-${b.id}`,
          icon: 'event_busy',
          color: 'red',
          message: `⛔ Booking kadaluarsa: "${b.nama_aset}" (PIC: ${b.nama_pic}) sudah lewat tanggal selesai (${new Date(b.tanggal_selesai).toLocaleDateString('id-ID')}) dan masih Aktif. Segera selesaikan atau batalkan.`,
          time: b.tanggal_selesai,
          link: '/booking'
        });
      });

      // 6. Security Alert: Akun terkunci
      lockedUsers.forEach(u => {
        notifications.push({
          id: `locked-user-${u.id}`,
          icon: 'lock',
          color: 'red',
          message: `⚠️ Security Alert: Akun dengan username ${u.username} telah dikunci otomatis karena indikasi percobaan login gagal berlebih.`,
          time: u.updated_at,
          link: '/users'
        });
      });

    // ── Manajemen / Supervisor ────────────────────────────────────────────
    } else if (role_kode === 'manajemen') {

      // 2 query untuk manajemen dijalankan paralel
      const [[activeLoans], [dueBookingsMgmt]] = await Promise.all([
        pool.query(`
          SELECT p.kode_peminjaman, p.tanggal_rencana_kembali, p.nama_pic,
                 ai.nama_aset
          FROM peminjaman p
          JOIN aset_individual ai ON p.aset_individual_id = ai.id
          WHERE p.status = 'aktif'
            AND (p.tanggal_rencana_kembali IS NULL OR p.tanggal_rencana_kembali <= DATE_ADD(NOW(), INTERVAL 3 DAY))
          ORDER BY p.tanggal_rencana_kembali ASC
          LIMIT 5
        `),
        pool.query(`
          SELECT b.id, b.nama_pic, b.tanggal_mulai, b.tanggal_selesai,
                 IF(b.tipe_aset = 'individual', ai.nama_aset, ab.nama_aset) AS nama_aset
          FROM booking_aset b
          LEFT JOIN aset_individual ai ON b.tipe_aset = 'individual' AND b.aset_id = ai.id
          LEFT JOIN aset_bulk ab ON b.tipe_aset = 'bulk' AND b.aset_id = ab.id
          WHERE b.status = 'aktif'
            AND b.tanggal_mulai <= CURDATE()
            AND b.tanggal_selesai >= CURDATE()
          ORDER BY b.tanggal_mulai ASC
          LIMIT 5
        `),
      ]);

      activeLoans.forEach(l => {
        const isOverdue = l.tanggal_rencana_kembali && new Date(l.tanggal_rencana_kembali) < new Date();
        notifications.push({
          id: `active-${l.kode_peminjaman}`,
          icon: isOverdue ? 'warning' : 'schedule',
          color: isOverdue ? 'red' : 'yellow',
          message: isOverdue
            ? `⚠️ Peminjaman ${l.kode_peminjaman} (${l.nama_aset}) oleh ${l.nama_pic} sudah melewati tanggal kembali!`
            : `Peminjaman ${l.kode_peminjaman} (${l.nama_aset}) oleh ${l.nama_pic} akan jatuh tempo segera.`,
          time: l.tanggal_rencana_kembali || new Date().toISOString(),
          link: '/mutasi?tab=aktif'
        });
      });

      dueBookingsMgmt.forEach(b => {
        notifications.push({
          id: `booking-mgmt-${b.id}`,
          icon: 'event_available',
          color: 'orange',
          message: `📋 Informasi: Booking "${b.nama_aset}" (PIC: ${b.nama_pic}) sedang aktif hari ini.`,
          time: b.tanggal_mulai,
          link: '/mutasi?tab=aktif'
        });
      });

    // ── Operator — Notifikasi aset divisi yang belum dikembalikan ─────────
    } else if (role_kode === 'operator') {
      const divisiId = req.user.divisi_id;

      // Hanya tampilkan notifikasi jika operator terdaftar di salah satu divisi
      if (divisiId) {
        // Ambil nama divisi untuk pesan notifikasi
        const [[divisiRow]] = await pool.query('SELECT nama FROM divisi WHERE id = ?', [divisiId]);
        const namaDivisi = divisiRow?.nama || 'divisi Anda';

        // Query: semua peminjaman AKTIF dari aset milik divisi yang sama
        const [overdueLoans] = await pool.query(`
          SELECT
            p.id, p.kode_peminjaman, p.nama_pic, p.tanggal_rencana_kembali,
            p.tanggal_pinjam, p.jenis_transaksi,
            ai.nama_aset, ai.kode_aset,
            u.nama_lengkap AS nama_peminjam
          FROM peminjaman p
          JOIN aset_individual ai ON p.aset_individual_id = ai.id
          LEFT JOIN users u ON p.peminjam_id = u.id
          WHERE p.status = 'aktif'
            AND ai.divisi_id = ?
            AND p.jenis_transaksi = 'peminjaman'
          ORDER BY p.tanggal_rencana_kembali ASC, p.tanggal_pinjam ASC
          LIMIT 15
        `, [divisiId]);

        overdueLoans.forEach(l => {
          const namaPeminjam = l.nama_peminjam || l.nama_pic;
          const tglPinjam = new Date(l.tanggal_pinjam);
          const hariDipinjam = Math.floor((Date.now() - tglPinjam.getTime()) / (1000 * 60 * 60 * 24));

          if (l.tanggal_rencana_kembali) {
            const tglKembali = new Date(l.tanggal_rencana_kembali);
            const isOverdue = tglKembali < new Date();
            const isNearDue = !isOverdue && tglKembali <= new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

            if (isOverdue) {
              // 🔴 Terlambat: sudah lewat tanggal kembali
              const hariTerlambat = Math.floor((Date.now() - tglKembali.getTime()) / (1000 * 60 * 60 * 24));
              notifications.push({
                id: `op-overdue-${l.kode_peminjaman}`,
                icon: 'warning',
                color: 'red',
                message: `🔴 [${namaDivisi}] Aset TERLAMBAT dikembalikan: "${l.nama_aset}" dipinjam oleh ${namaPeminjam} — sudah ${hariTerlambat} hari melewati batas pengembalian (${tglKembali.toLocaleDateString('id-ID')}).`,
                time: l.tanggal_rencana_kembali,
                link: '/mutasi'
              });
            } else if (isNearDue) {
              // 🟡 Hampir jatuh tempo: dalam 3 hari ke depan
              notifications.push({
                id: `op-neardue-${l.kode_peminjaman}`,
                icon: 'schedule',
                color: 'yellow',
                message: `⏰ [${namaDivisi}] Pengingat: "${l.nama_aset}" yang dipinjam oleh ${namaPeminjam} harus dikembalikan pada ${tglKembali.toLocaleDateString('id-ID')}. Segera ingatkan yang bersangkutan!`,
                time: l.tanggal_rencana_kembali,
                link: '/mutasi'
              });
            }
          } else if (hariDipinjam > 7) {
            // 🔵 Tidak ada tanggal kembali & dipinjam > 7 hari
            notifications.push({
              id: `op-longborrow-${l.kode_peminjaman}`,
              icon: 'info',
              color: 'blue',
              message: `🔵 [${namaDivisi}] Info: "${l.nama_aset}" (${l.kode_aset || '-'}) sedang dipinjam oleh ${namaPeminjam} sejak ${hariDipinjam} hari yang lalu tanpa tanggal kembali yang ditetapkan.`,
              time: l.tanggal_pinjam,
              link: '/mutasi'
            });
          }
        });

        // Jika tidak ada notifikasi sama sekali, tambahkan satu info positif
        if (notifications.length === 0) {
          notifications.push({
            id: `op-allgood-${divisiId}`,
            icon: 'check_circle',
            color: 'green',
            message: `✅ [${namaDivisi}] Semua aset divisi dalam kondisi baik. Tidak ada peminjaman yang terlambat atau mendekati jatuh tempo.`,
            time: new Date().toISOString(),
            link: '/daftar-aset'
          });
        }
      }
    }

    // Sort berdasarkan waktu terbaru
    notifications.sort((a, b) => new Date(b.time) - new Date(a.time));

    // Map is_read
    notifications = notifications.map(n => ({
      ...n,
      is_read: readIds.has(n.id)
    }));

    // Hitung count notifikasi yang BELUM dibaca
    const unreadCount = notifications.filter(n => !n.is_read).length;

    res.json({ data: notifications, count: unreadCount });
  } catch (error) {
    console.error('Error get notifications:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

/**
 * POST /api/notifications/:id/read
 * Menandai sebuah notifikasi telah dibaca oleh pengguna yang login
 */
router.post('/:id/read', authenticate, async (req, res) => {
  try {
    const pool = getPool();
    const notificationId = req.params.id;
    const userId = req.user.id;

    await pool.query(
      'INSERT IGNORE INTO user_notification_reads (user_id, notification_id) VALUES (?, ?)',
      [userId, notificationId]
    );

    res.json({ message: 'Notifikasi ditandai sudah dibaca.' });
  } catch (error) {
    console.error('Error mark notification as read:', error.message);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
});

module.exports = router;
