import axios from 'axios';

// Tentukan baseURL secara dinamis agar otomatis mengikuti IP perangkat (berguna saat test di HP/LAN)
const baseURL = import.meta.env.PROD 
  ? '/api' 
  : (import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000/api`);

const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Interceptor: Tambahkan token JWT ke setiap request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Interceptor: Handle 401
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Hindari redirect jika error 401 berasal dari endpoint login itu sendiri
    if (error.response && error.response.status === 401 && !error.config.url.includes('/auth/login')) {
      const errorCode = error.response.data?.code;

      if (errorCode === 'SESSION_REPLACED') {
        // Sesi digeser oleh login lain → emit custom event agar AppLayout bisa tampilkan modal
        window.dispatchEvent(new CustomEvent('session-replaced'));
      } else {
        // Token expired atau tidak valid → langsung ke halaman login
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    } else if (error.response) {
      const status = error.response.status;
      if (status === 403) {
        console.error('Akses ditolak (403):', error.response.data);
      } else if (status >= 500) {
        console.error('Server error (5xx):', error.response.data);
        alert('Terjadi kesalahan internal pada server. Silakan coba beberapa saat lagi.');
      }
    }
    return Promise.reject(error);
  }
);

export default api;
