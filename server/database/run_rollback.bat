node -e "
const mysql = require('mysql2/promise');
require('dotenv').config();
(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'inventrаck_db',
    multipleStatements: true
  });
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('DROP TABLE IF EXISTS perbaikan_bulk_units');
    console.log('OK: DROP perbaikan_bulk_units');
    await conn.query('DROP TABLE IF EXISTS peminjaman_bulk_units');
    console.log('OK: DROP peminjaman_bulk_units');
    await conn.query('DROP TABLE IF EXISTS unit_aset_bulk');
    console.log('OK: DROP unit_aset_bulk');
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    // Drop columns jika ada
    const cols = ['stok_utuh','stok_parsial','stok_kosong','stok_dipinjam'];
    const [colInfo] = await conn.query('SHOW COLUMNS FROM aset_bulk');
    const existing = colInfo.map(c => c.Field);
    for (const col of cols) {
      if (existing.includes(col)) {
        await conn.query('ALTER TABLE aset_bulk DROP COLUMN ' + col);
        console.log('OK: DROP COLUMN aset_bulk.' + col);
      } else {
        console.log('SKIP: aset_bulk.' + col + ' tidak ada');
      }
    }
    console.log('Rollback selesai!');
  } finally {
    await conn.end();
  }
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
"

