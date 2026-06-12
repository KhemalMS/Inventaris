require('dotenv').config();
const mysql = require('mysql2/promise');
const { exec } = require('child_process');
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
    
    // Dump tables to file using mysqldump
    const dumpFile = path.join(__dirname, 'database_backups_cleared.sql');
    const tableArgs = tables.join(' ');
    
    // Pastikan mysqldump bisa dieksekusi. Jika tidak ada password, biarkan kosong.
    // Tambahkan kutip untuk password jika ada spasi/karakter aneh
    let cmd = `mysqldump -h ${process.env.DB_HOST || 'localhost'} -u ${process.env.DB_USER || 'root'} `;
    if (process.env.DB_PASSWORD) {
      cmd += `-p"${process.env.DB_PASSWORD}" `;
    }
    cmd += `${process.env.DB_NAME || 'inventrаck_db'} ${tableArgs} > "${dumpFile}"`;

    console.log('Mengekspor tabel ke:', dumpFile);
    
    exec(cmd, async (error, stdout, stderr) => {
      if (error) {
        console.error('Gagal mengekspor database:', error.message);
        process.exit(1);
      }
      
      console.log('Ekspor berhasil. Sekarang menghapus tabel dari database...');
      
      // Drop tables
      for (const table of tables) {
        await pool.query(`DROP TABLE \`${table}\``);
        console.log(`Tabel ${table} dihapus.`);
      }
      
      console.log('Pembersihan selesai.');
      process.exit(0);
    });

  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

cleanup();

