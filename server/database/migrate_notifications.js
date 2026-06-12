const { getPool } = require('./db');

async function runMigration() {
  const pool = getPool();
  try {
    console.log('Starting DB migration for user_notification_reads...');
    
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_notification_reads (
        user_id INT NOT NULL,
        notification_id VARCHAR(100) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, notification_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);

    console.log('Migration successful!');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

runMigration();
