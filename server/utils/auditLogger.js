const { getPool } = require('../database/db');

/**
 * Mencatat aktivitas ke audit_log
 * @param {Object} params
 * @param {number} params.userId - ID user yang melakukan aksi
 * @param {string} params.tabel - Nama tabel yang diubah
 * @param {number} params.recordId - ID record yang diubah
 * @param {string} params.aksi - create | update | delete | status_change
 * @param {Object} params.dataSebelum - Data sebelum perubahan (null jika create)
 * @param {Object} params.dataSesudah - Data sesudah perubahan (null jika delete)
 * @param {string} params.keterangan - Keterangan tambahan
 * @param {string} params.ipAddress - IP address user
 */
async function logAudit({ userId, tabel, recordId, aksi, dataSebelum = null, dataSesudah = null, keterangan = '', ipAddress = '' }) {
  try {
    const pool = getPool();
    await pool.query(
      `INSERT INTO audit_log (user_id, tabel_terkait, record_id, aksi, data_sebelum, data_sesudah, keterangan, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        tabel,
        recordId,
        aksi,
        dataSebelum ? JSON.stringify(dataSebelum) : null,
        dataSesudah ? JSON.stringify(dataSesudah) : null,
        keterangan,
        ipAddress
      ]
    );
  } catch (error) {
    console.error('❌ Error mencatat audit log:', error.message);
    // Tidak throw error agar tidak mengganggu operasi utama
  }
}

module.exports = { logAudit };
