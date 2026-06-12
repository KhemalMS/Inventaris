# 📦 InvenTrack — Sistem Manajemen Inventaris Gudang

![Node.js](https://img.shields.io/badge/Node.js-18+-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-4.x-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?logo=mysql&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

Aplikasi manajemen inventaris gudang berbasis web full-stack yang dirancang untuk mengelola siklus hidup aset dari pengadaan hingga pelepasan. Mendukung aset satuan (individual) dan aset massal (bulk/material) dengan sistem persetujuan bertingkat.

---

## 📸 Screenshots

> *(Screenshot menyusul — jalankan aplikasi dan ambil screenshot dari halaman utama)*

| Dashboard | Daftar Aset | Detail Modal |
|-----------|-------------|--------------|
| ![Dashboard](assets/screenshots/dashboard.png) | ![Aset](assets/screenshots/assets.png) | ![Detail](assets/screenshots/detail.png) |

---

## ✨ Fitur Utama

### 🗄️ Manajemen Aset
- ✅ Kelola aset **satuan** (Individual) dan aset **massal** (Bulk/Material)
- ✅ Upload & crop foto aset
- ✅ Generate Barcode/QR Code per aset
- ✅ Import data massal dari file **Excel (.xlsx)**
- ✅ Export laporan ke Excel

### 🔄 Siklus Peminjaman & Mutasi
- ✅ Pengajuan booking dengan **alur persetujuan 2 tingkat** (Supervisor → Admin Gudang)
- ✅ Konfirmasi pengambilan barang dengan bukti foto
- ✅ Tracking **pemasangan permanen** aset di lapangan
- ✅ Pengembalian barang dengan foto bukti
- ✅ Perpanjangan masa pinjam

### 🗑️ Pelepasan Aset (Disposal)
- ✅ Pengajuan pelepasan aset rusak (lelang, dimusnahkan, dijual)
- ✅ Riwayat pelepasan lengkap dengan dokumen berita acara

### 👥 Manajemen Pengguna
- ✅ **4 Role**: Super Admin · Admin Gudang · Supervisor/Officer · Operator
- ✅ JWT Authentication dengan session management
- ✅ Audit trail — log setiap aksi sensitif

### 📊 Laporan & Monitoring
- ✅ Dashboard real-time kondisi dan status aset
- ✅ Riwayat pergerakan aset lengkap (galeri foto bukti)
- ✅ Filter dan pencarian multi-kriteria

---

## 🛠️ Tech Stack

| Layer | Teknologi |
|-------|-----------|
| **Frontend** | React 18, Vite, Vanilla CSS |
| **Backend** | Node.js 18+, Express.js 4 |
| **Database** | MySQL 8.0 |
| **Auth** | JSON Web Token (JWT) |
| **Upload** | Multer |
| **Export** | xlsx (SheetJS) |

---

## 🚀 Instalasi & Menjalankan

### Prasyarat
- Node.js v18 atau lebih baru
- MySQL 8.0
- npm v9+

### 1. Clone Repository
```bash
git clone https://github.com/KhemalMS/Inventaris.git
cd Inventaris
```

### 2. Setup Backend
```bash
cd server
npm install

# Salin file environment
cp .env.example .env

# Edit .env dengan konfigurasi database Anda
# (lihat bagian Konfigurasi di bawah)

# Jalankan server (database akan otomatis dibuat)
npm start
```

### 3. Setup Frontend
```bash
cd ../client
npm install
npm run dev
```

### 4. Buka Aplikasi
- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:5000

---

## ⚙️ Konfigurasi (.env)

Salin `server/.env.example` menjadi `server/.env`:

```env
DB_HOST=localhost
DB_PORT=3306
DB_NAME=inventrаck_db
DB_USER=root
DB_PASS=password_anda

PORT=5000
NODE_ENV=development

JWT_SECRET=isi_dengan_string_random_minimal_32_karakter
```

> ⚠️ **Jangan pernah commit file `.env` ke GitHub!**

---

## 🔑 Akun Default untuk Testing

Setelah server pertama kali dijalankan, akun berikut otomatis tersedia:

| Role | Email | Password |
|------|-------|----------|
| Super Admin | superadmin@inventrаck.app | admin123 |
| Admin Gudang | admin@inventrаck.app | admin123 |
| Supervisor | supervisor@inventrаck.app | admin123 |
| Operator | staf@inventrаck.app | admin123 |

> 🔒 Ganti password setelah login pertama kali!

---

## 📁 Struktur Proyek

```
InvenTrack/
├── client/          # Frontend React (Vite)
│   ├── src/
│   │   ├── pages/   # Halaman aplikasi
│   │   ├── components/  # Komponen reusable
│   │   └── utils/   # Helper functions
│   └── public/
│
└── server/          # Backend Express.js
    ├── routes/      # API endpoints
    ├── middleware/  # Auth, upload, dll
    ├── database/    # Schema & koneksi DB
    └── .env.example
```

---

## 👤 Author

**Khemal Sofian**
- GitHub: [@KhemalMS](https://github.com/KhemalMS)
- Universitas Putera Batam

---

## 📄 Lisensi

MIT License — bebas digunakan untuk keperluan belajar dan pengembangan.
