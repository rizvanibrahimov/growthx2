import React, { useState, useEffect } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { X, Zap, TrendingUp, TrendingDown, RefreshCw, SlidersHorizontal, Search } from 'lucide-react';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';

interface TradeOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableBalance: number;
  onSuccess: () => void;
}

const POPULAR_COINS = [
  { sym: 'BTC', name: 'Bitcoin' },
  { sym: 'ETH', name: 'Ethereum' },
  { sym: 'SOL', name: 'Solana' },
  { sym: 'BNB', name: 'BNB' },
  { sym: 'AVAX', name: 'Avalanche' },
  { sym: 'DOGE', name: 'Dogecoin' },
  { sym: 'XRP', name: 'Ripple' },
  { sym: 'LINK', name: 'Chainlink' },
  { sym: 'NEAR', name: 'Near' },
  { sym: 'PEPE', name: 'Pepe' },
  { sym: 'SUI', name: 'Sui' },
];

const LEVERAGE_PRESETS = [1, 2, 5, 10, 15, 20];

export const TradeOrderModal: React.FC<TradeOrderModalProps> = ({
  isOpen,
  onClose,
  availableBalance,
  onSuccess,
}) => {
  const [symbol, setSymbol] = useState('SOLUSDT');
  const [leverage, setLeverage] = useState(10); // Manual selectable up to 20x
  const [margin, setMargin] = useState(() => (availableBalance > 0 ? (availableBalance * 0.05).toFixed(2) : '2.50'));
  const [entryPrice, setEntryPrice] = useState('');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  
  // Optional TP / SL (Default OFF)
  const [enableTpSl, setEnableTpSl] = useState(false);
  const [tpPrice, setTpPrice] = useState('');
  const [slPrice, setSlPrice] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);

  const activeSymbol = normalizeSymbol(symbol);
  const { prices, fetchPriceOnce } = useBinancePrices([activeSymbol]);
  const currentMarkPrice = prices[activeSymbol];

  const m = parseFloat(margin) || (availableBalance > 0 ? availableBalance * 0.05 : 2.5);
  const notional = m * leverage;

  // Auto-set margin and fetch price when modal opens or symbol changes
  useEffect(() => {
    if (isOpen) {
      if (availableBalance > 0 && (!margin || parseFloat(margin) > availableBalance * 0.20)) {
        setMargin((availableBalance * 0.05).toFixed(2));
      }
      if (activeSymbol && activeSymbol.length >= 5) {
        setFetchingPrice(true);
        fetchPriceOnce(activeSymbol)
          .then((p) => {
            if (p) setEntryPrice(p.toString());
          })
          .finally(() => setFetchingPrice(false));
      }
    }
  }, [isOpen, activeSymbol, availableBalance]);

  // Handle typing any custom coin name
  const handleSymbolInputChange = (rawInput: string) => {
    const clean = rawInput.toUpperCase().trim();
    setSymbol(clean);
    const norm = normalizeSymbol(clean);
    if (norm.length >= 5) {
      setFetchingPrice(true);
      fetchPriceOnce(norm)
        .then((p) => {
          if (p) setEntryPrice(p.toString());
        })
        .finally(() => setFetchingPrice(false));
    }
  };

  const handleCoinSelect = (coinSymbol: string) => {
    const newSym = `${coinSymbol}USDT`;
    setSymbol(newSym);
    setFetchingPrice(true);
    fetchPriceOnce(newSym)
      .then((p) => {
        if (p) setEntryPrice(p.toString());
      })
      .finally(() => setFetchingPrice(false));
  };

  const handleExecute = async (chosenDirection: 'LONG' | 'SHORT') => {
    let priceToUse = orderType === 'MARKET' ? (currentMarkPrice || parseFloat(entryPrice) || 0) : (parseFloat(entryPrice) || 0);

    if (!priceToUse || priceToUse <= 0) {
      setFetchingPrice(true);
      priceToUse = (await fetchPriceOnce(activeSymbol)) || 0;
      setFetchingPrice(false);
    }

    if (!priceToUse || priceToUse <= 0) {
      toast.error(`Could not fetch live price for ${activeSymbol}. Please enter entry price manually.`);
      return;
    }

    if (!m || m <= 0) {
      toast.error('Margin must be greater than $0');
      return;
    }
    if (m * leverage < 5) {
      toast.error('Minimum position size (Margin x Leverage) must be at least $5.00');
      return;
    }
    const maxAccountMargin = Number((availableBalance * 0.20).toFixed(2));
    if (m > maxAccountMargin) {
      toast.error(`Maximum margin per order cannot exceed 20% of your balance ($${maxAccountMargin.toFixed(2)} max)`);
      return;
    }
    if (m > availableBalance) {
      toast.error(`Insufficient balance. Available: $${availableBalance.toFixed(2)}`);
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, any> = {
        symbol: activeSymbol,
        direction: chosenDirection,
        leverage,
        margin: m,
        entryPrice: priceToUse,
      };

      if (enableTpSl) {
        if (tpPrice && parseFloat(tpPrice) > 0) payload.tp = parseFloat(tpPrice);
        if (slPrice && parseFloat(slPrice) > 0) payload.sl = parseFloat(slPrice);
      }

      const res = await API.post('/user/order-requests', payload);

      if (res.data.success) {
        toast.success(`${leverage}x ${chosenDirection} order placed successfully!`, { duration: 4000 });
        onSuccess();
        onClose();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'İşlem açılamadı');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md overflow-hidden animate-in fade-in duration-150">
      <div className="bg-[#181a20] border-t sm:border border-[#2b313a] rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[92vh] sm:max-h-[88vh] flex flex-col shadow-2xl relative text-gray-200 overflow-hidden">
        
        {/* MOBILE DRAG HANDLE */}
        <div className="w-12 h-1 bg-gray-600/60 rounded-full mx-auto mt-2.5 mb-1 shrink-0 sm:hidden"></div>

        {/* HEADER (STICKY TOP) */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2b313a] shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-[#F0B90B] flex items-center justify-center text-black font-extrabold text-xs shadow-sm">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-white tracking-wide">{activeSymbol}</span>
                <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30 font-mono">
                  {leverage}x Isolated
                </span>
              </div>
              <div className="text-[11px] text-gray-400 flex items-center gap-1 font-mono">
                <span>Mark:</span>
                <span className="text-white font-bold">
                  {currentMarkPrice ? `$${currentMarkPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : '...'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFetchingPrice(true);
                    fetchPriceOnce(activeSymbol).then(p => {
                      if (p) setEntryPrice(p.toString());
                    }).finally(() => setFetchingPrice(false));
                  }}
                  className="text-gray-400 hover:text-white p-0.5"
                  title="Refresh Mark Price"
                >
                  <RefreshCw className={`w-2.5 h-2.5 ${fetchingPrice ? 'animate-spin text-[#F0B90B]' : ''}`} />
                </button>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#2b313a] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CUSTOM COIN INPUT BAR + FAST CHIPS */}
        <div className="px-4 pt-2.5 pb-2 bg-[#14161c] border-b border-[#2b313a] shrink-0">
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-semibold text-gray-300 flex items-center gap-1">
              <Search className="w-3 h-3 text-[#F0B90B]" />
              <span>Kripto Parite Arama</span>
            </label>
            {currentMarkPrice ? (
              <span className="text-[11px] font-mono font-bold text-emerald-400">
                Canlı: ${currentMarkPrice.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
              </span>
            ) : null}
          </div>

          <div className="relative">
            <input
              type="text"
              value={symbol}
              onChange={(e) => handleSymbolInputChange(e.target.value)}
              placeholder="İstediğiniz pariteyi yazın: BTC, SOL, AVAX, NEAR, LINK..."
              className="w-full bg-[#181a20] border border-[#2b313a] rounded-xl px-3.5 py-1.5 text-white font-mono uppercase font-bold focus:outline-none focus:border-[#F0B90B] text-xs"
            />
            {fetchingPrice && (
              <div className="absolute right-3 top-2">
                <RefreshCw className="w-3.5 h-3.5 text-[#F0B90B] animate-spin" />
              </div>
            )}
          </div>

          {/* Quick Coin Chips */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth mt-1.5 py-0.5">
            {POPULAR_COINS.map((c) => {
              const isSelected = activeSymbol.startsWith(c.sym);
              return (
                <button
                  key={c.sym}
                  type="button"
                  onClick={() => handleCoinSelect(c.sym)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold font-mono whitespace-nowrap transition border shrink-0 ${
                    isSelected
                      ? 'bg-[#F0B90B]/20 text-[#F0B90B] border-[#F0B90B]'
                      : 'bg-[#20252e] text-gray-400 border-[#2b313a] hover:text-white'
                  }`}
                >
                  {c.sym}
                </button>
              );
            })}
          </div>
        </div>

        {/* SCROLLABLE MODAL BODY */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
          
          {/* LEVERAGE SELECTOR (MANUAL 1x - 20x) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-semibold text-gray-400 flex items-center gap-1">
                <SlidersHorizontal className="w-3 h-3 text-[#F0B90B]" />
                Leverage ({leverage}x)
              </label>
              <span className="text-[10px] text-[#F0B90B] font-bold font-mono">Maksimum 20x</span>
            </div>

            <div className="grid grid-cols-6 gap-1">
              {LEVERAGE_PRESETS.map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => setLeverage(x)}
                  className={`py-1 rounded-lg text-[10px] font-bold font-mono transition border ${
                    leverage === x
                      ? 'bg-[#F0B90B] text-black font-extrabold border-[#F0B90B]'
                      : 'bg-[#20252e] text-gray-300 border-[#2b313a] hover:text-white'
                  }`}
                >
                  {x}x
                </button>
              ))}
            </div>

            <input
              type="range"
              min="1"
              max="20"
              value={leverage}
              onChange={(e) => setLeverage(parseInt(e.target.value) || 1)}
              className="w-full mt-2 accent-[#F0B90B] h-1.5 bg-[#20252e] rounded-lg cursor-pointer"
            />
          </div>

          {/* ORDER TYPE TOGGLE */}
          <div className="grid grid-cols-2 gap-1 bg-[#121418] p-1 rounded-xl border border-[#2b313a]">
            <button
              type="button"
              onClick={() => setOrderType('MARKET')}
              className={`py-1 rounded-lg text-xs font-bold transition ${
                orderType === 'MARKET'
                  ? 'bg-[#2b313a] text-white shadow'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Piyasa (Anlık)
            </button>
            <button
              type="button"
              onClick={() => setOrderType('LIMIT')}
              className={`py-1 rounded-lg text-xs font-bold transition ${
                orderType === 'LIMIT'
                  ? 'bg-[#2b313a] text-white shadow'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Limit Fiyat
            </button>
          </div>

          {/* LIMIT PRICE INPUT */}
          {orderType === 'LIMIT' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-gray-400">Emir Fiyatı (USDT)</label>
                <button
                  type="button"
                  onClick={() => currentMarkPrice && setEntryPrice(currentMarkPrice.toString())}
                  className="text-[10px] text-[#F0B90B] hover:underline"
                >
                  Güncel Fiyatı Kullan
                </button>
              </div>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder={currentMarkPrice ? currentMarkPrice.toString() : '0.00'}
                className="w-full bg-[#121418] border border-[#2b313a] rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-[#F0B90B]"
              />
            </div>
          )}

          {/* MARGIN INPUT + PRESETS */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-semibold text-gray-400">Margin Amount (Max 20% of Balance)</label>
              <span className="text-[10px] text-gray-400 font-mono">
                Balance: <strong className="text-white">${availableBalance.toFixed(2)}</strong>
              </span>
            </div>

            <div className="relative">
              <input
                type="number"
                step="any"
                max={(availableBalance * 0.20).toFixed(2)}
                value={margin}
                onChange={(e) => setMargin(e.target.value)}
                placeholder={(availableBalance * 0.05).toFixed(2)}
                className="w-full bg-[#121418] border border-[#2b313a] rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-[#F0B90B]"
              />
              <span className="absolute right-3 top-2 text-xs text-gray-500 font-bold font-mono">
                USDT
              </span>
            </div>

            {/* PRESET CHIPS (%5, %10, %15, %20 Max) */}
            <div className="grid grid-cols-4 gap-1.5 mt-1.5">
              {[
                { label: '5%', val: (availableBalance * 0.05).toFixed(2) },
                { label: '10%', val: (availableBalance * 0.10).toFixed(2) },
                { label: '15%', val: (availableBalance * 0.15).toFixed(2) },
                { label: '20% (Max)', val: (availableBalance * 0.20).toFixed(2) },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setMargin(chip.val)}
                  className={`py-1 rounded-lg text-[10px] font-bold font-mono transition border ${
                    margin === chip.val
                      ? 'bg-[#F0B90B]/20 text-[#F0B90B] border-[#F0B90B]/50'
                      : 'bg-[#20252e] text-gray-400 border-[#2b313a] hover:text-white'
                  }`}
                >
                  {chip.label} (${chip.val})
                </button>
              ))}
            </div>
          </div>

          {/* NOTIONAL / POSITION SUMMARY */}
          <div className="bg-[#121418] border border-[#2b313a] rounded-xl p-2.5 text-[11px] font-mono flex items-center justify-between">
            <span className="text-gray-400">Total Position Notional:</span>
            <span className="text-white font-bold">${notional.toFixed(2)} USDT ({leverage}x)</span>
          </div>

          {/* OPTIONAL TP / SL SECTION (DEFAULT OFF) */}
          <div className="border border-[#2b313a] rounded-xl p-2.5 bg-[#14161c]">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-gray-300 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableTpSl}
                  onChange={(e) => setEnableTpSl(e.target.checked)}
                  className="rounded border-[#2b313a] accent-[#F0B90B]"
                />
                <span>Take Profit (TP) / Stop Loss (SL) Ayarla</span>
              </label>
              <span className="text-[10px] text-gray-500 font-mono">Opsiyonel</span>
            </div>

            {enableTpSl && (
              <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2 border-t border-[#2b313a]/50">
                <div>
                  <label className="text-[10px] text-emerald-400 block mb-1">Take Profit (TP) Fiyatı</label>
                  <input
                    type="number"
                    step="any"
                    value={tpPrice}
                    onChange={(e) => setTpPrice(e.target.value)}
                    placeholder="Opsiyonel TP"
                    className="w-full bg-[#121418] border border-[#2b313a] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-rose-400 block mb-1">Stop Loss (SL) Fiyatı</label>
                  <input
                    type="number"
                    step="any"
                    value={slPrice}
                    onChange={(e) => setSlPrice(e.target.value)}
                    placeholder="Opsiyonel SL"
                    className="w-full bg-[#121418] border border-[#2b313a] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM FIXED ACTION BUTTONS (ALWAYS VISIBLE) */}
        <div className="p-3 sm:p-4 bg-[#14161c] border-t border-[#2b313a] shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleExecute('LONG')}
              className="w-full bg-[#0ECB81] hover:brightness-110 active:scale-95 text-black font-extrabold py-3 px-2 rounded-xl transition shadow-lg shadow-[#0ECB81]/20 flex flex-col items-center justify-center disabled:opacity-50"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm">
                <TrendingUp className="w-4 h-4 stroke-[3]" />
                <span>Yükseliş / Long</span>
              </div>
              <span className="text-[10px] font-medium opacity-80">{leverage}x Leverage</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleExecute('SHORT')}
              className="w-full bg-[#F6465D] hover:brightness-110 active:scale-95 text-white font-extrabold py-3 px-2 rounded-xl transition shadow-lg shadow-[#F6465D]/20 flex flex-col items-center justify-center disabled:opacity-50"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm">
                <TrendingDown className="w-4 h-4 stroke-[3]" />
                <span>Düşüş / Short</span>
              </div>
              <span className="text-[10px] font-medium opacity-80">{leverage}x Leverage</span>
            </button>
          </div>

          <div className="text-center text-[10px] text-gray-500 mt-2 font-mono">
            ⚡ Anlık Yüksek Hızlı Market Order
          </div>
        </div>

      </div>
    </div>
  );
};
