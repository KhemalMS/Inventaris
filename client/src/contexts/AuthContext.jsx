import { createContext, useContext, useState, useEffect } from 'react';
import api from '../utils/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
      // Verify token masih valid
      api.get('/auth/me').then(res => {
        setUser(res.data.user);
        localStorage.setItem('user', JSON.stringify(res.data.user));
      }).catch(() => {
        logout();
      }).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (username, password) => {
    const res = await api.post('/auth/login', { username, password });
    // Handle requires_password_change from server (LoginPage handles this separately)
    if (res.data.requires_password_change) return res.data;
    localStorage.setItem('token', res.data.token);
    localStorage.setItem('user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data;
  };

  // Langsung set session dari token+user yang sudah didapatkan (tanpa memanggil API lagi)
  const setSession = (token, userData) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
  };

  const hasRole = (...roles) => {
    if (!user) return false;
    if (user.role_kode === 'super_admin') return true;
    return roles.includes(user.role_kode);
  };

  // Cek apakah user boleh akses path tertentu
  const canAccess = (path) => {
    if (!user) return false;
    if (user.role_kode === 'super_admin') return true;
    if (path === '/profil') return true; // Profil selalu bisa diakses
    if (!user.allowed_paths) return true; // null = tidak dibatasi
    return user.allowed_paths.includes(path);
  };

  // Cek apakah user boleh melakukan aksi/fitur tertentu
  const canDo = (fiturKey) => {
    if (!user) return false;
    if (user.role_kode === 'super_admin') return true;
    if (!user.allowed_features) return true; // null = tidak dibatasi
    return user.allowed_features.includes(fiturKey);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, hasRole, canAccess, canDo, setSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
