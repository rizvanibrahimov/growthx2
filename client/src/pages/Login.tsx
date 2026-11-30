import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import API from '../services/api';
import toast from 'react-hot-toast';
import { Lock, Mail, ArrowRight, Check, UserPlus } from 'lucide-react';
import { GrowthXLogo } from '../components/GrowthXLogo';

export const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    try {
      const saved = localStorage.getItem('growthx_remembered');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.email) setEmail(parsed.email);
        if (parsed.password) setPassword(parsed.password);
        setRememberMe(true);
      }
    } catch (e) {}
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Lütfen e-posta ve şifrenizi girin');
      return;
    }

    setLoading(true);
    try {
      const res = await API.post('/auth/login', { email, password });
      if (res.data.success) {
        // Save or remove remembered credentials
        if (rememberMe) {
          localStorage.setItem('growthx_remembered', JSON.stringify({ email, password }));
        } else {
          localStorage.removeItem('growthx_remembered');
        }

        const { token, role, name } = res.data.data;
        login(token, role, name);
        toast.success(`Tekrar hoş geldiniz, ${name}`);
        if (role === 'admin') {
          navigate('/admin');
        } else {
          navigate('/dashboard');
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Giriş başarısız oldu');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] min-h-[100dvh] w-full flex items-center justify-center bg-[#0a0b0f] p-4 overflow-hidden fixed inset-0">
      <div className="w-full max-w-sm sm:max-w-md bg-[#12131a] border border-[#1e2030] rounded-3xl p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center mb-6 sm:mb-8">
          <GrowthXLogo size="lg" showText={false} className="mb-2 sm:mb-3" />
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center">
            <span>Growth</span>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 ml-0.5">
              X
            </span>
          </h1>
          <p className="text-[11px] sm:text-xs text-gray-400 mt-1">Özel Yatırım & Sermaye Büyütme Platformu</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1.5">
              E-Posta Adresi
            </label>
            <div className="relative">
              <Mail className="w-5 h-5 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                placeholder="ornek@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl pl-11 pr-4 py-3 text-sm text-white focus:outline-none focus:border-blue-500 transition"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1.5">
              Şifre
            </label>
            <div className="relative">
              <Lock className="w-5 h-5 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl pl-11 pr-4 py-3 text-sm text-white focus:outline-none focus:border-blue-500 transition"
              />
            </div>
          </div>

          {/* Beni Hatırla / Remember Me Checkbox */}
          <div className="flex items-center justify-between text-xs text-gray-400 select-none py-1">
            <label className="flex items-center gap-2 cursor-pointer hover:text-gray-200 transition">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded bg-[#0a0b0f] border border-[#2a2e45] text-blue-600 focus:ring-0 focus:ring-offset-0 cursor-pointer accent-blue-600"
              />
              <span className="text-gray-300">Beni Hatırla (Bilgileri kaydet)</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3.5 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-blue-600/30 disabled:opacity-50 mt-2"
          >
            {loading ? 'Giriş yapılıyor...' : 'Giriş Yap'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#1e2030] text-center">
          <p className="text-xs text-gray-400">
            Henüz bir hesabınız yok mu?{' '}
            <Link to="/register" className="text-emerald-400 hover:underline font-semibold inline-flex items-center gap-1">
              <UserPlus className="w-3.5 h-3.5" />
              Kayıt Ol
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
