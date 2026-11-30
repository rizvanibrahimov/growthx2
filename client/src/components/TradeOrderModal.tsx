import React, { useState } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { X, Zap, TrendingUp, TrendingDown, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';

interface TradeOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableBalance: number;
  onSuccess: () => void;
}

const POPULAR_COINS = ['SOL', 'BTC', 'ETH', 'BNB', 'DOGE', 'XRP', 'PEPE', 'SUI'];

export const TradeOrderModal: React.FC<TradeOrderModalProps> = ({
  isOpen,
  onClose,
  availableBalance,
  onSuccess,
}) => {
  const [symbol, setSymbol] = useState('SOLUSDT');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [margin, setMargin] = useState('20');
  const [entryPrice, setEntryPrice] = useState('');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [tpDollar, setTpDollar] = useState('10');
  const [slDollar, setSlDollar] = useState('2');
  const [submitting, setSubmitting] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);

  const activeSymbol = normalizeSymbol(symbol);
  const { prices, fetchPriceOnce } = useBinancePrices([activeSymbol]);
  const currentMarkPrice = prices[activeSymbol];

  const leverage = 10; // Fixed 10x by challenge rule
  const ep = parseFloat(entryPrice) || 0;
  const m = parseFloat(margin) || 0;
  const notional = m * leverage;

  const formatCalcPrice = (price: number, basePrice: number): string => {
    if (!price || price <= 0 || !isFinite(price)) return '';
    let decimals = 2;
    if (basePrice < 0.001) decimals = 8;
    else if (basePrice < 1) decimals = 6;
    else if (basePrice < 100) decimals = 4;
    else decimals = 2;
    return parseFloat(price.toFixed(decimals)).toString();
  };

  const updateTpFromDollar = (dStr: string, currentEp = ep, currentM = m, currentDir = direction) => {
    setTpDollar(dStr);
    const dVal = parseFloat(dStr);
    if (!isNaN(dVal) && dVal > 0 && currentEp > 0 && currentM > 0) {
      const calcPrice = currentDir === 'LONG'
        ? currentEp * (1 + dVal / (currentM * leverage))
        : currentEp * (1 - dVal / (currentM * leverage));
      if (calcPrice > 0) setTp(formatCalcPrice(calcPrice, currentEp));
    } else if (!dStr.trim()) {
      setTp('');
    }
  };

  const updateTpFromPrice = (pStr: string, currentEp = ep, currentM = m, currentDir = direction) => {
    setTp(pStr);
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && currentEp > 0 && currentM > 0) {
      const pnl = currentDir === 'LONG'
        ? currentM * leverage * ((pVal / currentEp) - 1)
        : currentM * leverage * (1 - (pVal / currentEp));
      setTpDollar(pnl > 0 ? parseFloat(pnl.toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setTpDollar('');
    }
  };

  const updateSlFromDollar = (dStr: string, currentEp = ep, currentM = m, currentDir = direction) => {
    setSlDollar(dStr);
    const dVal = Math.abs(parseFloat(dStr));
    if (!isNaN(dVal) && dVal > 0 && currentEp > 0 && currentM > 0) {
      const calcPrice = currentDir === 'LONG'
        ? currentEp * (1 - dVal / (currentM * leverage))
        : currentEp * (1 + dVal / (currentM * leverage));
      if (calcPrice > 0) setSl(formatCalcPrice(calcPrice, currentEp));
    } else if (!dStr.trim()) {
      setSl('');
    }
  };

  const updateSlFromPrice = (pStr: string, currentEp = ep, currentM = m, currentDir = direction) => {
    setSl(pStr);
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && currentEp > 0 && currentM > 0) {
      const pnl = currentDir === 'LONG'
        ? currentM * leverage * ((pVal / currentEp) - 1)
        : currentM * leverage * (1 - (pVal / currentEp));
      setSlDollar(pnl < 0 ? parseFloat(Math.abs(pnl).toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setSlDollar('');
    }
  };

  const handleDirectionChange = (newDir: 'LONG' | 'SHORT') => {
    setDirection(newDir);
    if (tpDollar) updateTpFromDollar(tpDollar, ep, m, newDir);
    if (slDollar) updateSlFromDollar(slDollar, ep, m, newDir);
  };

  const handleEntryPriceChange = (newEpStr: string) => {
    setEntryPrice(newEpStr);
    const newEp = parseFloat(newEpStr) || 0;
    if (tpDollar) updateTpFromDollar(tpDollar, newEp, m, direction);
    if (slDollar) updateSlFromDollar(slDollar, newEp, m, direction);
  };

  const handleMarginChange = (newMStr: string) => {
    setMargin(newMStr);
    const newM = parseFloat(newMStr) || 0;
    if (tpDollar) updateTpFromDollar(tpDollar, ep, newM, direction);
    if (slDollar) updateSlFromDollar(slDollar, ep, newM, direction);
  };

  const handleFetchCurrentPrice = async () => {
    setFetchingPrice(true);
    try {
      const p = await fetchPriceOnce(activeSymbol);
      if (p) {
        handleEntryPriceChange(p.toString());
        toast.success(`${activeSymbol} mark price: $${p}`);
      } else {
        toast.error('Could not fetch price, please enter manually');
      }
    } finally {
      setFetchingPrice(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ep || ep <= 0) {
      toast.error('Please enter a valid entry price');
      return;
    }
    if (!m || m <= 0) {
      toast.error('Please enter a valid margin');
      return;
    }
    if (m > 20) {
      toast.error('Margin exceeds $20.00 maximum challenge limit');
      return;
    }
    if (m > availableBalance) {
      toast.error(`Insufficient balance. Available: $${availableBalance.toFixed(2)}`);
      return;
    }
    if (!tp || parseFloat(tp) <= 0) {
      toast.error('Take-Profit price is mandatory');
      return;
    }
    if (!sl || parseFloat(sl) <= 0) {
      toast.error('Stop-Loss price is mandatory');
      return;
    }

    setSubmitting(true);
    try {
      const res = await API.post('/user/order-requests', {
        symbol: activeSymbol,
        direction,
        margin: m,
        entryPrice: ep,
        tp: parseFloat(tp),
        sl: parseFloat(sl),
      });

      if (res.data.success) {
        toast.success('Challenge trade order submitted successfully!');
        onSuccess();
        onClose();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to submit order');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-[#12141c] border border-[#232738] rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl relative my-6">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#1e2230] transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-[#1e2230]">
          <div className="p-2 rounded-xl bg-gradient-to-br from-blue-500/20 to-emerald-500/10 text-blue-400 border border-blue-500/30">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              Submit Trade Order
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                10x Leverage
              </span>
            </h2>
            <p className="text-xs text-gray-400">
              Risk Management Validated • Fixed 10x • Max $20 Margin
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* DIRECTION TOGGLE */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 mb-1.5">Trade Direction</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDirectionChange('LONG')}
                className={`py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 transition ${
                  direction === 'LONG'
                    ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/30'
                    : 'bg-[#181a24] text-gray-400 border border-[#252a3b] hover:border-emerald-500/50'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                LONG (Buy)
              </button>
              <button
                type="button"
                onClick={() => handleDirectionChange('SHORT')}
                className={`py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 transition ${
                  direction === 'SHORT'
                    ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                    : 'bg-[#181a24] text-gray-400 border border-[#252a3b] hover:border-rose-500/50'
                }`}
              >
                <TrendingDown className="w-4 h-4" />
                SHORT (Sell)
              </button>
            </div>
          </div>

          {/* SYMBOL */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-300">Crypto Pair</label>
              {currentMarkPrice ? (
                <span className="text-[11px] font-mono text-emerald-400">
                  Mark: ${currentMarkPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                </span>
              ) : null}
            </div>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="SOLUSDT, BTCUSDT..."
              required
              className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2 text-white font-mono uppercase focus:outline-none focus:border-blue-500 text-xs"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {POPULAR_COINS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSymbol(`${c}USDT`)}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border transition ${
                    symbol.startsWith(c)
                      ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                      : 'bg-[#181a24] text-gray-400 border-[#252a3b] hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* ENTRY PRICE WITH LIVE FETCH */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-300">Entry Price ($)</label>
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
              placeholder="e.g. 195.50"
              required
              className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2 text-white font-mono focus:outline-none focus:border-blue-500 text-xs"
            />
          </div>

          {/* MARGIN & FIXED LEVERAGE */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-300">Margin ($)</label>
                <span className="text-[10px] text-gray-400">Max $20.00</span>
              </div>
              <input
                type="number"
                step="any"
                max="20"
                value={margin}
                onChange={(e) => handleMarginChange(e.target.value)}
                placeholder="20.00"
                required
                className="w-full bg-[#181a24] border border-[#252a3b] rounded-xl px-3.5 py-2 text-white font-mono focus:outline-none focus:border-blue-500 text-xs"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-300">Leverage</label>
                <span className="text-[10px] text-amber-400 font-bold">Fixed Rule</span>
              </div>
              <div className="w-full bg-[#141620] border border-[#252a3b] rounded-xl px-3.5 py-2 text-amber-400 font-mono font-bold text-xs flex items-center justify-between">
                <span>10x Leverage</span>
                <span className="text-gray-400 text-[10px]">Pos: ${notional.toFixed(0)}</span>
              </div>
            </div>
          </div>

          {/* TP & SL DUAL CALCULATORS */}
          <div className="space-y-2.5 pt-1">
            {/* TAKE PROFIT */}
            <div className="bg-[#141724] border border-emerald-500/30 rounded-xl p-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Take Profit (TP)
                </label>
                <div className="flex items-center gap-1">
                  {[5, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => updateTpFromDollar(amt.toString())}
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded transition ${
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
                  <label className="text-[10px] text-gray-400 block mb-0.5">Target Profit ($)</label>
                  <input
                    type="number"
                    step="any"
                    value={tpDollar}
                    onChange={(e) => updateTpFromDollar(e.target.value)}
                    placeholder="10.00"
                    className="w-full bg-[#181a24] border border-[#252a3b] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 block mb-0.5">TP Trigger Price</label>
                  <input
                    type="number"
                    step="any"
                    value={tp}
                    onChange={(e) => updateTpFromPrice(e.target.value)}
                    placeholder="TP Price"
                    className="w-full bg-[#181a24] border border-[#252a3b] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* STOP LOSS */}
            <div className="bg-[#141724] border border-rose-500/30 rounded-xl p-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-rose-400 flex items-center gap-1">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Stop Loss (SL)
                </label>
                <div className="flex items-center gap-1">
                  <span className="text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded font-mono font-bold">
                    Exact -$2.00 Rule
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-gray-400 block mb-0.5">Max Loss ($)</label>
                  <input
                    type="number"
                    step="any"
                    value={slDollar}
                    onChange={(e) => updateSlFromDollar(e.target.value)}
                    placeholder="2.00"
                    className="w-full bg-[#181a24] border border-[#252a3b] focus:border-rose-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 block mb-0.5">SL Trigger Price</label>
                  <input
                    type="number"
                    step="any"
                    value={sl}
                    onChange={(e) => updateSlFromPrice(e.target.value)}
                    placeholder="SL Price"
                    className="w-full bg-[#181a24] border border-[#252a3b] focus:border-rose-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SUMMARY BOX */}
          <div className="bg-[#0e1017] border border-[#1e2230] rounded-xl p-2.5 flex items-center justify-between text-[11px] font-mono">
            <span className="text-gray-400">Position Size: <b className="text-white">${notional.toFixed(2)}</b></span>
            <span className="text-emerald-400">Target: <b>+$10.00</b></span>
            <span className="text-rose-400">Risk: <b>-$2.00</b></span>
          </div>

          {/* ACTIONS */}
          <div className="flex gap-2 pt-2">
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
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-emerald-500 text-white font-bold hover:brightness-110 shadow-lg shadow-blue-600/25 transition disabled:opacity-50"
            >
              {submitting ? 'Transmitting...' : 'Confirm & Transmit Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
