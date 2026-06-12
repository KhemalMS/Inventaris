const { getPool } = require('../database/db');

/**
 * Generate code based on system setting format
 * @param {string} settingKey - The key in pengaturan_sistem (e.g. 'format_peminjaman')
 * @param {object} conn - Optional database connection (for transactions)
 * @returns {Promise<string>} The generated code
 */
async function generateCode(settingKey, conn = null) {
  const pool = conn || getPool();

  try {
    // 1. Get format
    const [settings] = await pool.query('SELECT nilai FROM pengaturan_sistem WHERE kunci = ?', [settingKey]);
    let format = settings.length > 0 ? settings[0].nilai : '{00000}';

    // 2. Increment sequence atomically using LAST_INSERT_ID
    await pool.query('UPDATE sekuens_kode SET nilai_terakhir = LAST_INSERT_ID(nilai_terakhir + 1) WHERE kunci = ?', [settingKey]);
    const [seq] = await pool.query('SELECT LAST_INSERT_ID() as new_id');
    const newId = seq[0].new_id;

    // 3. Replace sequence placeholder {00000}
    const seqMatch = format.match(/\{0+\}/);
    if (seqMatch) {
      const paddingLength = seqMatch[0].length - 2; // e.g. {00000} -> 5
      const paddedId = String(newId).padStart(paddingLength, '0');
      format = format.replace(seqMatch[0], paddedId);
    }

    // 4. Replace date placeholders
    const now = new Date();
    const YYYY = now.getFullYear().toString();
    const YY = YYYY.substring(2);
    const MM = String(now.getMonth() + 1).padStart(2, '0');
    const DD = String(now.getDate()).padStart(2, '0');

    format = format.replace(/\{YYYY\}/g, YYYY);
    format = format.replace(/\{YY\}/g, YY);
    format = format.replace(/\{MM\}/g, MM);
    format = format.replace(/\{DD\}/g, DD);

    return format;
  } catch (error) {
    console.error('Error generating code for', settingKey, ':', error);
    throw error;
  }
}

module.exports = { generateCode };
