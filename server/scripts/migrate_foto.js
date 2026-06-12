const { getPool } = require('../database/db');

async function migrate() {
  const pool = getPool();

  const queries = [
    // Perbaikan aset: dua kolom foto
    `ALTER TABLE perbaikan_aset 
      ADD COLUMN foto_kerusakan VARCHAR(255) NULL COMMENT 'Foto kondisi sebelum diperbaiki' AFTER catatan_hasil`,
    `ALTER TABLE perbaikan_aset 
      ADD COLUMN foto_hasil VARCHAR(255) NULL COMMENT 'Foto kondisi setelah diperbaiki' AFTER foto_kerusakan`,
    // Aset bulk: kolom foto_aset (aset individual sudah ada)
    `ALTER TABLE aset_bulk ADD COLUMN foto_aset VARCHAR(255) NULL AFTER spesifikasi`,
    // Booking aset: kolom foto serah terima saat checkout
    `ALTER TABLE booking_aset ADD COLUMN foto_checkout VARCHAR(255) NULL COMMENT 'Foto serah terima saat checkout' AFTER kondisi_id_sebelum`
  ];

  for (const q of queries) {
    try {
      await pool.query(q);
      console.log('✅ OK:', q.trim().substring(0, 80));
    } catch (e) {
      if (e.code === 'ER_DUP_FIELDNAME') {
        console.log('⏭️  SKIP (sudah ada):', q.trim().substring(0, 80));
      } else {
        console.error('❌ ERR:', e.message);
      }
    }
  }

  console.log('\nMigrasi selesai.');
  process.exit(0);
}

migrate();
