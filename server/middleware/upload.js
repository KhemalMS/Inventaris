const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const sharp   = require('sharp');

// Pastikan folder ada
const ensureDir = (dir) => { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); };

/**
 * Middleware factory yang menggunakan memory storage + sharp.
 * Setiap foto yang masuk akan:
 *   1. Disimpan sementara di memori oleh multer.
 *   2. Di-resize max lebar 800px (menjaga rasio).
 *   3. Dikompres dan dikonversi ke JPEG kualitas 82%.
 *   4. Disimpan ke disk sebagai file final.
 * Hasilnya: ukuran file ~50-200KB, sangat hemat storage.
 */
function createUpload(subfolder) {
  const destDir = path.join(__dirname, `../uploads/${subfolder}`);

  // Multer hanya sebagai penerima file ke memory
  const memUpload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, cb) => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
      if (allowed.includes(file.mimetype)) cb(null, true);
      else cb(new Error('Hanya file gambar (JPEG, PNG, WebP, HEIC) yang diizinkan.'), false);
    },
    limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB batas input (hasil sharp akan jauh lebih kecil)
  });

  /**
   * Wrapper middleware yang menjalankan multer + sharp secara berurutan.
   * Menggunakan pola factory agar bisa dipanggil seperti: upload.asset.single('foto_aset')
   */
  const wrapper = {
    single: (fieldName) => async (req, res, next) => {
      // Jalankan multer memory upload dulu
      memUpload.single(fieldName)(req, res, async (err) => {
        if (err) return next(err);
        if (!req.file) return next(); // file opsional, lanjut saja

        try {
          ensureDir(destDir);
          const filename = `${subfolder}-${Date.now()}-${Math.round(Math.random() * 1e5)}.jpg`;
          const outputPath = path.join(destDir, filename);

          // Proses dengan sharp
          await sharp(req.file.buffer)
            .rotate()                          // auto-rotate dari EXIF (portrait/landscape HP)
            .resize({ width: 800, height: 600, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82, progressive: true })
            .toFile(outputPath);

          // Override req.file agar route handler tidak perlu diubah
          req.file.filename  = filename;
          req.file.path      = outputPath;
          req.file.mimetype  = 'image/jpeg';
          req.file.size      = fs.statSync(outputPath).size;

          next();
        } catch (sharpErr) {
          console.error('Sharp processing error:', sharpErr.message);
          next(new Error('Gagal memproses gambar. Pastikan file tidak rusak.'));
        }
      });
    },

    // Untuk kompatibilitas jika suatu hari dibutuhkan multi-file
    array: (fieldName, maxCount) => async (req, res, next) => {
      memUpload.array(fieldName, maxCount)(req, res, async (err) => {
        if (err) return next(err);
        if (!req.files || req.files.length === 0) return next();

        try {
          ensureDir(destDir);
          for (let i = 0; i < req.files.length; i++) {
            const filename = `${subfolder}-${Date.now()}-${Math.round(Math.random() * 1e5)}.jpg`;
            const outputPath = path.join(destDir, filename);
            await sharp(req.files[i].buffer)
              .rotate()
              .resize({ width: 800, height: 600, fit: 'inside', withoutEnlargement: true })
              .jpeg({ quality: 82, progressive: true })
              .toFile(outputPath);
            req.files[i].filename = filename;
            req.files[i].path     = outputPath;
            req.files[i].mimetype = 'image/jpeg';
            req.files[i].size     = fs.statSync(outputPath).size;
          }
          next();
        } catch (sharpErr) {
          next(new Error('Gagal memproses gambar.'));
        }
      });
    },
  };

  return wrapper;
}

// ── Instance per modul ──────────────────────────────────────────────────────
// NOTE: module eksisting (loan/peminjaman) masih pakai disk-storage biasa
//       agar tidak merusak alur yang sudah berjalan.
const multerDisk = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(__dirname, '../uploads/transactions');
      ensureDir(dir);
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const allowedExt = ['.jpg', '.jpeg', '.png', '.webp'];
      const safeExt = allowedExt.includes(ext) ? ext : '.jpg';
      cb(null, `transactions-${Date.now()}-${Math.round(Math.random() * 1e5)}${safeExt}`);
    },
  }),
  fileFilter: (req, file, cb) => {
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
    const allowedExt  = ['.jpg', '.jpeg', '.png', '.webp', '.heic'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedMime.includes(file.mimetype) && allowedExt.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Format tidak didukung. Hanya JPEG, PNG, WebP yang diizinkan.'), false);
    }
  },
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB (diperkecil dari 10 MB untuk mencegah DoS)
});

module.exports          = multerDisk;           // eksisting (transactions)
module.exports.asset    = createUpload('assets');
module.exports.repair   = createUpload('repairs');
module.exports.booking  = createUpload('bookings');
