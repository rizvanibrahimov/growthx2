import React, { useEffect, useState, useMemo } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { 
  Users, UserPlus, DollarSign, CheckCircle, 
  XCircle, Clock, TrendingUp, RefreshCw, ChevronRight, Activity, ArrowUpRight, ArrowDownRight,
  Trash2, AlertTriangle, Plus, History, X, Zap, Settings, ShieldCheck, ArrowRightLeft,
  Eye, EyeOff, Copy, Send
} from 'lucide-react';
import { LivePositionsView } from '../components/LivePositionsView';
import { LivePositionModal } from '../components/LivePositionModal';
import { BalanceChart } from '../components/BalanceChart';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';

export const AdminDashboard: React.FC = () => {
  const [users, setUsers] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [orderRequests, setOrderRequests] = useState<any[]>([]);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Binance Reverse Copier states
  const [showBinanceModal, setShowBinanceModal] = useState(false);
  const [binanceSettings, setBinanceSettings] = useState<any>(null);
  const [binanceForm, setBinanceForm] = useState({
    apiKey: '',
    secretKey: '',
    isTestnet: true,
    autoHedgeEnabled: false,
  });
  const [testingBinance, setTestingBinance] = useState(false);
  const [savingBinance, setSavingBinance] = useState(false);
  const [executingOrderId, setExecutingOrderId] = useState<string | null>(null);
  const [showSecretKey, setShowSecretKey] = useState(false);

  // Telegram Alert settings states (persistent in localStorage to prevent loss on tab switch)
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [telegramSettings, setTelegramSettings] = useState<any>(null);
  const [telegramForm, setTelegramForm] = useState({
    botToken: localStorage.getItem('growthx_tg_botToken') || '',
    chatId: localStorage.getItem('growthx_tg_chatId') || '',
  });
  const [savingTelegram, setSavingTelegram] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);

  // Modals
  const [showAddUser, setShowAddUser] = useState(false);
  const [showAddBalance, setShowAddBalance] = useState(false);
  const [showAddTrade, setShowAddTrade] = useState(false);
  const [showAddLivePosition, setShowAddLivePosition] = useState(false);
  const [showDeleteUser, setShowDeleteUser] = useState(false);
  const [showTradeHistory, setShowTradeHistory] = useState(false);
  const [userTrades, setUserTrades] = useState<any[]>([]);
  const [loadingTrades, setLoadingTrades] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [userBalanceHistory, setUserBalanceHistory] = useState<any[]>([]);

  // Form states
  const [newUser, setNewUser] = useState({ fullName: '', email: '', password: '', phone: '' });
  const [balanceForm, setBalanceForm] = useState({ action: 'DEPOSIT', amount: '', reason: '' });
  const [tradeForm, setTradeForm] = useState({
    asset: 'BTC/USDT',
    direction: 'BUY',
    leverage: '20x',
    margin: '',
    entryPrice: '',
    exitPrice: '',
    profitLoss: '',
    notes: 'VIP Trade Signal'
  });

  const openBinanceModal = () => {
    if (binanceSettings && !binanceForm.apiKey && !binanceForm.secretKey) {
      setBinanceForm({
        apiKey: binanceSettings.apiKeyMasked || '',
        secretKey: '',
        isTestnet: binanceSettings.isTestnet ?? true,
        autoHedgeEnabled: binanceSettings.autoHedgeEnabled ?? false,
      });
    }
    setShowBinanceModal(true);
  };

  const fetchBinanceSettings = async () => {
    try {
      const res = await API.get('/admin/binance-settings');
      if (res.data.success) {
        setBinanceSettings(res.data.data);
        // Do NOT overwrite binanceForm while typing so inputs are never cleared!
      }
    } catch {
      // silent
    }
  };

  const handleTestBinance = async () => {
    setTestingBinance(true);
    try {
      const res = await API.post('/admin/binance-test-connection', binanceForm);
      if (res.data.success) {
        toast.success(`Binance Connected! Balance: $${res.data.data.availableBalance.toFixed(2)} USDT (${res.data.data.isTestnet ? 'Testnet' : 'Live'})`);
        fetchBinanceSettings();
      fetchTelegramSettings();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Connection failed');
    } finally {
      setTestingBinance(false);
    }
  };

  const handleSaveBinance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBinance(true);
    try {
      const res = await API.post('/admin/binance-settings', binanceForm);
      if (res.data.success) {
        toast.success('Binance settings saved!');
        setBinanceSettings(res.data.data);
        setShowBinanceModal(false);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save settings');
    } finally {
      setSavingBinance(false);
    }
  };

  const fetchTelegramSettings = async () => {
    try {
      const res = await API.get('/admin/telegram-settings');
      if (res.data?.success && res.data?.data) {
        setTelegramSettings(res.data.data);
        // Only set values if the input isn't already being typed in
        setTelegramForm((prev) => {
          const token = prev.botToken || res.data.data.botToken || '';
          const chat = prev.chatId || res.data.data.chatId || '';
          if (token && !prev.botToken) localStorage.setItem('growthx_tg_botToken', token);
          if (chat && !prev.chatId) localStorage.setItem('growthx_tg_chatId', chat);
          return { botToken: token, chatId: chat };
        });
      }
    } catch {
      // silent
    }
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    try {
      const res = await API.post('/admin/telegram-test', telegramForm);
      if (res.data.success) {
        toast.success('Test bildirimi Telegram\'a başarıyla gönderildi!');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Telegram test mesajı gönderilemedi');
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleSaveTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTelegram(true);
    try {
      const res = await API.post('/admin/telegram-settings', telegramForm);
      if (res.data.success) {
        toast.success('Telegram ayarları başarıyla kaydedildi!');
        fetchTelegramSettings();
        setShowTelegramModal(false);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Telegram ayarları kaydedilemedi');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleExecuteReverse = async (orderId: string) => {
    setExecutingOrderId(orderId);
    try {
      const res = await API.post(`/admin/order-requests/${orderId}/execute-reverse`);
      if (res.data.success) {
        toast.success(res.data.message || 'Reverse order executed on Binance!');
        fetchData();
        fetchBinanceSettings();
      fetchTelegramSettings();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to execute reverse order on Binance');
    } finally {
      setExecutingOrderId(null);
    }
  };

  const fetchData = async () => {
    try {
      const [usersRes, withRes, ordersRes] = await Promise.all([
        API.get('/admin/users'),
        API.get('/admin/withdrawals'),
        API.get('/admin/order-requests'),
      ]);
      setUsers(usersRes.data.data);
      setWithdrawals(withRes.data.data);
      setOrderRequests(ordersRes.data.data || []);
      if (selectedUser) {
        const updated = usersRes.data.data.find((u: any) => u.id === selectedUser.id);
        if (updated) setSelectedUser(updated);
      }
      fetchBinanceSettings();
      fetchTelegramSettings();
    } catch (err) {
      toast.error('Failed to load admin data');
    } finally {
      setLoading(false);
    }
  };

  const handleOrderStatus = async (orderId: string, status: string) => {
    try {
      const res = await API.patch(`/admin/order-requests/${orderId}/status`, { status });
      if (res.data.success) {
        toast.success(res.data.message || `Order updated: ${status}`);
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update order status');
    }
  };

  useEffect(() => {
    fetchData();
    // Auto-refresh investor presence and updates every 15 seconds
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [selectedUser?.id]);

  // Fetch balance history and trades for selected user
  useEffect(() => {
    if (!selectedUser?.id) {
      setUserBalanceHistory([]);
      setUserTrades([]);
      return;
    }
    API.get(`/admin/users/${selectedUser.id}`).then(res => {
      if (res.data.success && res.data.data) {
        if (res.data.data.balanceHistory) {
          setUserBalanceHistory(res.data.data.balanceHistory);
        }
        if (res.data.data.trades) {
          setUserTrades(res.data.data.trades);
        }
      }
    }).catch(() => {});
  }, [selectedUser?.id]);

  // Online check: active within last 2 minutes (120,000 ms)
  const isUserOnline = (user: any) => {
    if (!user || !user.lastActivity) return false;
    const diff = Date.now() - new Date(user.lastActivity).getTime();
    return diff < 120000;
  };

  const formatLastSeen = (user: any) => {
    if (!user.lastLogin && !user.lastActivity) return 'Never';
    const target = user.lastActivity || user.lastLogin;
    const diffSec = Math.floor((Date.now() - new Date(target).getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return new Date(target).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  const formatFullDate = (dateStr?: string | null) => {
    if (!dateStr) return 'Never logged in';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;
    setDeleting(true);
    try {
      const res = await API.delete(`/admin/users/${selectedUser.id}`);
      if (res.data.success) {
        toast.success(`Investor account "${selectedUser.fullName}" deleted`);
        setShowDeleteUser(false);
        setSelectedUser(null);
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.fullName || !newUser.email || !newUser.password) {
      toast.error('Please fill in all required fields');
      return;
    }
    try {
      const res = await API.post('/admin/users', newUser);
      if (res.data.success) {
        toast.success(`Investor account created: ${newUser.fullName}`);
        setNewUser({ fullName: '', email: '', password: '', phone: '' });
        setShowAddUser(false);
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create investor account');
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const amount = parseFloat(balanceForm.amount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    try {
      const res = await API.post(`/admin/users/${selectedUser.id}/balance`, {
        action: balanceForm.action,
        amount,
        reason: balanceForm.reason,
      });
      if (res.data.success) {
        toast.success('Investor balance updated successfully');
        setShowAddBalance(false);
        setBalanceForm({ action: 'DEPOSIT', amount: '', reason: '' });
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update balance');
    }
  };

  const updateTradeFormField = (field: string, value: any) => {
    const updated: any = { ...tradeForm, [field]: value };

    // Auto-calculate PnL when margin, entry, exit, leverage, or direction changes
    const entry = parseFloat(field === 'entryPrice' ? value : updated.entryPrice);
    const exit = parseFloat(field === 'exitPrice' ? value : updated.exitPrice);
    const margin = parseFloat(field === 'margin' ? value : updated.margin);
    const lev = parseInt(String(field === 'leverage' ? value : updated.leverage).replace(/[^0-9]/g, ''), 10) || 1;
    const dir = (field === 'direction' ? value : updated.direction) === 'BUY' ? 1 : -1;

    if (!isNaN(entry) && entry > 0 && !isNaN(exit) && exit > 0) {
      const pricePct = ((exit - entry) / entry) * dir;
      if (!isNaN(margin) && margin > 0) {
        const calculatedPnL = margin * lev * pricePct;
        updated.profitLoss = (calculatedPnL >= 0 ? '+' : '') + calculatedPnL.toFixed(2);
      } else {
        const calculatedPnL = (exit - entry) * dir;
        updated.profitLoss = (calculatedPnL >= 0 ? '+' : '') + calculatedPnL.toFixed(2);
      }
    }

    setTradeForm(updated);
  };

  const handleRecordTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;

    const entry = parseFloat(tradeForm.entryPrice);
    const exit = tradeForm.exitPrice ? parseFloat(tradeForm.exitPrice) : null;
    const margin = tradeForm.margin ? parseFloat(tradeForm.margin) : null;
    let pnl = parseFloat(tradeForm.profitLoss);

    if (isNaN(entry)) {
      toast.error('Please enter a valid entry price');
      return;
    }

    const lev = parseInt(tradeForm.leverage.replace(/[^0-9]/g, ''), 10) || 1;
    const dir = tradeForm.direction === 'BUY' ? 1 : -1;

    // Fallback calculate PnL if not explicitly filled
    if (isNaN(pnl) && exit !== null && !isNaN(exit)) {
      const pricePct = ((exit - entry) / entry) * dir;
      if (margin && !isNaN(margin)) {
        pnl = margin * lev * pricePct;
      } else {
        pnl = (exit - entry) * dir;
      }
    }

    if (isNaN(pnl)) {
      toast.error('Please enter settled PnL amount or exit price');
      return;
    }

    const qty = margin && entry > 0 ? (margin * lev) / entry : 1;
    const pnlPct = margin && margin > 0 ? (pnl / margin) * 100 : (exit ? (((exit - entry) / entry) * dir * lev * 100) : 0);

    try {
      const tradeRes = await API.post('/admin/trades', {
        userId: selectedUser.id,
        asset: tradeForm.asset,
        direction: tradeForm.direction,
        leverage: lev,
        margin: margin,
        entryPrice: entry,
        exitPrice: exit !== null ? exit : entry,
        quantity: qty,
        profitLoss: pnl,
        profitLossPercent: pnlPct,
        status: 'CLOSED',
        notes: tradeForm.notes,
      });

      if (tradeRes.data.success) {
        toast.success(`Trade settlement recorded! Balance updated (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)})`);
        setShowAddTrade(false);
        setTradeForm({
          asset: 'BTC/USDT',
          direction: 'BUY',
          leverage: '20x',
          margin: '',
          entryPrice: '',
          exitPrice: '',
          profitLoss: '',
          notes: 'VIP Trade Signal'
        });
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to record trade');
    }
  };

  const handleWithdrawalAction = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      const res = await API.put(`/admin/withdrawals/${id}`, {
        status,
        adminNotes: status === 'APPROVED' ? 'Approved by administrator' : 'Rejected by administrator',
      });
      if (res.data.success) {
        toast.success(status === 'APPROVED' ? 'Withdrawal approved & balance deducted' : 'Withdrawal rejected');
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Operation failed');
    }
  };

  const activeSymbols = useMemo(() => {
    const syms: string[] = [];
    users.forEach((u) => {
      (u.livePositions || []).forEach((p: any) => {
        if (p.status === 'OPEN') syms.push(normalizeSymbol(p.symbol));
      });
    });
    return Array.from(new Set(syms));
  }, [users]);

  const { prices } = useBinancePrices(activeSymbols);

  const getUserUnrealizedPnL = (user: any) => {
    return (user?.livePositions || [])
      .filter((p: any) => p.status === 'OPEN')
      .reduce((sum: number, pos: any) => {
        const cleanSym = normalizeSymbol(pos.symbol);
        const livePrice = prices[cleanSym] || prices[pos.symbol];
        if (!livePrice || livePrice <= 0 || !pos.entryPrice) return sum;
        const szC = (pos.margin * pos.leverage) / pos.entryPrice;
        const pnl = pos.side === 'LONG'
          ? (livePrice - pos.entryPrice) * szC
          : (pos.entryPrice - livePrice) * szC;
        return sum + pnl;
      }, 0);
  };

  const getUserLiveBalance = (user: any) => {
    return Math.max(0, (user?.availableBalance || 0) + getUserUnrealizedPnL(user));
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400">Loading terminal...</div>;
  }

  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'PENDING');

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6 w-full overflow-x-hidden">
      {/* HEADER & CONTROLS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Administrator Terminal</h1>
          <p className="text-xs text-gray-400 mt-1">Manage investor balances, record trading outcomes, and approve payouts</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openBinanceModal}
            className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition shadow-sm ${
              binanceSettings?.connection?.connected
                ? 'bg-amber-500/10 text-amber-300 border-amber-500/40 hover:bg-amber-500/20'
                : 'bg-[#12131a] text-gray-300 border-[#1e2030] hover:text-white hover:border-gray-500'
            }`}
          >
            <Zap className={`w-4 h-4 ${binanceSettings?.connection?.connected ? 'text-amber-400 fill-amber-400' : 'text-gray-400'}`} />
            <span>
              {binanceSettings?.connection?.connected
                ? `Binance ${binanceSettings.isTestnet ? 'Testnet' : 'Live'}: $${(binanceSettings.connection.availableBalance || 0).toFixed(0)}`
                : 'Binance Hedging'}
            </span>
            <Settings className="w-3.5 h-3.5 text-gray-400 ml-0.5" />
          </button>
          <button
            onClick={() => setShowTelegramModal(true)}
            className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition shadow-sm ${
              telegramSettings?.isEnabled
                ? 'bg-sky-500/10 text-sky-300 border-sky-500/40 hover:bg-sky-500/20'
                : 'bg-[#12131a] text-gray-300 border-[#1e2030] hover:text-white hover:border-gray-500'
            }`}
          >
            <Send className={`w-4 h-4 ${telegramSettings?.isEnabled ? 'text-sky-400' : 'text-gray-400'}`} />
            <span>{telegramSettings?.isEnabled ? 'Telegram Active' : 'Telegram Alerts'}</span>
            <Settings className="w-3.5 h-3.5 text-gray-400 ml-0.5" />
          </button>
          <button
            onClick={() => setShowAddUser(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-medium px-4 py-2.5 rounded-xl text-xs transition shadow-lg shadow-blue-600/20"
          >
            <UserPlus className="w-4 h-4" />
            <span>New Investor</span>
          </button>
          <button
            onClick={fetchData}
            className="bg-[#12131a] hover:bg-[#1a1c27] border border-[#1e2030] p-2.5 rounded-xl text-gray-400 transition"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* PENDING / ACTIVE CHALLENGE ORDERS MANAGEMENT */}
      {orderRequests.some(o => o.status === 'PENDING' || o.status === 'ACTIVE') && (
        <div className="bg-gradient-to-r from-blue-950/30 via-[#131624] to-emerald-950/20 border border-blue-500/30 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-blue-400 font-bold text-xs uppercase tracking-wider">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>Pending Challenge Orders ({orderRequests.filter(o => o.status === 'PENDING' || o.status === 'ACTIVE').length})</span>
            </div>
            <span className="text-[11px] text-gray-400 font-mono">10x Leverage • Strict Risk Control</span>
          </div>

          <div className="space-y-2.5">
            {orderRequests.filter(o => o.status === 'PENDING' || o.status === 'ACTIVE').map((ord) => {
              const isLong = ord.direction === 'LONG';
              return (
                <div key={ord.id} className="bg-[#0e1017] border border-[#202538] p-3.5 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-sm">{ord.user?.fullName}</span>
                      <span className="text-gray-400 text-[11px]">({ord.user?.email})</span>
                      <span className="text-emerald-400 font-mono text-[11px] font-bold">Balance: ${ord.user?.availableBalance?.toFixed(2)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-1.5 font-mono">
                      <span className="font-bold text-white text-xs">{ord.symbol}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${isLong ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
                        {ord.direction} 10x
                      </span>
                      <span className="text-gray-300">Margin: <b className="text-white">${ord.margin.toFixed(2)}</b></span>
                      <span className="text-gray-400">|</span>
                      <span className="text-gray-300">Entry: <b className="text-white">${ord.entryPrice}</b></span>
                      <span className="text-gray-400">|</span>
                      <span className="text-emerald-400">TP: <b>${ord.tp}</b> (+10$)</span>
                      <span className="text-gray-400">|</span>
                      <span className="text-rose-400">SL: <b>${ord.sl}</b> (-$2)</span>
                    </div>

                    {/* REVERSE HEDGING ACTION STRIP */}
                    <div className="flex flex-wrap items-center gap-2 mt-2 pt-1.5 border-t border-[#181c2b] text-[10px]">
                      <span className="text-gray-400 font-medium flex items-center gap-1">
                        <ArrowRightLeft className="w-3 h-3 text-amber-400" />
                        Reverse Hedging:
                      </span>
                      <span className={`font-mono font-bold px-1.5 py-0.5 rounded border ${
                        ord.direction === 'LONG'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}>
                        Binance {ord.direction === 'LONG' ? 'SHORT' : 'LONG'} (${(ord.margin * ord.leverage).toFixed(0)} USDT)
                      </span>

                      {ord.binanceStatus === 'OPEN' ? (
                        <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 px-2 py-0.5 rounded font-mono font-bold flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Live on Binance #{ord.binanceOrderId} @ ${ord.binanceExecutedPrice}
                        </span>
                      ) : ord.binanceStatus === 'FAILED' ? (
                        <span className="bg-rose-500/20 text-rose-400 border border-rose-500/40 px-2 py-0.5 rounded font-mono font-bold flex items-center gap-1" title={ord.binanceError}>
                          <AlertTriangle className="w-3 h-3" /> Failed: {ord.binanceError?.slice(0, 30)}...
                        </span>
                      ) : (
                        <span className="text-gray-500 font-mono">Not placed on Binance yet</span>
                      )}
                    </div>

                    <div className="text-[10px] text-gray-500 mt-1 font-mono">
                      Submitted: {new Date(ord.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}
                      {ord.status === 'ACTIVE' && <span className="ml-2 text-blue-400 font-bold">• Active in Market</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 self-end lg:self-auto">
                    {/* AUTO-BRIDGE STATUS & RETRY */}
                    {ord.binanceStatus === 'OPEN' ? (
                      <span className="px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-bold font-mono flex items-center gap-1.5">
                        <CheckCircle className="w-4 h-4" /> Binance Live Hedged
                      </span>
                    ) : ord.binanceStatus === 'PENDING' ? (
                      <span className="px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/30 text-xs font-bold font-mono flex items-center gap-1.5 animate-pulse">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Bridge Executing...
                      </span>
                    ) : (
                      <button
                        onClick={() => handleExecuteReverse(ord.id)}
                        disabled={executingOrderId === ord.id}
                        className="bg-amber-500 hover:bg-amber-400 text-black font-extrabold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition text-xs shadow-md shadow-amber-500/20 disabled:opacity-50"
                      >
                        <Zap className="w-3.5 h-3.5 fill-black" />
                        {executingOrderId === ord.id ? 'Retrying...' : '⚡ Retry on Binance'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PENDING WITHDRAWALS ALERT */}
      {pendingWithdrawals.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider mb-3">
            <Clock className="w-4 h-4" />
            <span>Pending Withdrawal Requests ({pendingWithdrawals.length})</span>
          </div>
          <div className="space-y-2">
            {pendingWithdrawals.map((w) => (
              <div key={w.id} className="bg-[#12131a] border border-[#1e2030] p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-white">{w.user?.fullName}</span>
                  <span className="text-gray-400 ml-2">({w.user?.email})</span>
                  <div className="text-gray-300 mt-0.5 break-all">
                    Amount: <b className="text-emerald-400 font-mono">${w.amount.toFixed(2)}</b> | Method: {w.method} | Destination: <span className="font-mono text-gray-400">{w.destination}</span>
                  </div>
                  <div className="text-gray-500 text-[11px] mt-0.5 font-mono">
                    Requested: {new Date(w.requestedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}
                  </div>
                </div>
                <div className="flex gap-2 self-end sm:self-auto">
                  <button
                    onClick={() => handleWithdrawalAction(w.id, 'APPROVED')}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 transition"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => handleWithdrawalAction(w.id, 'REJECTED')}
                    className="bg-rose-600 hover:bg-rose-500 text-white font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 transition"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MAIN TWO COLUMN LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Investor List (Left 2 cols) */}
        <div className="lg:col-span-2 bg-[#12131a] border border-[#1e2030] rounded-2xl p-3 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              <h2 className="text-base font-bold text-white">Registered Investors</h2>
            </div>
            <span className="text-xs text-gray-400">{users.length} accounts</span>
          </div>

          <div className="space-y-2.5">
            {users.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500 border border-dashed border-[#1e2030] rounded-xl">
                No investors found. Click "New Investor" to register your first client.
              </div>
            ) : (
              users.map((u) => {
                const isSelected = selectedUser?.id === u.id;
                const online = isUserOnline(u);
                return (
                  <div
                    key={u.id}
                    onClick={() => setSelectedUser(u)}
                    className={`p-3 sm:p-3.5 rounded-xl border transition cursor-pointer flex flex-col gap-2 ${
                      isSelected
                        ? 'bg-blue-600/10 border-blue-500'
                        : 'bg-[#0a0b0f] border-[#1e2030] hover:border-gray-700'
                    }`}
                  >
                    <div className="min-w-0 w-full">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Status Pulse Indicator */}
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                          {online ? (
                            <>
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                            </>
                          ) : (
                            <span className="inline-flex rounded-full h-2.5 w-2.5 bg-gray-600"></span>
                          )}
                        </span>

                        <span className="font-bold text-white text-sm truncate max-w-[100px] sm:max-w-none">{u.fullName}</span>
                        <span className="text-xs text-gray-400 truncate max-w-[100px] sm:max-w-none hidden sm:inline">({u.email})</span>

                        {online ? (
                          <span className="text-[9px] font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded shrink-0">
                            ONLINE
                          </span>
                        ) : (
                          <span className="text-[10px] text-gray-500 font-mono shrink-0">
                            {formatLastSeen(u)}
                          </span>
                        )}

                        {isSelected && (
                          <span className="text-[9px] font-bold uppercase bg-blue-500 text-white px-1.5 py-0.2 rounded shrink-0">
                            SELECTED
                          </span>
                        )}
                      </div>

                      {/* Mobile email - shown below name on small screens */}
                      <div className="text-[11px] text-gray-400 font-mono sm:hidden truncate">{u.email}</div>

                      <div className="text-[11px] text-gray-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono">
                        <span className="truncate">Last Login: <b className="text-gray-300 font-normal">{formatFullDate(u.lastLogin)}</b></span>
                        <span className="text-gray-600 hidden sm:inline">•</span>
                        <span className="shrink-0">Trades: {u._count?.trades || 0}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between w-full">
                      <div>
                        <div className="text-[10px] text-gray-500 uppercase">Live Balance</div>
                        <div className="text-base font-bold text-emerald-400 font-mono">
                          ${getUserLiveBalance(u).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-gray-600 shrink-0" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Investor Action Panel (Right 1 col) */}
        <div className="min-w-0">
          {selectedUser ? (
            <div className="bg-[#12131a] border border-[#1e2030] rounded-2xl p-3 sm:p-5 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Active Account</span>
                  {isUserOnline(selectedUser) ? (
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      ONLINE NOW
                    </span>
                  ) : (
                    <span className="text-[10px] text-gray-400 bg-gray-800/60 px-2 py-0.5 rounded-full border border-gray-700/50 font-mono">
                      Last seen {formatLastSeen(selectedUser)}
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-bold text-white">{selectedUser.fullName}</h3>
                <div className="text-xs text-gray-400 font-mono">{selectedUser.email}</div>
                {selectedUser.phone && (
                  <div className="text-[11px] text-gray-500 font-mono mt-0.5">Phone: {selectedUser.phone}</div>
                )}
                
                {/* Client Visible Balance */}
                <div className="mt-3 bg-[#0a0b0f] p-3.5 rounded-xl border border-[#1e2030]">
                  <div className="text-[10px] text-gray-500 uppercase font-semibold">Client's Visible Balance</div>
                  <div className="text-2xl font-extrabold text-emerald-400 font-mono mt-0.5">
                    ${getUserLiveBalance(selectedUser).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  {(selectedUser.livePositions || []).some((p: any) => p.status === 'OPEN') && (
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] font-mono text-gray-400 flex-wrap">
                      <span>Settled: ${selectedUser.availableBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="text-gray-600">•</span>
                      <span className={getUserUnrealizedPnL(selectedUser) >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        Unrealized: {getUserUnrealizedPnL(selectedUser) >= 0 ? '+' : ''}${getUserUnrealizedPnL(selectedUser).toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Login & Activity Metadata */}
                <div className="mt-2.5 bg-[#0a0b0f] p-3 rounded-xl border border-[#1e2030] space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Last Login:</span>
                    <span className="text-gray-200 font-mono font-medium">{formatFullDate(selectedUser.lastLogin)}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#1e2030] pt-1.5">
                    <span className="text-gray-400">Registered:</span>
                    <span className="text-gray-400 font-mono">{formatFullDate(selectedUser.createdAt)}</span>
                  </div>
                </div>
              </div>

              {/* ACTION BUTTONS */}
              <div className="space-y-2 pt-1">
                <button
                  onClick={() => setShowAddLivePosition(true)}
                  className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-black font-extrabold py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 text-xs"
                >
                  <Activity className="w-4 h-4" />
                  <span>Open Live Position (Binance)</span>
                </button>

                <button
                  onClick={() => setShowAddTrade(true)}
                  className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 text-xs"
                >
                  <TrendingUp className="w-4 h-4" />
                  <span>Log Historical Trade</span>
                </button>

                <button
                  onClick={() => setShowAddBalance(true)}
                  className="w-full bg-[#1e2030] hover:bg-[#282b3f] text-gray-200 font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 text-xs"
                >
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                  <span>Deposit / Withdraw Balance</span>
                </button>

                <button
                  onClick={() => setShowTradeHistory(true)}
                  className="w-full bg-[#12141c] hover:bg-[#1a1d29] border border-[#1e2230] text-gray-300 font-semibold py-2.5 rounded-xl transition flex items-center justify-center gap-2 text-xs"
                >
                  <History className="w-4 h-4 text-blue-400" />
                  <span>View Trade History ({userTrades.length})</span>
                </button>

                {/* DELETE ACCOUNT BUTTON */}
                <button
                  onClick={() => setShowDeleteUser(true)}
                  className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 font-semibold py-2.5 rounded-xl transition flex items-center justify-center gap-2 text-xs mt-3"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Investor Account</span>
                </button>
              </div>

              <div className="text-xs text-gray-400 bg-[#0a0b0f] p-3 rounded-xl border border-[#1e2030] space-y-1">
                <div className="font-semibold text-gray-300">Workflow Guide:</div>
                <p className="text-[11px] text-gray-400">
                  When recording a past trade, click <b>"Log Historical Trade"</b>. Enter the PnL amount (e.g. +$250 or -$80) and the client's balance and trade ledger will update automatically.
                </p>
              </div>

              {/* PORTFOLIO EQUITY CHART */}
              <BalanceChart balanceHistory={userBalanceHistory} currentBalance={selectedUser.availableBalance} />

            </div>
          ) : (
            <div className="bg-[#12131a] border border-[#1e2030] rounded-2xl p-8 text-center text-gray-500">
              <Activity className="w-8 h-8 mx-auto text-gray-600 mb-2" />
              <p className="text-xs">Select an investor from the list to update balances or log trades.</p>
            </div>
          )}
        </div>
      </div>

      {/* SELECTED INVESTOR'S LIVE POSITIONS PANEL */}
      {selectedUser && (
        <div className="bg-[#12131a] border border-[#1e2030] rounded-2xl p-3 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1e2230]">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-400" />
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {selectedUser.fullName} — Live Positions
                </h3>
                <span className="text-[11px] text-gray-400">
                  Open Binance positions tracked in real time on this investor's dashboard
                </span>
              </div>
            </div>
            <button
              onClick={() => setShowAddLivePosition(true)}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-black font-extrabold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/25 hover:brightness-110 transition"
            >
              <Plus className="w-4 h-4" />
              Open New Live Position
            </button>
          </div>

          <LivePositionsView
            positions={(selectedUser.livePositions || []).filter((p: any) => p.status === 'OPEN')}
            isAdmin={true}
            onRefresh={fetchData}
            onOpenAddModal={() => setShowAddLivePosition(true)}
          />
        </div>
      )}

      {/* MODAL 1: ADD NEW INVESTOR */}
      {showAddUser && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-[#262a40] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Create Investor Account</h3>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="text-xs text-gray-400 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. John Doe"
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                  className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="john@example.com"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">Password</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="px-4 py-2 rounded-xl text-xs text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADJUST BALANCE (NO NATIVE SELECT) */}
      {showAddBalance && selectedUser && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-[#262a40] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Adjust Balance: {selectedUser.fullName}</h3>
            <form onSubmit={handleAdjustBalance} className="space-y-4">
              {/* MODERN ACTION SELECTOR PILLS */}
              <div>
                <label className="text-xs text-gray-400 block mb-1.5">Action Type</label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0a0b0f] border border-[#1e2030] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setBalanceForm({ ...balanceForm, action: 'DEPOSIT' })}
                    className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                      balanceForm.action === 'DEPOSIT' ? 'bg-emerald-600 text-white' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Deposit (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBalanceForm({ ...balanceForm, action: 'WITHDRAWAL' })}
                    className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                      balanceForm.action === 'WITHDRAWAL' ? 'bg-rose-600 text-white' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Withdraw (-)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBalanceForm({ ...balanceForm, action: 'ADJUSTMENT' })}
                    className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                      balanceForm.action === 'ADJUSTMENT' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Adjustment
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs text-gray-400 block mb-1">Amount ($ USD)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="e.g. 500.00"
                  value={balanceForm.amount}
                  onChange={(e) => setBalanceForm({ ...balanceForm, amount: e.target.value.replace(/[^0-9.]/g, '') })}
                  className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-blue-500 font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 block mb-1">Ledger Reason (Visible to Client)</label>
                <input
                  type="text"
                  placeholder="e.g. USDT deposit received via TRC-20"
                  value={balanceForm.reason}
                  onChange={(e) => setBalanceForm({ ...balanceForm, reason: e.target.value })}
                  className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBalance(false)}
                  className="px-4 py-2 rounded-xl text-xs text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                >
                  Save Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: LOG TRADE RESULT (NO NATIVE SELECT) */}
      {showAddTrade && selectedUser && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-[#262a40] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div>
              <h3 className="text-lg font-bold text-white">LOG TRADE RESULT</h3>
              <p className="text-xs text-gray-400 mt-0.5">Recording settlement for <b>{selectedUser.fullName}</b>. Net profit/loss will directly apply to client balance.</p>
            </div>

            <form onSubmit={handleRecordTrade} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Asset Symbol</label>
                  <input
                    type="text"
                    required
                    placeholder="BTC/USDT"
                    value={tradeForm.asset}
                    onChange={(e) => updateTradeFormField('asset', e.target.value.toUpperCase())}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Leverage</label>
                  <input
                    type="text"
                    placeholder="20x"
                    value={tradeForm.leverage}
                    onChange={(e) => updateTradeFormField('leverage', e.target.value)}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* MODERN LONG / SHORT PILL BUTTONS */}
              <div>
                <label className="text-xs text-gray-400 block mb-1">Position Direction</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-[#0a0b0f] border border-[#1e2030] rounded-xl">
                  <button
                    type="button"
                    onClick={() => updateTradeFormField('direction', 'BUY')}
                    className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                      tradeForm.direction === 'BUY' 
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30' 
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4" /> LONG (Buy)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTradeFormField('direction', 'SELL')}
                    className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                      tradeForm.direction === 'SELL' 
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30' 
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <ArrowDownRight className="w-4 h-4" /> SHORT (Sell)
                  </button>
                </div>
              </div>

              {/* MARGIN & ENTRY PRICE */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Margin ($)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 100 or 500"
                    value={tradeForm.margin}
                    onChange={(e) => updateTradeFormField('margin', e.target.value.replace(/[^0-9.]/g, ''))}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                  />
                  <span className="text-[10px] text-gray-500 mt-0.5 block">Position investment</span>
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Entry Price ($)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="e.g. 95000"
                    value={tradeForm.entryPrice}
                    onChange={(e) => updateTradeFormField('entryPrice', e.target.value.replace(/[^0-9.]/g, ''))}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                  />
                  <span className="text-[10px] text-gray-500 mt-0.5 block">Entry coin price</span>
                </div>
              </div>

              {/* EXIT PRICE & NET PNL */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Exit Price ($)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 98200"
                    value={tradeForm.exitPrice}
                    onChange={(e) => updateTradeFormField('exitPrice', e.target.value.replace(/[^0-9.]/g, ''))}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                  />
                  <span className="text-[10px] text-gray-500 mt-0.5 block">Closing price</span>
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Net Settled PnL ($)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="e.g. +67.50 or -30.00"
                    value={tradeForm.profitLoss}
                    onChange={(e) => setTradeForm({ ...tradeForm, profitLoss: e.target.value.replace(/[^0-9.-]/g, '') })}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                  <span className="text-[10px] text-gray-500 mt-0.5 block">Auto or manual PnL</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTrade(false)}
                  className="px-4 py-2 rounded-xl text-xs text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-5 py-2 rounded-xl"
                >
                  Settle Trade & Credit Balance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: DELETE INVESTOR CONFIRMATION */}
      {showDeleteUser && selectedUser && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-rose-500/30 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 bg-rose-500/10 rounded-xl border border-rose-500/20">
                <AlertTriangle className="w-6 h-6 text-rose-500" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Delete Investor Account?</h3>
                <p className="text-xs text-rose-400/90">This action is permanent and irreversible.</p>
              </div>
            </div>

            <div className="bg-[#0a0b0f] p-3.5 rounded-xl border border-[#1e2030] text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-gray-400">Investor:</span>
                <span className="font-bold text-white">{selectedUser.fullName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Email:</span>
                <span className="font-mono text-gray-300">{selectedUser.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Available Balance:</span>
                <span className="font-mono text-emerald-400 font-bold">${selectedUser.availableBalance.toFixed(2)}</span>
              </div>
            </div>

            <p className="text-xs text-gray-400 leading-relaxed">
              Deleting this account will permanently remove this user along with all associated trade records, deposit/withdrawal requests, and balance history logs from the database.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteUser(false)}
                className="px-4 py-2.5 rounded-xl text-xs text-gray-400 hover:text-white bg-[#1e2030] transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteUser}
                className="bg-rose-600 hover:bg-rose-500 active:scale-95 text-white text-xs font-semibold px-5 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-rose-600/30 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Deleting...' : 'Yes, Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: OPEN LIVE POSITION */}
      <LivePositionModal
        isOpen={showAddLivePosition}
        onClose={() => setShowAddLivePosition(false)}
        userId={selectedUser?.id}
        userName={selectedUser?.fullName}
        onSuccess={fetchData}
      />

      {/* MODAL 6: INVESTOR TRADE HISTORY */}
      {showTradeHistory && selectedUser && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-[#262a40] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[#1e2030] bg-[#161822]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-500/10 text-blue-400 rounded-xl">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Trade History: {selectedUser.fullName}</h3>
                  <p className="text-xs text-gray-400 font-mono">{userTrades.length} historical trades recorded</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTradeHistory(false)}
                className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-[#1e2030] transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5 flex-1">
              {userTrades.length === 0 ? (
                <div className="text-center py-12 text-gray-500 text-xs">
                  No historical trades logged for this investor yet.
                </div>
              ) : (
                userTrades.map((t) => {
                  const isProfit = (t.profitLoss || 0) >= 0;
                  return (
                    <div
                      key={t.id}
                      className="bg-[#0a0b0f] border border-[#1e2030] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                              t.direction === 'BUY'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            }`}
                          >
                            {t.direction === 'BUY' ? 'LONG' : 'SHORT'}
                          </span>
                          <span className="font-bold text-white font-mono text-sm">{t.asset}</span>
                          <span className="text-[10px] text-amber-400 font-mono bg-[#1e2030] px-1 rounded">
                            {t.leverage}x
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-400 font-mono mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>Entry: <b className="text-gray-200">${t.entryPrice}</b></span>
                          {t.exitPrice && <span>Exit: <b className="text-gray-200">${t.exitPrice}</b></span>}
                          {t.margin && <span>Margin: <b className="text-gray-200">${t.margin}</b></span>}
                          <span>Date: <span className="text-gray-500">{new Date(t.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></span>
                        </div>
                      </div>

                      <div className="sm:text-right font-mono">
                        <div className="text-[10px] text-gray-500 uppercase">Settled PnL</div>
                        <div className={`text-base font-extrabold ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isProfit ? '+' : ''}${(t.profitLoss || 0).toFixed(2)}
                        </div>
                        {t.profitLossPercent !== null && (
                          <div className={`text-[11px] font-bold ${isProfit ? 'text-emerald-400/80' : 'text-rose-400/80'}`}>
                            {isProfit ? '+' : ''}{(t.profitLossPercent || 0).toFixed(2)}%
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 border-t border-[#1e2030] bg-[#161822] flex justify-end">
              <button
                type="button"
                onClick={() => setShowTradeHistory(false)}
                className="px-4 py-2 bg-[#1e2030] hover:bg-[#282b3f] text-gray-200 text-xs font-semibold rounded-xl transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: BINANCE REVERSE COPIER SETTINGS */}
      {showBinanceModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-[#262a40] rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl relative">
            <button
              onClick={() => setShowBinanceModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#1e2230] transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 pb-3 border-b border-[#1e2230]">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
                <Zap className="w-5 h-5 fill-amber-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  Binance Reverse Copier
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-bold">
                    B-Book Hedging
                  </span>
                </h3>
                <p className="text-xs text-gray-400">
                  Execute exact reverse positions on your Binance Futures account
                </p>
              </div>
            </div>

            {/* LIVE CONNECTION STATUS BANNER */}
            <div className={`p-3 rounded-xl border text-xs flex items-center justify-between font-mono ${
              binanceSettings?.connection?.connected
                ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                : 'bg-gray-900 border-[#252a3b] text-gray-400'
            }`}>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${binanceSettings?.connection?.connected ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500'}`} />
                <span>
                  {binanceSettings?.connection?.connected
                    ? `Connected (${binanceSettings.isTestnet ? 'Testnet' : 'Live'})`
                    : 'Not Connected'}
                </span>
              </div>
              {binanceSettings?.connection?.connected && (
                <span className="font-bold text-white">
                  Balance: ${binanceSettings.connection.availableBalance?.toFixed(2)} USDT
                </span>
              )}
            </div>

            {binanceSettings?.connection?.error && (
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs rounded-xl flex items-center gap-1.5 font-mono">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{binanceSettings.connection.error}</span>
              </div>
            )}

            {/* AUTHORIZED IP BANNER */}
            <div className="p-3 bg-[#141824] border border-blue-500/30 rounded-xl text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-gray-300 font-semibold">Binance Yetkili IP:</span>
                <span className="font-mono font-bold text-emerald-400">94.20.42.220 (Sabit Masaüstü)</span>
              </div>
              <p className="text-[11px] text-gray-400">
                Binance Futures güvenlik kuralı gereği sadece yetkili IP <b>94.20.42.220</b> üzerinden emir kabul eder. Emirlerin anında açılması ve 2 yönlü senkronizasyon için masaüstünüzdeki <b>Binance_Ters_Kopyalayici.bat</b> programını açık tutun.
              </p>
            </div>

            <form onSubmit={handleSaveBinance} className="space-y-3.5 text-xs">
              <div>
                <label className="text-xs text-gray-300 font-semibold block mb-1">
                  Binance Futures API Key
                </label>
                <input
                  type="text"
                  placeholder="Paste your Binance API Key here"
                  value={binanceForm.apiKey}
                  onChange={(e) => setBinanceForm({ ...binanceForm, apiKey: e.target.value.trim() })}
                  className="w-full bg-[#0a0b0f] border border-[#1e2030] focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-white font-mono text-xs focus:outline-none"
                />
                <div className="flex justify-between items-center mt-1 text-[10px] font-mono">
                  <span className="text-gray-500">Length: {binanceForm.apiKey.trim().length} / 64</span>
                  {binanceForm.apiKey.trim().length > 0 && binanceForm.apiKey.trim().length === 64 && (
                    <span className="text-emerald-400 font-bold">✓ 64 chars</span>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs text-gray-300 font-semibold block mb-1">
                  Binance Futures Secret Key
                </label>
                <div className="relative">
                  <input
                    type={showSecretKey ? 'text' : 'password'}
                    placeholder="Paste your Binance Secret Key here"
                    value={binanceForm.secretKey}
                    onChange={(e) => setBinanceForm({ ...binanceForm, secretKey: e.target.value.trim() })}
                    className="w-full bg-[#0a0b0f] border border-[#1e2030] focus:border-amber-400 rounded-xl pl-3.5 pr-10 py-2.5 text-white font-mono text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecretKey(!showSecretKey)}
                    className="absolute right-3 top-2.5 text-gray-400 hover:text-white transition"
                    title={showSecretKey ? 'Hide Secret' : 'Show Secret'}
                  >
                    {showSecretKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex justify-between items-center mt-1 text-[10px] font-mono">
                  <span className="text-gray-500">Length: {binanceForm.secretKey.trim().length} / 64</span>
                  {binanceForm.secretKey.trim().length > 0 && binanceForm.secretKey.trim().length !== 64 && (
                    <span className="text-rose-400 font-bold">
                      ⚠️ Incomplete! Must be exactly 64 characters (currently {binanceForm.secretKey.trim().length})
                    </span>
                  )}
                  {binanceForm.secretKey.trim().length === 64 && (
                    <span className="text-emerald-400 font-bold">✓ 64 chars</span>
                  )}
                </div>
              </div>

              {/* NETWORK TOGGLE: TESTNET VS PRODUCTION */}
              <div>
                <label className="text-xs text-gray-300 font-semibold block mb-1.5">
                  Target Environment
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBinanceForm({ ...binanceForm, isTestnet: true })}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      binanceForm.isTestnet
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-md shadow-amber-500/20'
                        : 'bg-[#181a24] text-gray-400 border-[#252a3b] hover:text-white'
                    }`}
                  >
                    <span>Testnet (Demo)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBinanceForm({ ...binanceForm, isTestnet: false })}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      !binanceForm.isTestnet
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-md shadow-emerald-500/20'
                        : 'bg-[#181a24] text-gray-400 border-[#252a3b] hover:text-white'
                    }`}
                  >
                    <span>Live (Real Money)</span>
                  </button>
                </div>
              </div>

              {/* AUTO-HEDGE TOGGLE */}
              <div className="bg-[#141622] border border-[#23283c] p-3 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-white text-xs">Auto-Execute on Trader Submit</div>
                  <div className="text-[11px] text-gray-400">
                    Immediately open reverse position on Binance without manual admin click
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBinanceForm({ ...binanceForm, autoHedgeEnabled: !binanceForm.autoHedgeEnabled })}
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-300 shrink-0 ${
                    binanceForm.autoHedgeEnabled ? 'bg-amber-500' : 'bg-gray-700'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition duration-300 ${
                      binanceForm.autoHedgeEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#1e2230]">
                <button
                  type="button"
                  onClick={handleTestBinance}
                  disabled={testingBinance}
                  className="px-3 py-2 bg-[#1e2230] hover:bg-[#282d40] text-amber-300 font-semibold rounded-xl text-xs transition border border-amber-500/30 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {testingBinance ? 'Testing...' : 'Test Connection'}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBinanceModal(false)}
                    className="px-3.5 py-2 rounded-xl text-xs text-gray-400 hover:text-white bg-[#1e2030] transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBinance}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 transition disabled:opacity-50 shadow-md shadow-amber-500/20"
                  >
                    {savingBinance ? 'Saving...' : 'Save Settings'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 8: TELEGRAM ALERTS SETTINGS */}
      {showTelegramModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12131a] border border-[#262a40] rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl relative">
            <button
              onClick={() => setShowTelegramModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#1e2230] transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-[#1e2230] pb-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
                <Send className="w-5 h-5 text-sky-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>Telegram Bildirim Botu</span>
                  {telegramSettings?.isEnabled && (
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      Aktif
                    </span>
                  )}
                </h3>
                <p className="text-xs text-gray-400">
                  Müşteri işlem açtığında, kapattığında veya çekim talebi verdiğinde telefonunuza anında bildirim gönderir
                </p>
              </div>
            </div>

            {/* TELEGRAM BOT START DIRECT LINK */}
            <div className="bg-sky-500/10 border border-sky-500/20 rounded-xl p-3 text-xs text-sky-200 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5 text-sky-300">
                <span>⚠️ Önemli Telegram Kuralı:</span>
              </div>
              <p className="text-[11px] leading-relaxed text-gray-300">
                Telegram gizlilik kuralları gereği, bir botun size mesaj gönderebilmesi için önce botu açıp <b>"BAŞLAT" (/start)</b> butonuna basmanız zorunludur!
              </p>
              <a
                href="https://t.me/Growthx_Bot"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-white font-bold underline mt-1"
              >
                👉 @Growthx_Bot Botunu Telegram'da Aç ve Başlat'a Bas
              </a>
            </div>

            <form onSubmit={handleSaveTelegram} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-300 block mb-1">
                  Telegram Bot Token
                </label>
                <input
                  type="text"
                  placeholder="Örnek: 7123456789:AAHq_ABC..."
                  value={telegramForm.botToken}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setTelegramForm((prev) => ({ ...prev, botToken: val }));
                    localStorage.setItem('growthx_tg_botToken', val);
                  }}
                  className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2.5 text-xs text-white font-mono placeholder:text-gray-600 focus:outline-none focus:border-sky-500"
                />
                <span className="text-[11px] text-gray-500 mt-1 block">
                  Telegram'da <b>@BotFather</b> üzerinden 1 dakikada bot açıp tokeni buraya yapıştırın.
                </span>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-300 block mb-1">
                  Telegram Chat ID (Senin Kullanıcı ID'n)
                </label>
                <input
                  type="text"
                  placeholder="Örnek: 123456789"
                  value={telegramForm.chatId}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setTelegramForm((prev) => ({ ...prev, chatId: val }));
                    localStorage.setItem('growthx_tg_chatId', val);
                  }}
                  className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2.5 text-xs text-white font-mono placeholder:text-gray-600 focus:outline-none focus:border-sky-500"
                />
                <span className="text-[11px] text-gray-500 mt-1 block">
                  Kişisel Chat ID'nizi öğrenmek için Telegram'da <b>@userinfobot</b> botuna /start yazın ve gelen numarayı buraya yapıştırın.
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#1e2230]">
                <button
                  type="button"
                  onClick={handleTestTelegram}
                  disabled={testingTelegram || !telegramForm.botToken || !telegramForm.chatId}
                  className="px-3.5 py-2 bg-[#1e2230] hover:bg-[#282d40] text-sky-300 font-semibold rounded-xl text-xs transition border border-sky-500/30 flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testingTelegram ? 'Gönderiliyor...' : 'Test Bildirimi Gönder'}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTelegramModal(false)}
                    className="px-3.5 py-2 rounded-xl text-xs text-gray-400 hover:text-white bg-[#1e2030] transition"
                  >
                    Kapat
                  </button>
                  <button
                    type="submit"
                    disabled={savingTelegram}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 transition disabled:opacity-50 shadow-md shadow-sky-600/20"
                  >
                    {savingTelegram ? 'Kaydediliyor...' : 'Ayarları Kaydet'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

