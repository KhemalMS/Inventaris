const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

// ── Global Error Safety: Cegah crash dari promise/exception yang tidak ditangkap ──
process.on('uncaughtException', (err) => {
  console.error('❌ [FATAL] Uncaught Exception — server tetap berjalan:', err.message);
  console.error(err.stack);
});

process.on('unhandledRejection', (reason) => {
  console.error('❌ [FATAL] Unhandled Promise Rejection — server tetap berjalan:', reason);
});

const { initializeDatabase } = require('./database/db');
const { autoExpireBookings } = require('./utils/bookingExpiry');

// Import routes
const authRoutes = require('./routes/auth.routes');
const configRoutes = require('./routes/config.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const masterRoutes = require('./routes/master.routes');
const assetRoutes = require('./routes/asset.routes');
const loanRoutes = require('./routes/loan.routes');
const disposalRoutes = require('./routes/disposal.routes');
const repairRoutes = require('./routes/repair.routes');

const notificationRoutes = require('./routes/notification.routes');
const bookingRoutes = require('./routes/booking.routes');
const profileRoutes = require('./routes/profile.routes');
const settingsRoutes = require('./routes/settings.routes');
const historyRoutes = require('./routes/history.routes');
const reportRoutes  = require('./routes/report.routes');  // Fase 10: laporan stok & peminjaman

const app = express();
const PORT = process.env.PORT || 5000;

// ── Security Headers (helmet) ────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false, // Dinonaktifkan agar React CSP tidak konflik — set di nginx/reverse proxy
  crossOriginEmbedderPolicy: false,
}));

// ── Rate Limiters ────────────────────────────────────────────────────────────
// Global: 200 request per menit per IP (proteksi DDoS umum)
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Terlalu banyak permintaan. Silakan coba lagi dalam 1 menit.' },
  skip: (req) => !req.path.startsWith('/api'), // hanya proteksi endpoint API
});

// CATATAN ARSITEKTUR:
// Brute force protection untuk Login dan Register TIDAK menggunakan IP-based rate limiter
// karena bisa memblokir pengguna lain yang berbagi IP yang sama (satu kantor / satu router).
// Mekanisme keamanan Login (lockout per-username) sepenuhnya dikelola di level database
// melalui kolom failed_login_attempts, lockout_until, dan is_locked di tabel users.

// Middleware
app.use(globalLimiter);
app.use(compression()); // ✅ Kompresi gzip/brotli untuk semua response
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static files untuk foto aset
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/config', configRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/master', masterRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/disposal', disposalRoutes);
app.use('/api/repairs', repairRoutes);

app.use('/api/notifications', notificationRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/reports', reportRoutes);   // Fase 10: laporan stok & peminjaman

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'InvenTrack API berjalan', timestamp: new Date().toISOString() });
});

// =========================================
// Serve Frontend (Production)
// =========================================
const clientBuildPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientBuildPath));

// SPA fallback: semua route non-API dan non-uploads diarahkan ke index.html
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Terjadi kesalahan internal server.' });
});

// Start server
async function startServer() {
  try {
    await initializeDatabase();

    // ── Auto-expire booking kadaluarsa: jalankan saat startup + setiap 1 jam ──
    setTimeout(() => autoExpireBookings(true), 5000); // 5 detik setelah start
    setInterval(() => autoExpireBookings(true), 60 * 60 * 1000); // tiap 1 jam

    app.listen(PORT, '0.0.0.0', () => {
      const os = require('os');
      const nets = os.networkInterfaces();
      let lanIP = 'localhost';
      for (const iface of Object.values(nets)) {
        for (const cfg of iface) {
          if (cfg.family === 'IPv4' && !cfg.internal && !cfg.address.startsWith('169.254')) {
            lanIP = cfg.address;
          }
        }
      }
      console.log(`🚀 Server berjalan di http://localhost:${PORT}`);
      console.log(`🌐 Jaringan internal: http://${lanIP}:${PORT}`);
      console.log(`📦 API endpoint: http://${lanIP}:${PORT}/api`);
    });
  } catch (error) {
    console.error('❌ Gagal memulai server:', error.message);
    process.exit(1);
  }
}

startServer();

