const kondisiColors = {
  // A. Grup Positif / Sukses / Aktif (Primary / Teal)
  tersedia_baru: 'success', // BAIK
  tersedia_lama: 'success', // BAIK
  disetujui: 'success',
  aktif: 'success',
  dikembalikan: 'success',
  selesai: 'success',
  normal: 'success',
  create: 'success', // Untuk Log Aksi

  // B. Grup Peringatan / Tertunda / Tindakan (Tertiary / Amber)
  rusak_ringan: 'warning',
  hilang_komponen: 'warning',
  dipinjam: 'warning',
  dipesan: 'warning',
  diajukan: 'warning',
  menunggu_verifikasi: 'warning',
  kembali_sebagian: 'orange',   // ← BARU: pengembalian parsial
  update: 'warning', // Untuk Log Aksi
  status_change: 'warning', // Untuk Log Aksi

  // C. Grup Netral / Kategori / Jabatan (Secondary / Slate Green)
  dilelang: 'neutral',
  dimusnahkan: 'neutral',
  individual: 'neutral', // Satuan
  bulk: 'neutral',       // Massal
  dipasang: 'neutral',   // Dipasang permanen di lokasi

  // D. Aset Berisi — kondisi isi (freon, tabung pemadam, gas)
  utuh: 'success',       // Isi penuh / kondisi sempurna
  parsial: 'orange',     // Sebagian terpakai / tidak penuh
  kosong: 'error',       // Habis / perlu diisi ulang

  // E. Grup Negatif / Bahaya (Error / Red)
  rusak: 'error',
  rusak_berat: 'error',
  mati_total: 'error',
  ditolak: 'error',
  dibatalkan: 'error',
  delete: 'error', // Untuk Log Aksi
};

export default function Badge({ kode, label }) {
  const color = kondisiColors[kode?.toLowerCase()] || 'neutral';
  return <span className={`badge badge-${color}`}>{label || kode}</span>;
}
