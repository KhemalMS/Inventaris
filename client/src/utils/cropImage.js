/**
 * cropImage.js
 * Menghasilkan gambar terpotong (cropped) dari koordinat react-easy-crop.
 * Mengembalikan sebuah Promise<File> yang siap dikirim ke server via FormData.
 *
 * @param {string} imageSrc   - URL atau data-URL dari gambar asli
 * @param {object} pixelCrop  - Koordinat potongan dari onCropComplete callback react-easy-crop
 *                              { x, y, width, height } dalam satuan piksel
 * @param {string} filename   - Nama file output (default: 'cropped.jpg')
 * @returns {Promise<File>}
 */
export async function getCroppedImg(imageSrc, pixelCrop, filename = 'cropped.jpg') {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  const ctx    = canvas.getContext('2d');

  // Ukuran canvas = ukuran area yang dipilih user
  canvas.width  = pixelCrop.width;
  canvas.height = pixelCrop.height;

  // Gambar hanya area crop ke canvas
  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height,
  );

  // ── Kompresi adaptif: cap ukuran output maksimal 1.5 MB ──────────────────
  // Mulai dari quality 0.92. Jika blob terlalu besar, turunkan quality secara
  // iteratif hingga minimum 0.65 — cukup untuk foto dokumentasi aset.
  const MAX_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

  return new Promise((resolve, reject) => {
    const tryCompress = (quality) => {
      canvas.toBlob((blob) => {
        if (!blob) { reject(new Error('Canvas kosong, gagal menghasilkan gambar.')); return; }

        if (blob.size <= MAX_BYTES || quality <= 0.65) {
          // Ukuran sudah aman atau sudah pada batas minimum quality
          const file = new File([blob], filename, { type: 'image/jpeg' });
          resolve(file);
        } else {
          // Masih terlalu besar, turunkan quality 0.05 lagi
          tryCompress(Math.round((quality - 0.05) * 100) / 100);
        }
      }, 'image/jpeg', quality);
    };

    tryCompress(0.92); // mulai dari kualitas tinggi
  });
}

/** Helper: load gambar sebagai HTMLImageElement dari URL */
function createImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.addEventListener('load', () => resolve(img));
    img.addEventListener('error', (err) => reject(err));
    img.setAttribute('crossOrigin', 'anonymous'); // untuk URL dari server
    img.src = url;
  });
}
