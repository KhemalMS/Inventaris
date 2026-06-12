const { getPool } = require('./db');

async function runMigration() {
  const pool = getPool();
  try {
    console.log('Starting DB migration for lockout feature...');
    
    // Add failed_login_attempts
    try {
      await pool.query(`ALTER TABLE users ADD COLUMN failed_login_attempts INT DEFAULT 0 AFTER password_hash;`);
      console.log('Added failed_login_attempts column');
    } catch (e) {
      if (e.code === 'ER_DUP_FIELDNAME') console.log('failed_login_attempts already exists');
      else throw e;
    }

    // Add lockout_until
    try {
      await pool.query(`ALTER TABLE users ADD COLUMN lockout_until DATETIME NULL AFTER failed_login_attempts;`);
      console.log('Added lockout_until column');
    } catch (e) {
      if (e.code === 'ER_DUP_FIELDNAME') console.log('lockout_until already exists');
      else throw e;
    }

    // Add is_locked
    try {
      await pool.query(`ALTER TABLE users ADD COLUMN is_locked TINYINT(1) DEFAULT 0 AFTER lockout_until;`);
      console.log('Added is_locked column');
    } catch (e) {
      if (e.code === 'ER_DUP_FIELDNAME') console.log('is_locked already exists');
      else throw e;
    }

    console.log('Migration successful!');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

runMigration();
