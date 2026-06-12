/**
 * Helper terpusat untuk membangkitkan filter klausa WHERE berdasarkan divisi user
 * dan role-based access control (RBAC).
 */

/**
 * Menghasilkan objek { query, params } untuk ditambahkan ke query utama.
 * 
 * @param {Object} user - Objek user dari req.user
 * @param {string} columnName - Nama kolom divisi di tabel/view utama (default: 'aset_divisi_id')
 * @returns {Object} - { filterString: ' AND aset_divisi_id = ?', filterParams: [divisi_id] }
 */
function getDivisiFilter(user, columnName = 'aset_divisi_id') {
  if (!user) return { filterString: '', filterParams: [] };

  const role = user.role_kode;
  const isGlobalView = ['super_admin', 'manajemen'].includes(role);
  
  // Jika super_admin atau manajemen, mereka bisa melihat semua (tanpa filter divisi aset)
  if (isGlobalView) {
    return { filterString: '', filterParams: [] };
  }

  // Jika admin_gudang atau operator, mereka hanya bisa melihat data aset dari divisi mereka
  if ((role === 'admin_gudang' || role === 'operator') && user.divisi_id) {
    return {
      filterString: ` AND ${columnName} = ?`,
      filterParams: [user.divisi_id]
    };
  }

  // Jika rolenya tidak terdefinisi secara spesifik untuk melihat aset divisi,
  // maka kembalikan filter yang membuat hasil kosong atau fallback ke user_id (tergantung kebutuhan, 
  // tapi idealnya semua role yang valid harusnya sudah ditangkap di atas).
  // Di sini kita biarkan return kosong, atau fallback ke diproses_oleh untuk operator jika diperlukan.
  // Catatan: logika 'diproses_oleh' biasanya ditangani terpisah di route masing-masing jika diperlukan.
  return { filterString: '', filterParams: [] };
}

/**
 * Sama seperti getDivisiFilter, namun khusus jika filter "diproses_oleh" diperlukan 
 * bagi role yang bukan admin.
 */
function getBookingDivisiFilter(user, columnName = 'aset_divisi_id', pembuatColumnName = 'diproses_oleh') {
  if (!user) return { filterString: '', filterParams: [] };

  const role = user.role_kode;
  const isGlobalView = ['super_admin', 'manajemen'].includes(role);
  
  if (isGlobalView) return { filterString: '', filterParams: [] };

  // Admin dan Operator melihat berdasarkan divisi
  if ((role === 'admin_gudang' || role === 'operator') && user.divisi_id) {
    return {
      filterString: ` AND ${columnName} = ?`,
      filterParams: [user.divisi_id]
    };
  }

  // Fallback (jika role lain) hanya melihat miliknya sendiri
  return {
    filterString: ` AND ${pembuatColumnName} = ?`,
    filterParams: [user.id]
  };
}

module.exports = {
  getDivisiFilter,
  getBookingDivisiFilter
};
