import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import API from '../services/api';
import toast from 'react-hot-toast';
import { Lock, Mail, User, ArrowRight, ShieldCheck, DollarSign, Award, TrendingUp, CheckCircle2, MessageCircle } from 'lucide-react';
import { GrowthXLogo } from '../components/GrowthXLogo';

export const Register: React.FC = () => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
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
    </div>
  );
};
