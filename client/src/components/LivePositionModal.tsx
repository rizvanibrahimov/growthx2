import React, { useState, useEffect } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { X, Zap, TrendingUp, TrendingDown, DollarSign, Activity } from 'lucide-react';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';

interface LivePositionModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  userName?: string;
  onSuccess: () => void;
}

const POPULAR_COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'DOGE', 'XRP', 'PEPE', 'SUI', 'AVAX', 'LINK'];
const LEVERAGE_PRESETS = [5, 10, 20, 50, 75, 100, 125];

export const LivePositionModal: React.FC<LivePositionModalProps> = ({
  isOpen,
  onClose,
  userId,
  userName,
  onSuccess,
}) => {
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [side, setSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [entryPrice, setEntryPrice] = useState('');
  const [leverage, setLeverage] = useState('20');
  const [margin, setMargin] = useState('100');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [tpDollar, setTpDollar] = useState('');
  const [slDollar, setSlDollar] = useState('');
  const notes = '';
  const [submitting, setSubmitting] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);

  const activeSymbol = normalizeSymbol(symbol);
  const { prices, fetchPriceOnce } = useBinancePrices([activeSymbol]);
  const currentMarkPrice = prices[activeSymbol];

  const handlePickCoin = (coin: string) => {
    const s = `${coin}USDT`;
    setSymbol(s);
  };

  // Helper to format calculated price nicely according to asset value
  const formatCalcPrice = (price: number, basePrice: number): string => {
    if (!price || price <= 0 || !isFinite(price)) return '';
    let decimals = 2;
    if (basePrice < 0.001) decimals = 8;
    else if (basePrice < 1) decimals = 6;
    else if (basePrice < 100) decimals = 4;
    else decimals = 2;
    return parseFloat(price.toFixed(decimals)).toString();
  };

  // Calculations for preview
  const ep = parseFloat(entryPrice) || 0;
  const m = parseFloat(margin) || 0;
  const l = Math.max(1, Math.min(125, parseInt(leverage) || 1));
  const volume = m * l;
  const estLiq = ep > 0 && l > 0
    ? side === 'LONG'
      ? ep * (1 - 0.95 / l)
      : ep * (1 + 0.95 / l)
    : 0;

  // Binance-style dual recalculators:
  const updateTpFromDollar = (dStr: string, currentEp = ep, currentM = m, currentL = l, currentSide = side) => {
    setTpDollar(dStr);
    const dVal = parseFloat(dStr);
    if (!isNaN(dVal) && dVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const calcPrice = currentSide === 'LONG'
        ? currentEp * (1 + dVal / (currentM * currentL))
        : currentEp * (1 - dVal / (currentM * currentL));
      if (calcPrice > 0) {
        setTp(formatCalcPrice(calcPrice, currentEp));
      }
    } else if (!dStr.trim()) {
      setTp('');
    }
  };

  const updateTpFromPrice = (pStr: string, currentEp = ep, currentM = m, currentL = l, currentSide = side) => {
    setTp(pStr);
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const pnl = currentSide === 'LONG'
        ? currentM * currentL * ((pVal / currentEp) - 1)
        : currentM * currentL * (1 - (pVal / currentEp));
      setTpDollar(pnl > 0 ? parseFloat(pnl.toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setTpDollar('');
    }
  };

  const updateSlFromDollar = (dStr: string, currentEp = ep, currentM = m, currentL = l, currentSide = side) => {
    setSlDollar(dStr);
    const dVal = Math.abs(parseFloat(dStr));
    if (!isNaN(dVal) && dVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const calcPrice = currentSide === 'LONG'
        ? currentEp * (1 - dVal / (currentM * currentL))
        : currentEp * (1 + dVal / (currentM * currentL));
      if (calcPrice > 0) {
        setSl(formatCalcPrice(calcPrice, currentEp));
      }
    } else if (!dStr.trim()) {
      setSl('');
    }
  };

  const updateSlFromPrice = (pStr: string, currentEp = ep, currentM = m, currentL = l, currentSide = side) => {
    setSl(pStr);
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const pnl = currentSide === 'LONG'
        ? currentM * currentL * ((pVal / currentEp) - 1)
        : currentM * currentL * (1 - (pVal / currentEp));
      setSlDollar(pnl < 0 ? parseFloat(Math.abs(pnl).toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setSlDollar('');
    }
  };

  const handleSideChange = (newSide: 'LONG' | 'SHORT') => {
    setSide(newSide);
    if (tpDollar) updateTpFromDollar(tpDollar, ep, m, l, newSide);
    if (slDollar) updateSlFromDollar(slDollar, ep, m, l, newSide);
  };

  const handleEntryPriceChange = (newEpStr: string) => {
    setEntryPrice(newEpStr);
    const newEp = parseFloat(newEpStr) || 0;
    if (tpDollar) updateTpFromDollar(tpDollar, newEp, m, l, side);
    if (slDollar) updateSlFromDollar(slDollar, newEp, m, l, side);
  };

  const handleMarginChange = (newMStr: string) => {
    setMargin(newMStr);
    const newM = parseFloat(newMStr) || 0;
    if (tpDollar) updateTpFromDollar(tpDollar, ep, newM, l, side);
    if (slDollar) updateSlFromDollar(slDollar, ep, newM, l, side);
  };

  const handleLeverageChange = (newLStr: string) => {
    setLeverage(newLStr);
    const newL = Math.max(1, Math.min(125, parseInt(newLStr) || 1));
    if (tpDollar) updateTpFromDollar(tpDollar, ep, m, newL, side);
    if (slDollar) updateSlFromDollar(slDollar, ep, m, newL, side);
  };

  const handleFetchCurrentPrice = async () => {
    setFetchingPrice(true);
    try {
      const p = await fetchPriceOnce(activeSymbol);
      if (p) {
        handleEntryPriceChange(p.toString());
        toast.success(`${activeSymbol} live price loaded: $${p}`);
      } else {
        toast.error('Unable to fetch price, please enter manually');
      }
    } finally {
      setFetchingPrice(false);
    }
  };

  const tpVal = parseFloat(tp) || 0;
  const slVal = parseFloat(sl) || 0;

  const tpPnl = tpVal > 0 && ep > 0 && m > 0
    ? side === 'LONG'
      ? m * l * ((tpVal / ep) - 1)
      : m * l * (1 - (tpVal / ep))
    : null;

  const slPnl = slVal > 0 && ep > 0 && m > 0
    ? side === 'LONG'
      ? m * l * ((slVal / ep) - 1)
      : m * l * (1 - (slVal / ep))
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ep || ep <= 0) {
      toast.error('Please enter a valid entry price');
      return;
    }
    if (!m || m <= 0) {
      toast.error('Please enter the margin (USDT) amount');
      return;
    }

    setSubmitting(true);
    try {
      await API.post('/admin/live-positions', {
        userId,
        symbol: activeSymbol,
        side,
        entryPrice: ep,
        leverage: l,
        margin: m,
        tp: tpVal > 0 ? tpVal : null,
        sl: slVal > 0 ? slVal : null,
        notes: notes || null,
      });

      toast.success(`Live position opened for ${userName || 'Investor'}!`);
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to open live position');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-[#12141c] border border-[#232738] rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#1e2230] transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-5 pb-3 border-b border-[#1e2230]">
          <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 text-emerald-400 border border-emerald-500/30">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              Open Live Position
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                Binance Live
              </span>
            </h2>
            <p className="text-xs text-gray-400">
              Investor: <span className="text-white font-medium">{userName || userId}</span>
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {/* Side Toggle: LONG vs SHORT */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1.5">Trade Direction</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSideChange('LONG')}
                className={`py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 transition ${
                  side === 'LONG'
                    ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/30'
                    : 'bg-[#181a24] text-gray-400 border border-[#252a3b] hover:border-emerald-500/50'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                LONG (Buy)
              </button>
              <button
                type="button"
                onClick={() => handleSideChange('SHORT')}
                className={`py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 transition ${
                  side === 'SHORT'
                    ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                    : 'bg-[#181a24] text-gray-400 border border-[#252a3b] hover:border-rose-500/50'
                }`}
              >
                <TrendingDown className="w-4 h-4" />
                SHORT (Sell)
              </button>
            </div>
          </div>

          {/* Symbol */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-gray-300">Symbol</label>
              {currentMarkPrice ? (
                <span className="text-[11px] font-mono text-emerald-400">
                  Mark: ${currentMarkPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                </span>
              ) : (
                <span className="text-[10px] text-amber-400 font-mono">
                  {symbol.length >= 3 ? 'Enter a valid Binance pair' : ''}
                </span>
              )}
            </div>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="BTCUSDT, ETHUSDT..."
              required
              className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2.5 text-white font-mono uppercase focus:outline-none focus:border-emerald-500"
            />
            {/* Quick Coin Chips */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {POPULAR_COINS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => handlePickCoin(c)}
                  className={`text-[10px] font-bold px-2 py-1 rounded-lg border transition ${
                    symbol.startsWith(c)
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                      : 'bg-[#181a24] text-gray-400 border-[#252a3b] hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Entry Price with Instant Fetch Button */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-gray-300">
                Entry Price ($)
                <span className="text-[10px] font-normal text-gray-500 ml-1">
                  (Custom or historical price supported)
                </span>
              </label>
              <button
                type="button"
                onClick={handleFetchCurrentPrice}
                disabled={fetchingPrice}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-medium flex items-center gap-1 transition"
              >
                <Zap className="w-3.5 h-3.5" />
                {fetchingPrice ? 'Fetching...' : 'Get Live Mark Price'}
              </button>
            </div>
            <input
              type="number"
              step="any"
              value={entryPrice}
              onChange={(e) => handleEntryPriceChange(e.target.value)}
              placeholder="0.00"
              required
              className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2.5 text-white font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Leverage & Margin */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-gray-300">Leverage</label>
                <span className="text-xs font-bold font-mono text-amber-400">{leverage ? `${leverage}x` : '—'}</span>
              </div>
              <input
                type="number"
                min="1"
                max="125"
                value={leverage}
                onChange={(e) => handleLeverageChange(e.target.value)}
                placeholder="20"
                className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2 text-white font-mono focus:outline-none focus:border-emerald-500"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {LEVERAGE_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleLeverageChange(p.toString())}
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition ${
                      parseInt(leverage) === p
                        ? 'bg-amber-400/20 text-amber-400 border-amber-400/50'
                        : 'bg-[#181a24] text-gray-500 border-[#252a3b] hover:text-gray-300'
                    }`}
                  >
                    {p}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">Margin (USDT)</label>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={margin}
                  onChange={(e) => handleMarginChange(e.target.value)}
                  placeholder="100"
                  required
                  className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl pl-3.5 pr-8 py-2 text-white font-mono focus:outline-none focus:border-emerald-500"
                />
                <span className="absolute right-3 top-2.5 text-xs text-gray-500 font-bold">$</span>
              </div>
            </div>
          </div>

          {/* TP & SL (BINANCE-STYLE DUAL PRICE & DOLLAR CALCULATOR) */}
          <div className="space-y-3 pt-1">
            {/* Take Profit (TP) */}
            <div className="bg-[#141724] border border-emerald-500/30 rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Take Profit (TP)
                </label>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-gray-400">Quick PnL:</span>
                  {[5, 10, 20].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => updateTpFromDollar(amt.toString())}
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition ${
                        tpDollar === amt.toString()
                          ? 'bg-emerald-500 text-black font-black'
                          : 'bg-[#1e2336] text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30'
                      }`}
                    >
                      +${amt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-gray-400 block mb-1">Target Profit ($)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      value={tpDollar}
                      onChange={(e) => updateTpFromDollar(e.target.value)}
                      placeholder="e.g. 10.00"
                      className="w-full bg-[#181a24] border border-[#252a3b] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                    />
                    <span className="absolute right-2 top-1.5 text-[10px] font-bold text-emerald-400">USD</span>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 block mb-1">TP Price ($)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      value={tp}
                      onChange={(e) => updateTpFromPrice(e.target.value)}
                      placeholder="e.g. 98500"
                      className="w-full bg-[#181a24] border border-[#252a3b] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                    />
                  </div>
                </div>
              </div>
              {tpVal > 0 && tpPnl !== null && (
                <div className="text-[10px] font-mono text-emerald-400 mt-1.5 flex items-center justify-between">
                  <span>Est. Return: <b>+${tpPnl.toFixed(2)}</b> ({m > 0 ? ((tpPnl / m) * 100).toFixed(1) : 0}% ROE)</span>
                  <span className="text-gray-500">{side === 'LONG' ? '> Entry' : '< Entry'}</span>
                </div>
              )}
            </div>

            {/* Stop Loss (SL) */}
            <div className="bg-[#141724] border border-rose-500/30 rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Stop Loss (SL)
                </label>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-gray-400">Quick Loss:</span>
                  {[1, 2, 5].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => updateSlFromDollar(amt.toString())}
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition ${
                        slDollar === amt.toString()
                          ? 'bg-rose-500 text-white font-black'
                          : 'bg-[#1e2336] text-rose-300 hover:bg-rose-500/20 border border-rose-500/30'
                      }`}
                    >
                      -${amt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-gray-400 block mb-1">Target Loss ($)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      value={slDollar}
                      onChange={(e) => updateSlFromDollar(e.target.value)}
                      placeholder="e.g. 2.00"
                      className="w-full bg-[#181a24] border border-[#252a3b] focus:border-rose-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                    />
                    <span className="absolute right-2 top-1.5 text-[10px] font-bold text-rose-400">USD</span>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 block mb-1">SL Price ($)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      value={sl}
                      onChange={(e) => updateSlFromPrice(e.target.value)}
                      placeholder="e.g. 92000"
                      className="w-full bg-[#181a24] border border-[#252a3b] focus:border-rose-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                    />
                  </div>
                </div>
              </div>
              {slVal > 0 && slPnl !== null && (
                <div className="text-[10px] font-mono text-rose-400 mt-1.5 flex items-center justify-between">
                  <span>Est. Loss: <b>${slPnl.toFixed(2)}</b> ({m > 0 ? ((slPnl / m) * 100).toFixed(1) : 0}% ROE)</span>
                  <span className="text-gray-500">{side === 'LONG' ? '< Entry' : '> Entry'}</span>
                </div>
              )}
            </div>
          </div>

          {/* Live Preview Box */}
          <div className="bg-[#171a26] border border-[#23283a] rounded-xl p-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-gray-400">
              <span>Total Position Size:</span>
              <span className="font-mono font-bold text-white">${volume.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-gray-400">
              <span>Estimated Liq. Price:</span>
              <span className="font-mono font-bold text-amber-400">
                {estLiq > 0 ? `$${estLiq.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : '—'}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-[#252a3b] text-gray-400 font-semibold hover:text-white hover:bg-[#181a24] transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-black font-bold hover:brightness-110 shadow-lg shadow-emerald-500/25 transition disabled:opacity-50"
            >
              {submitting ? 'Opening Position...' : 'Open Position'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
