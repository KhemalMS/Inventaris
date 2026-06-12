require('dotenv').config();
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

async function cleanup() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'inventrаck_db'
  });

  try {
    const [rows] = await pool.query("SHOW TABLES LIKE '\\_backup\\_%'");
    const tables = rows.map(r => Object.values(r)[0]);

    if (tables.length === 0) {
      console.log('Tidak ada tabel backup ditemukan.');
      process.exit(0);
    }

    console.log('Ditemukan tabel backup:', tables.join(', '));
    
    // Dump tables to JSON
    const dumpFile = path.join(__dirname, 'database_backups_cleared.json');
    const dumpData = {};

    for (const table of tables) {
      console.log(`Mengambil data dari ${table}...`);
      const [data] = await pool.query(`SELECT * FROM \`${table}\``);
      dumpData[table] = data;
    }

    console.log('Mengekspor tabel ke:', dumpFile);
    fs.writeFileSync(dumpFile, JSON.stringify(dumpData, null, 2));
    
    console.log('Ekspor berhasil. Sekarang menghapus tabel dari database...');
    
    // Drop tables
    for (const table of tables) {
      await pool.query(`DROP TABLE \`${table}\``);
      console.log(`Tabel ${table} dihapus.`);
    }
    
    console.log('Pembersihan selesai.');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

cleanup();

