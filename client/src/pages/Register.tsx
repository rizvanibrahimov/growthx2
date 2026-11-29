import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import API from '../services/api';
import toast from 'react-hot-toast';
import { Lock, Mail, User, ArrowRight, ShieldCheck, DollarSign, Award, TrendingUp, CheckCircle2, MessageCircle, BookOpen, X, Target, Info, Sparkles } from 'lucide-react';
import { GrowthXLogo } from '../components/GrowthXLogo';

export const Register: React.FC = () => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !email.trim() || !password) {
      toast.error('Please fill in all required fields');
      return;
    }

    if (username.trim().length < 3) {
      toast.error('Username must be at least 3 characters');
      return;
    }

    if (password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const res = await API.post('/auth/register', {
        fullName: username.trim(),
        email: email.trim(),
        password,
      });

      if (res.data.success) {
        const { token, role, name } = res.data.data;
        login(token, role, name);
        toast.success(`Welcome to GrowthX Proprietary Trading Desk, ${name}!`);
        navigate('/dashboard');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#0a0b0f] p-4 py-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* LEFT / PROMO INFO SECTION (We Are Looking For Traders / Zero Deposit / We Fund You) */}
        <div className="lg:col-span-6 bg-gradient-to-br from-[#12141e] via-[#10121a] to-[#0c0d14] border border-[#1e2230] rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden">
          {/* Subtle glow highlight */}
          <div className="absolute top-0 right-0 -mr-16 -mt-16 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>

          <div>
            <div className="flex items-center gap-2.5 mb-5">
              <GrowthXLogo size="md" showText={false} />
              <div className="font-extrabold text-white text-base tracking-tight flex items-center">
                <span>Growth</span>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-300 ml-0.5">X</span>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-bold mb-3">
              <Award className="w-3.5 h-3.5" />
              <span>Trader Recruitment Program</span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-snug">
              GrowthX Trading Challenge <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300">
                $50 Funded Capital • 60% Profit Payout
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-gray-400 mt-2.5 leading-relaxed">
              Trade our capital under strict risk rules. Fill your order ticket from your terminal, get approved by risk managers, and cash out 60% of your earnings.
            </p>

            {/* Trading Challenge Rules Section */}
            <div className="mt-5 space-y-2.5">
              <div className="flex items-start gap-3 bg-[#0a0b0f]/80 border border-[#1e2230] p-3 rounded-2xl">
                <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl shrink-0">
                  <DollarSign className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>1. $50 Starting Capital & 24h Reload</span>
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.2 rounded font-mono font-bold">$50 FREE</span>
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Every trader receives $50 starting balance. If eliminated ($0 balance), enjoy a free 1-click reload after a 24-hour cooldown.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-[#0a0b0f]/80 border border-[#1e2230] p-3 rounded-2xl">
                <div className="p-2 bg-blue-500/10 text-blue-400 rounded-xl shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>2. Fixed 10x Leverage & Risk Discipline</span>
                    <span className="text-[10px] bg-blue-500/10 text-blue-400 px-1.5 py-0.2 rounded font-mono font-bold">10x FIXED</span>
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Any crypto pair. Max 40% margin ($20 max). Mandatory $2.00 Stop-Loss (4% risk) and max $10.00 Take-Profit (20% target). 1 active trade at a time.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-[#0a0b0f]/80 border border-[#1e2230] p-3 rounded-2xl">
                <div className="p-2 bg-teal-500/10 text-teal-400 rounded-xl shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>3. $100 Unlock & 60% Profit Payout</span>
                    <span className="text-[10px] bg-teal-500/10 text-teal-400 px-1.5 py-0.2 rounded font-mono font-bold">60% PAYOUT</span>
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Reach $100 total balance to unlock payouts. You keep 60% of all profits ($30.00 on first $50 profit) paid directly to your crypto wallet.
                  </div>
                </div>
              </div>
            </div>

            {/* Click to Read Full Rules Button */}
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="mt-4 w-full py-2.5 bg-[#171a29] hover:bg-[#20253b] border border-[#262c45] text-emerald-400 hover:text-emerald-300 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition active:scale-95 shadow-md shadow-emerald-500/10"
            >
              <BookOpen className="w-4 h-4" />
              <span>Nasıl Çalışır? Kuralları Oku (Detaylı)</span>
            </button>
          </div>

          <div className="mt-6 pt-4 border-t border-[#1e2230] flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
            <span className="flex items-center gap-1 text-emerald-400 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> 100% Risk-Free For Traders
            </span>
            <a
              href="https://t.me/whorizone"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 transition font-bold"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Questions? Ask @whorizone</span>
            </a>
          </div>
        </div>

        {/* RIGHT / REGISTER FORM */}
        <div className="lg:col-span-6 bg-[#12131a] border border-[#1e2030] rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-2xl">
          <div>
            <div className="mb-5">
              {/* UNMISSABLE RULES & HOW IT WORKS BANNER FOR MOBILE & DESKTOP */}
              <div
                onClick={() => setShowRulesModal(true)}
                className="mb-4 bg-gradient-to-r from-emerald-950/70 via-[#151928] to-blue-950/70 border border-emerald-500/40 hover:border-emerald-400 p-3.5 rounded-2xl cursor-pointer transition shadow-lg shadow-emerald-500/10 group active:scale-95"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl group-hover:scale-110 transition border border-emerald-500/30 shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-black text-white flex items-center gap-1.5">
                        <span>Nasıl Çalışır & Challenge Kuralları</span>
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                      </div>
                      <div className="text-[10px] text-emerald-400 font-semibold mt-0.5">
                        ⚠️ Kaydolmadan önce 4 kuralı okumak için tıklayın
                      </div>
                    </div>
                  </div>
                  <div className="px-2.5 py-1 bg-emerald-500/20 text-emerald-300 rounded-lg text-[10px] font-extrabold uppercase shrink-0 border border-emerald-500/40">
                    Kuralları Oku
                  </div>
                </div>
              </div>

              <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">Create Trader Account</h3>
              <p className="text-xs text-gray-400 mt-1">Claim your funded trading account in under 60 seconds.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Username (NOT Full Name) */}
              <div>
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1">
                  Username *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    placeholder="Enter your username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 transition font-mono"
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    placeholder="trader@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1">
                  Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    placeholder="Minimum 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>

              {/* Confirm Password */}
              <div>
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1">
                  Confirm Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400 hover:brightness-110 text-black font-extrabold py-3.5 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 disabled:opacity-50 text-xs mt-3 tracking-wide"
              >
                {loading ? 'Creating Account...' : 'Get Funded Account'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="mt-5 pt-4 border-t border-[#1e2030] text-center">
            <p className="text-xs text-gray-400">
              Already a GrowthX trader?{' '}
              <Link to="/login" className="text-emerald-400 hover:underline font-semibold">
                Sign In to Account
              </Link>
            </p>
          </div>
        </div>

      </div>

      {/* RULES & HOW IT WORKS MODAL */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-xl bg-[#0f111a] border border-[#232840] rounded-3xl p-6 sm:p-7 shadow-2xl text-white my-6">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[#1e2338]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-500/15 text-emerald-400 rounded-xl border border-emerald-500/30">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                    <span>Trading Challenge Kuralları</span>
                    <span className="text-[10px] font-mono bg-emerald-500/15 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
                      Nasıl Çalışır?
                    </span>
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    GrowthX kuralları, işlem açma ve ödeme mekanizması
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="p-2 rounded-xl bg-[#181c2c] text-gray-400 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="my-5 space-y-3.5 text-xs text-gray-300 max-h-[60vh] overflow-y-auto pr-1">
              {/* Kural 1 */}
              <div className="bg-[#090b12] border border-[#1d2238] p-4 rounded-2xl space-y-1.5">
                <div className="flex items-center justify-between font-bold text-emerald-400 text-sm">
                  <span className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4" /> 1. Bakiye ve Hesap Yapısı
                  </span>
                  <span className="text-[11px] font-mono bg-emerald-500/15 px-2 py-0.5 rounded text-emerald-300">
                    $50 Başlangıç
                  </span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-gray-300 text-[11px] leading-relaxed pt-1">
                  <li>Yeni kayıt olan her kullanıcıya başlangıçta <b>$50.00</b> bakiye tanımlanır.</li>
                  <li>Bakiye <b>$0.00</b> olduğunda hesap <b>"Pasif / Elendi"</b> durumuna geçer.</li>
                  <li><b>24 saatlik soğuma süresi (cooldown timer)</b> başlar. 24 saat dolduğunda kullanıcı tek tıkla hesabını ücretsiz olarak yeniden <b>$50.00'a sıfırlayabilir (Reload)</b>.</li>
                </ul>
              </div>

              {/* Kural 2 */}
              <div className="bg-[#090b12] border border-[#1d2238] p-4 rounded-2xl space-y-1.5">
                <div className="flex items-center justify-between font-bold text-blue-400 text-sm">
                  <span className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4" /> 2. İşlem Talebi ve Kaldıraç Kısıtlamaları
                  </span>
                  <span className="text-[11px] font-mono bg-blue-500/15 px-2 py-0.5 rounded text-blue-300">
                    10x Sabit
                  </span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-gray-300 text-[11px] leading-relaxed pt-1">
                  <li>Kullanıcı doğrudan borsada işlem açmaz; paneldeki <b>"İşlem Aç"</b> butonu üzerinden Telegram'dan yöneticiye (<b>@whorizone</b>) emir detaylarını iletir, yönetim onaylar.</li>
                  <li><b>Parite:</b> Serbest giriş (BTC, ETH, SOL veya istediğiniz kripto paritesi).</li>
                  <li><b>Pozisyon Yönü:</b> LONG veya SHORT.</li>
                  <li><b>Kaldıraç:</b> Sabit <b>10x</b>.</li>
                  <li><b>Marjin Sınırı:</b> Tek bir işlemde kasanın en fazla %40'ı (<b>Maksimum $20.00</b>) kullanılabilir.</li>
                </ul>
              </div>

              {/* Kural 3 */}
              <div className="bg-[#090b12] border border-[#1d2238] p-4 rounded-2xl space-y-1.5">
                <div className="flex items-center justify-between font-bold text-amber-400 text-sm">
                  <span className="flex items-center gap-2">
                    <Target className="w-4 h-4" /> 3. Zorunlu Stop-Loss (SL) & Take-Profit (TP)
                  </span>
                  <span className="text-[11px] font-mono bg-amber-500/15 px-2 py-0.5 rounded text-amber-300">
                    Sıkı Risk Kontrolü
                  </span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-gray-300 text-[11px] leading-relaxed pt-1">
                  <li><b>Stop-Loss (SL) ZORUNLUDUR:</b> SL girilmeden işlem iletilemez. Zarar miktarı kasanın tam %4'ü (<b>-$2.00</b>) olacak şekilde sınırlandırılır.</li>
                  <li><b>Take-Profit (TP) ZORUNLUDUR:</b> TP girilmeden işlem iletilemez. Hedef kâr tek işlemde kasanın en fazla %20'si (<b>+$10.00</b>) olabilir.</li>
                  <li><b>Aktif İşlem Sınırı:</b> Bir kullanıcının aynı anda sadece <b>1 açık işlemi</b> olabilir. O işlem sonuçlanmadan yeni emir gönderilemez.</li>
                </ul>
              </div>

              {/* Kural 4 */}
              <div className="bg-[#090b12] border border-[#1d2238] p-4 rounded-2xl space-y-1.5">
                <div className="flex items-center justify-between font-bold text-teal-400 text-sm">
                  <span className="flex items-center gap-2">
                    <Award className="w-4 h-4" /> 4. Kâr Çekim ve Ödeme Mantığı (%60 Trader Payout)
                  </span>
                  <span className="text-[11px] font-mono bg-teal-500/15 px-2 py-0.5 rounded text-teal-300">
                    Min $100 Eşik
                  </span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-gray-300 text-[11px] leading-relaxed pt-1">
                  <li><b>Minimum Çekim Eşiği:</b> Toplam <b>$100.00</b> bakiye. Kullanıcı kasasını $100'a ulaştırmadan "Para Çek" butonu aktif olamaz (disabled).</li>
                  <li><b>Kâr Paylaşımı:</b> $100'a ulaşan kullanıcı çekim istediğinde, üretilen $50 kârın <b>%60'ı ($30.00)</b> doğrudan kullanıcının cüzdanına çekilebilir, %40'ı platform komisyonu olarak kesilir.</li>
                  <li>Ödemeler doğrudan <b>USDT (TRC20, BEP20)</b> veya <b>Binance Pay UID</b> olarak yapılır.</li>
                </ul>
              </div>
            </div>

            {/* Modal Footer */}
            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="w-full py-3.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400 text-black font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-lg shadow-emerald-500/25 hover:brightness-110 active:scale-95 transition"
            >
              Kuralları Okudum ve Anladım
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
