/**
 * imageUtils.js — Helper terpusat untuk URL gambar dan fallback error image.
 *
 * Gunakan fungsi ini di seluruh aplikasi untuk konsistensi dan kemudahan maintenance.
 *
 * Cara pakai:
 *   import { getFileUrl, imageOnError, IMAGE_PLACEHOLDER_SVG } from '../utils/imageUtils';
 */

/**
 * API_BASE — Base URL server secara dinamis.
 * - Production (PROD): string kosong (relative URL, nginx/proxy yang handle)
 * - Development      : ikuti VITE_API_URL atau gunakan hostname perangkat saat ini + port 5000
 *                      (penting untuk akses dari HP di LAN!)
 */
const API_BASE = import.meta.env.PROD
  ? ''
  : (import.meta.env.VITE_API_URL
      ? import.meta.env.VITE_API_URL.replace('/api', '')
      : `http://${window.location.hostname}:5000`);

/**
 * getFileUrl(filePath) — Mengubah path relatif dari server menjadi URL lengkap yang bisa diakses browser.
 *
 * @param {string|null|undefined} filePath - Path file dari server (contoh: "/uploads/foto.jpg")
 * @returns {string} URL lengkap, atau string kosong jika filePath kosong/null
 *
 * @example
 *   getFileUrl('/uploads/foto-aset.jpg') → 'http://192.168.1.5:5000/uploads/foto-aset.jpg'
 *   getFileUrl('http://...')             → dikembalikan apa adanya (sudah absolute)
 *   getFileUrl(null)                     → ''
 */
export const getFileUrl = (filePath) => {
  if (!filePath) return '';
  if (filePath.startsWith('http')) return filePath; // sudah absolute URL
  const cleanPath = filePath.startsWith('/') ? filePath : `/${filePath}`;
  return `${API_BASE}${cleanPath}`;
};

/**
 * IMAGE_PLACEHOLDER_SVG — Data URI SVG untuk placeholder saat gambar gagal dimuat.
 * Menampilkan ikon "gambar rusak" berwarna abu-abu.
 */
export const IMAGE_PLACEHOLDER_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='3' width='18' height='18' rx='2' ry='2'%3E%3C/rect%3E%3Ccircle cx='8.5' cy='8.5' r='1.5'%3E%3C/circle%3E%3Cpolyline points='21 15 16 10 5 21'%3E%3C/polyline%3E%3C/svg%3E";

/**
 * imageOnError(e) — Handler onError untuk tag <img>.
 * Saat gambar gagal dimuat, otomatis ganti src dengan placeholder SVG
 * agar layout tidak rusak.
 *
 * @param {React.SyntheticEvent} e - Event dari onError prop img
 *
 * @example
 *   <img src={url} onError={imageOnError} />
 */
export const imageOnError = (e) => {
  e.target.onerror = null; // cegah infinite loop jika placeholder juga gagal
  e.target.src = IMAGE_PLACEHOLDER_SVG;
};
