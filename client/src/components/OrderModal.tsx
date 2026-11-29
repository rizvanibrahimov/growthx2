import React, { useState, useEffect } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { X, TrendingUp, TrendingDown, ShieldAlert, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';

interface OrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  availableBalance: number;
}

export const OrderModal: React.FC<OrderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  availableBalance,
}) => {
  const [symbol, setSymbol] = useState('BTC/USDT');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [margin, setMargin] = useState('10.00');
  const [entryPrice, setEntryPrice] = useState('');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Leverage is strictly fixed at 10x
  const leverage = 10;
  const numMargin = parseFloat(margin) || 0;
  const numEntry = parseFloat(entryPrice) || 0;
  const numSl = parseFloat(sl) || 0;
  const numTp = parseFloat(tp) || 0;

  // Position size in coin units: (margin * leverage) / entryPrice
  const positionSize = numEntry > 0 ? (numMargin * leverage) / numEntry : 0;
  const totalPositionValue = numMargin * leverage;

  // Calculated SL Loss
  const calculatedLoss = numEntry > 0 && numSl > 0 && positionSize > 0
    ? direction === 'LONG'
      ? (numEntry - numSl) * positionSize
      : (numSl - numEntry) * positionSize
    : 0;

  // Calculated TP Profit
  const calculatedProfit = numEntry > 0 && numTp > 0 && positionSize > 0
    ? direction === 'LONG'
      ? (numTp - numEntry) * positionSize
      : (numEntry - numTp) * positionSize
    : 0;

  // Auto-calculate exact SL price for $2.00 loss
  const handleAutoSl = () => {
    if (!numEntry || numEntry <= 0 || !numMargin || numMargin <= 0) {
      toast.error('Please enter Entry Price and Margin first');
      return;
    }
    // loss = 2.00 => priceDelta = (2.00 * entry) / (margin * 10)
    const priceDelta = (2.0 * numEntry) / (numMargin * leverage);
    const targetSl = direction === 'LONG' ? numEntry - priceDelta : numEntry + priceDelta;
    if (targetSl > 0) {
      setSl(targetSl > 10 ? targetSl.toFixed(2) : targetSl.toFixed(4));
    }
  };

  // Auto-calculate exact TP price for $10.00 profit (20% max target)
  const handleAutoTp = () => {
    if (!numEntry || numEntry <= 0 || !numMargin || numMargin <= 0) {
      toast.error('Please enter Entry Price and Margin first');
      return;
    }
    // profit = 10.00 => priceDelta = (10.00 * entry) / (margin * 10)
    const priceDelta = (10.0 * numEntry) / (numMargin * leverage);
    const targetTp = direction === 'LONG' ? numEntry + priceDelta : numEntry - priceDelta;
    if (targetTp > 0) {
      setTp(targetTp > 10 ? targetTp.toFixed(2) : targetTp.toFixed(4));
    }
  };

  // Whenever direction, margin or entry changes, auto-align SL and TP if already set
  useEffect(() => {
    if (numEntry > 0 && numMargin > 0) {
      if (!sl || sl === '0') {
        const delta = (2.0 * numEntry) / (numMargin * leverage);
        const autoSl = direction === 'LONG' ? numEntry - delta : numEntry + delta;
        if (autoSl > 0) setSl(autoSl > 10 ? autoSl.toFixed(2) : autoSl.toFixed(4));
      }
      if (!tp || tp === '0') {
        const delta = (10.0 * numEntry) / (numMargin * leverage);
        const autoTp = direction === 'LONG' ? numEntry + delta : numEntry - delta;
        if (autoTp > 0) setTp(autoTp > 10 ? autoTp.toFixed(2) : autoTp.toFixed(4));
      }
    }
  }, [direction, numMargin, numEntry]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!symbol.trim()) {
      toast.error('Please enter a crypto pair (e.g. BTC/USDT)');
      return;
    }
    if (numMargin <= 0 || numMargin > 20.0) {
      toast.error('Margin must be between $1.00 and $20.00 (Max 40% rule)');
      return;
    }
    if (numMargin > availableBalance) {
      toast.error(`Margin ($${numMargin.toFixed(2)}) exceeds available balance ($${availableBalance.toFixed(2)})`);
      return;
    }
    if (numEntry <= 0) {
      toast.error('Please enter a valid entry price');
      return;
    }
    if (numSl <= 0) {
      toast.error('Stop-Loss (SL) is mandatory');
      return;
    }
    if (Math.abs(calculatedLoss - 2.0) > 0.25) {
      toast.error(`Stop-Loss must equal $2.00 loss (4% rule). Current: $${calculatedLoss.toFixed(2)}`);
      return;
    }
    if (numTp <= 0) {
      toast.error('Take-Profit (TP) is mandatory');
      return;
    }
    if (calculatedProfit <= 0) {
      toast.error('Take-Profit target must produce positive profit');
      return;
    }
    if (calculatedProfit > 10.25) {
      toast.error(`Take-Profit cannot exceed $10.00 (20% max target). Current: $${calculatedProfit.toFixed(2)}`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await API.post('/user/order-requests', {
        symbol: symbol.trim(),
        direction,
        margin: numMargin,
        entryPrice: numEntry,
        tp: numTp,
        sl: numSl,
      });

      if (res.data.success) {
        toast.success('Order submitted! Awaiting risk management approval.');
        onSuccess();
        onClose();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to submit order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-lg bg-[#0e1017] border border-[#202538] rounded-3xl p-5 sm:p-6 shadow-2xl text-white my-8">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#1c2033]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              Submit Challenge Order
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Submit trade order for risk manager review and execution
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-[#171a29] text-gray-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Challenge Rules Banner */}
        <div className="my-3.5 bg-gradient-to-r from-blue-950/40 via-[#131726] to-purple-950/30 border border-[#232a45] rounded-2xl p-3 text-[11px] space-y-1.5">
          <div className="flex items-center justify-between font-bold text-blue-300">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-blue-400" />
              Trading Challenge Risk Parameters
            </span>
            <span className="text-emerald-400 font-mono">10x Fixed</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-gray-300 pt-1 border-t border-[#1e243b]">
            <div>• Max Margin: <b className="text-white">$20.00 (40%)</b></div>
            <div>• Fixed Stop-Loss: <b className="text-rose-400">$2.00 (4%)</b></div>
            <div>• Max Take-Profit: <b className="text-emerald-400">$10.00 (20%)</b></div>
            <div>• Max Active Orders: <b className="text-white">1 Position</b></div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Pair Input */}
          <div>
            <label className="text-xs font-semibold text-gray-300 block mb-1">
              Crypto Asset / Pair
            </label>
            <input
              type="text"
              placeholder="e.g. BTC/USDT, ETH/USDT, SOL/USDT"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              className="w-full bg-[#141724] border border-[#23283d] rounded-xl px-3.5 py-2.5 text-xs text-white uppercase font-mono font-semibold focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          {/* Direction Toggle: LONG vs SHORT */}
          <div>
            <label className="text-xs font-semibold text-gray-300 block mb-1">
              Position Direction
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection('LONG')}
                className={`py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                  direction === 'LONG'
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 border border-emerald-500'
                    : 'bg-[#141724] text-gray-400 hover:text-white border border-[#23283d]'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                LONG (BUY)
              </button>
              <button
                type="button"
                onClick={() => setDirection('SHORT')}
                className={`py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                  direction === 'SHORT'
                    ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-500'
                    : 'bg-[#141724] text-gray-400 hover:text-white border border-[#23283d]'
                }`}
              >
                <TrendingDown className="w-4 h-4" />
                SHORT (SELL)
              </button>
            </div>
          </div>

          {/* Margin & Leverage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-300">
                  Margin (USDT)
                </label>
                <span className="text-[10px] text-gray-400">Max $20.00</span>
              </div>
              <input
                type="number"
                step="0.5"
                min="1"
                max="20"
                value={margin}
                onChange={(e) => setMargin(e.target.value)}
                className="w-full bg-[#141724] border border-[#23283d] rounded-xl px-3.5 py-2.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-blue-500"
                required
              />
              <div className="grid grid-cols-4 gap-1 mt-1.5">
                {['5', '10', '15', '20'].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setMargin(val)}
                    className="py-1 bg-[#1a1e30] hover:bg-[#252b45] text-[10px] font-bold text-gray-300 rounded-lg transition"
                  >
                    ${val}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">
                Leverage (Fixed)
              </label>
              <div className="w-full bg-[#141724] border border-[#23283d] rounded-xl px-3.5 py-2.5 text-xs text-emerald-400 font-mono font-bold flex items-center justify-between">
                <span>10x Isolated</span>
                <span className="text-[10px] text-gray-400">Fixed</span>
              </div>
              <div className="text-[10px] text-gray-400 mt-2 font-mono">
                Position Value: <b className="text-white">${totalPositionValue.toFixed(2)}</b>
              </div>
            </div>
          </div>

          {/* Entry Price */}
          <div>
            <label className="text-xs font-semibold text-gray-300 block mb-1">
              Entry Price (USDT)
            </label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 96500.50"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              className="w-full bg-[#141724] border border-[#23283d] rounded-xl px-3.5 py-2.5 text-xs text-white font-mono font-bold focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          {/* Stop Loss & Take Profit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Stop Loss (MANDATORY, FIXED $2 LOSS) */}
            <div className="bg-[#141724] border border-rose-950/60 p-3 rounded-2xl space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-400">Stop-Loss (SL)*</span>
                <button
                  type="button"
                  onClick={handleAutoSl}
                  className="text-[10px] font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" /> Auto $2
                </button>
              </div>
              <input
                type="number"
                step="any"
                placeholder="SL Price"
                value={sl}
                onChange={(e) => setSl(e.target.value)}
                className="w-full bg-[#0a0c14] border border-[#262c44] rounded-xl px-3 py-2 text-xs text-white font-mono font-bold focus:outline-none focus:border-rose-500"
                required
              />
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-gray-400">Max Loss:</span>
                <span className={`font-mono font-bold ${Math.abs(calculatedLoss - 2.0) <= 0.25 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  -${calculatedLoss.toFixed(2)} / $2.00
                </span>
              </div>
            </div>

            {/* Take Profit (MANDATORY, MAX $10 PROFIT) */}
            <div className="bg-[#141724] border border-emerald-950/60 p-3 rounded-2xl space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400">Take-Profit (TP)*</span>
                <button
                  type="button"
                  onClick={handleAutoTp}
                  className="text-[10px] font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" /> Auto $10
                </button>
              </div>
              <input
                type="number"
                step="any"
                placeholder="TP Price"
                value={tp}
                onChange={(e) => setTp(e.target.value)}
                className="w-full bg-[#0a0c14] border border-[#262c44] rounded-xl px-3 py-2 text-xs text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                required
              />
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-gray-400">Target Profit:</span>
                <span className={`font-mono font-bold ${calculatedProfit > 0 && calculatedProfit <= 10.25 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  +${calculatedProfit.toFixed(2)} / $10.00 max
                </span>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 active:scale-95 text-black font-extrabold rounded-2xl text-xs uppercase tracking-wider transition shadow-lg shadow-emerald-500/25 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
          >
            {submitting ? 'Submitting Order...' : 'Submit Order for Approval'}
          </button>
        </form>
      </div>
    </div>
  );
};
