import React, { useState, useEffect } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { X, Zap, TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';

interface TradeOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableBalance: number;
  onSuccess: () => void;
}

const POPULAR_COINS = [
  { sym: 'SOL', name: 'Solana' },
  { sym: 'BTC', name: 'Bitcoin' },
  { sym: 'ETH', name: 'Ethereum' },
  { sym: 'BNB', name: 'BNB' },
  { sym: 'DOGE', name: 'Dogecoin' },
  { sym: 'XRP', name: 'Ripple' },
  { sym: 'PEPE', name: 'Pepe' },
  { sym: 'SUI', name: 'Sui' },
];

export const TradeOrderModal: React.FC<TradeOrderModalProps> = ({
  isOpen,
  onClose,
  availableBalance,
  onSuccess,
}) => {
  const [symbol, setSymbol] = useState('SOLUSDT');
  const [margin, setMargin] = useState('20');
  const [entryPrice, setEntryPrice] = useState('');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');

  const activeSymbol = normalizeSymbol(symbol);
  const { prices, fetchPriceOnce } = useBinancePrices([activeSymbol]);
  const currentMarkPrice = prices[activeSymbol];

  const leverage = 10; // Fixed 10x
  const ep = parseFloat(entryPrice) || currentMarkPrice || 0;
  const m = parseFloat(margin) || 20;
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

  const updateCalculations = (baseEp: number, baseM: number, targetDir: 'LONG' | 'SHORT' = 'LONG') => {
    if (!baseEp || baseEp <= 0 || !baseM || baseM <= 0) return;

    // TP = +$10
    const calcTp = targetDir === 'LONG'
      ? baseEp * (1 + 10 / (baseM * leverage))
      : baseEp * (1 - 10 / (baseM * leverage));
    setTp(formatCalcPrice(calcTp, baseEp));

    // SL = -$2
    const calcSl = targetDir === 'LONG'
      ? baseEp * (1 - 2 / (baseM * leverage))
      : baseEp * (1 + 2 / (baseM * leverage));
    setSl(formatCalcPrice(calcSl, baseEp));
  };

  // Auto-fetch price when modal opens or symbol changes
  useEffect(() => {
    if (isOpen) {
      setFetchingPrice(true);
      fetchPriceOnce(activeSymbol)
        .then((p) => {
          if (p) {
            setEntryPrice(p.toString());
            updateCalculations(p, parseFloat(margin) || 20, 'LONG');
          }
        })
        .finally(() => setFetchingPrice(false));
    }
  }, [isOpen, activeSymbol]);

  const handleCoinSelect = (coinSymbol: string) => {
    const newSym = `${coinSymbol}USDT`;
    setSymbol(newSym);
    setFetchingPrice(true);
    fetchPriceOnce(newSym)
      .then((p) => {
        if (p) {
          setEntryPrice(p.toString());
          updateCalculations(p, m, 'LONG');
        }
      })
      .finally(() => setFetchingPrice(false));
  };

  const handleMarginChange = (val: string) => {
    setMargin(val);
    const newM = parseFloat(val) || 0;
    updateCalculations(ep, newM, 'LONG');
  };

  const handleExecute = async (chosenDirection: 'LONG' | 'SHORT') => {
    let priceToUse = orderType === 'MARKET' ? (currentMarkPrice || parseFloat(entryPrice) || 0) : (parseFloat(entryPrice) || 0);

    if (!priceToUse || priceToUse <= 0) {
      setFetchingPrice(true);
      priceToUse = (await fetchPriceOnce(activeSymbol)) || 0;
      setFetchingPrice(false);
    }

    if (!priceToUse || priceToUse <= 0) {
      toast.error('Could not fetch market price. Please enter manually.');
      return;
    }

    if (!m || m <= 0) {
      toast.error('Margin amount must be greater than $0');
      return;
    }
    if (m > 20) {
      toast.error('Max margin limit is $20.00 per trade');
      return;
    }
    if (m > availableBalance) {
      toast.error(`Insufficient balance. Available: $${availableBalance.toFixed(2)}`);
      return;
    }

    // Auto-calculate exact TP (+$10) and SL (-$2) prices for chosen direction
    const calculatedTp = chosenDirection === 'LONG'
      ? priceToUse * (1 + 10 / (m * leverage))
      : priceToUse * (1 - 10 / (m * leverage));
    const calculatedSl = chosenDirection === 'LONG'
      ? priceToUse * (1 - 2 / (m * leverage))
      : priceToUse * (1 + 2 / (m * leverage));

    setSubmitting(true);
    try {
      const res = await API.post('/user/order-requests', {
        symbol: activeSymbol,
        direction: chosenDirection,
        margin: m,
        entryPrice: priceToUse,
        tp: parseFloat(formatCalcPrice(calculatedTp, priceToUse)),
        sl: parseFloat(formatCalcPrice(calculatedSl, priceToUse)),
      });

      if (res.data.success) {
        toast.success(`10x ${chosenDirection} position opened! Live on Binance Futures.`, { duration: 4000 });
        onSuccess();
        onClose();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to execute order');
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

        {/* HEADER: BINANCE STYLE (STICKY TOP) */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2b313a] shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-[#F0B90B] flex items-center justify-center text-black font-extrabold text-xs shadow-sm">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-white tracking-wide">{symbol}</span>
                <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30 font-mono">
                  10x Isolated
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

        {/* HORIZONTAL SCROLLABLE COIN SELECTOR BAR */}
        <div className="px-4 py-1.5 bg-[#14161c] border-b border-[#2b313a] shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth">
            {POPULAR_COINS.map((c) => {
              const isSelected = symbol.startsWith(c.sym);
              return (
                <button
                  key={c.sym}
                  type="button"
                  onClick={() => handleCoinSelect(c.sym)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold font-mono whitespace-nowrap transition border shrink-0 ${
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
              Market (Instant)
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
              Limit Price
            </button>
          </div>

          {/* LIMIT PRICE INPUT */}
          {orderType === 'LIMIT' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-gray-400">Order Price (USDT)</label>
                <button
                  type="button"
                  onClick={() => currentMarkPrice && setEntryPrice(currentMarkPrice.toString())}
                  className="text-[10px] text-[#F0B90B] hover:underline"
                >
                  Use Mark Price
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
              <label className="text-[11px] font-semibold text-gray-400">Margin Amount</label>
              <span className="text-[10px] text-gray-400 font-mono">
                Avail: <strong className="text-white">${availableBalance.toFixed(2)}</strong>
              </span>
            </div>

            <div className="relative">
              <input
                type="number"
                step="any"
                max="20"
                value={margin}
                onChange={(e) => handleMarginChange(e.target.value)}
                placeholder="20.00"
                className="w-full bg-[#121418] border border-[#2b313a] rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-[#F0B90B]"
              />
              <span className="absolute right-3 top-2 text-xs text-gray-500 font-bold font-mono">
                USDT
              </span>
            </div>

            {/* PRESET CHIPS */}
            <div className="grid grid-cols-4 gap-1.5 mt-1.5">
              {[5, 10, 15, 20].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleMarginChange(amt.toString())}
                  className={`py-1 rounded-lg text-[10px] font-bold font-mono transition border ${
                    margin === amt.toString()
                      ? 'bg-[#F0B90B]/20 text-[#F0B90B] border-[#F0B90B]/50'
                      : 'bg-[#20252e] text-gray-400 border-[#2b313a] hover:text-white'
                  }`}
                >
                  ${amt} {amt === 20 ? '(Max)' : ''}
                </button>
              ))}
            </div>
          </div>

          {/* RISK SUMMARY CARD */}
          <div className="bg-[#121418] border border-[#2b313a] rounded-xl p-2 text-[11px] font-mono space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Position Size (10x):</span>
              <span className="text-white font-bold">${notional.toFixed(2)} USDT</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-emerald-400">Take Profit:</span>
              <span className="text-emerald-400 font-bold">+$10.00 Target</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-rose-400">Stop Loss:</span>
              <span className="text-rose-400 font-bold">-$2.00 Strict Rule</span>
            </div>
          </div>
        </div>

        {/* BOTTOM FIXED ACTION BUTTONS (ALWAYS VISIBLE ON ALL PHONES) */}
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
                <span>Buy / Long</span>
              </div>
              <span className="text-[10px] font-medium opacity-80">10x Leverage</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleExecute('SHORT')}
              className="w-full bg-[#F6465D] hover:brightness-110 active:scale-95 text-white font-extrabold py-3 px-2 rounded-xl transition shadow-lg shadow-[#F6465D]/20 flex flex-col items-center justify-center disabled:opacity-50"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm">
                <TrendingDown className="w-4 h-4 stroke-[3]" />
                <span>Sell / Short</span>
              </div>
              <span className="text-[10px] font-medium opacity-80">10x Leverage</span>
            </button>
          </div>

          <div className="text-center text-[10px] text-gray-500 mt-2 font-mono">
            ⚡ 1-Click Reverse Order on Binance Futures
          </div>
        </div>

      </div>
    </div>
  );
};
