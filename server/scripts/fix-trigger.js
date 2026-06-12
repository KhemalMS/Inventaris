/**
 * fix-trigger.js
 * Memperbaiki trigger trg_after_update_peminjaman_bulk yang menggunakan
 * kolom stok_dipinjam yang tidak ada di tabel aset_bulk.
 */
require('dotenv').config();
const { getPool, initializeDatabase } = require('../database/db');

async function fixTrigger() {
  await initializeDatabase();
  const pool = getPool();

  await pool.query('DROP TRIGGER IF EXISTS trg_after_update_peminjaman_bulk');
  console.log('✅ Trigger lama dihapus');

  const createSQL = `
    CREATE TRIGGER trg_after_update_peminjaman_bulk
    AFTER UPDATE ON peminjaman_bulk
    FOR EACH ROW
    BEGIN
      IF NEW.status != OLD.status THEN
        -- Tidak ada update manual ke aset_bulk karena stok_tersedia dihitung dinamis via view
        -- Trigger ini dibiarkan kosong agar tidak error
        SET @dummy = 0;
      END IF;
    END
  `;

  await pool.query(createSQL);
  console.log('✅ Trigger baru berhasil dibuat');
  process.exit(0);
}

fixTrigger().catch(e => { console.error('ERR:', e.message); process.exit(1); });
