import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Target modern browsers — output lebih kecil dan efisien
    target: 'es2018',
    // Split CSS per chunk agar halaman hanya load CSS yang diperlukan
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        // Manual chunk splitting: pisahkan vendor besar agar tidak memblok initial load
        // Setiap chunk dimuat secara lazy hanya saat halaman terkait dibuka
        manualChunks(id) {
          // Recharts — library grafik besar, hanya dipakai di DashboardPage
          if (id.includes('recharts') || id.includes('d3-')) {
            return 'vendor-charts';
          }
          // xlsx — library export Excel, hanya dipakai di BulkImportPage & AssetsListPage
          if (id.includes('xlsx') || id.includes('sheetjs')) {
            return 'vendor-xlsx';
          }
          // PapaParse — CSV parser, hanya dipakai di BulkImportPage
          if (id.includes('papaparse')) {
            return 'vendor-csv';
          }
          // react-easy-crop — hanya dipakai di ProfilePage & ImageCropModal
          if (id.includes('react-easy-crop') || id.includes('tslib')) {
            return 'vendor-crop';
          }
          // React core & router — dipakai di semua halaman, pisahkan sebagai chunk stabil
          if (id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/react-router')) {
            return 'vendor-react';
          }
          // lucide-react — icon library
          if (id.includes('lucide-react')) {
            return 'vendor-icons';
          }
          // axios — HTTP client
          if (id.includes('axios')) {
            return 'vendor-http';
          }
        },
      },
    },
  },
})
