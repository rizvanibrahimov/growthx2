import React, { useState, useEffect } from 'react';
import API from '../services/api';
import toast from 'react-hot-toast';
import { X, TrendingUp, TrendingDown, RefreshCw, SlidersHorizontal, Search } from 'lucide-react';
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
  const [selectedDirection, setSelectedDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [leverage, setLeverage] = useState(10); // Manual selectable up to 20x
  const [margin, setMargin] = useState('5'); // Default $5
  const [entryPrice, setEntryPrice] = useState('');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  
  // Mandatory TP / SL state (both Price and Dollar values)
  const [tpPrice, setTpPrice] = useState('');
  const [tpDollar, setTpDollar] = useState('');
  const [slPrice, setSlPrice] = useState('');
  const [slDollar, setSlDollar] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);

  const activeSymbol = normalizeSymbol(symbol);
  const { prices, fetchPriceOnce } = useBinancePrices([activeSymbol]);
  const currentMarkPrice = prices[activeSymbol];

  const m = parseFloat(margin) || 5;
  const notional = m * leverage;

  // Maximum risk limits:
  // Account Margin Limit: Max 40% of balance
  const maxAccountMargin = Number((availableBalance * 0.40).toFixed(2));
  // TP / SL Max Limit: Max 20% of balance
  const maxTpSlDollar = Number((availableBalance * 0.20).toFixed(2));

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

  const getEffectiveEp = (): number => {
    return parseFloat(entryPrice) || currentMarkPrice || 0;
  };

  // Dual TP recalculators
  const updateTpFromDollar = (dStr: string, currentEp = getEffectiveEp(), currentM = m, currentL = leverage, currentDir = selectedDirection) => {
    setTpDollar(dStr);
    const dVal = parseFloat(dStr);
    if (!isNaN(dVal) && dVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const calcPrice = currentDir === 'LONG'
        ? currentEp * (1 + dVal / (currentM * currentL))
        : currentEp * (1 - dVal / (currentM * currentL));
      if (calcPrice > 0) {
        setTpPrice(formatCalcPrice(calcPrice, currentEp));
      }
    } else if (!dStr.trim()) {
      setTpPrice('');
    }
  };

  const updateTpFromPrice = (pStr: string, currentEp = getEffectiveEp(), currentM = m, currentL = leverage, currentDir = selectedDirection) => {
    setTpPrice(pStr);
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const pnl = currentDir === 'LONG'
        ? currentM * currentL * ((pVal / currentEp) - 1)
        : currentM * currentL * (1 - (pVal / currentEp));
      setTpDollar(pnl > 0 ? parseFloat(pnl.toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setTpDollar('');
    }
  };

  // Dual SL recalculators
  const updateSlFromDollar = (dStr: string, currentEp = getEffectiveEp(), currentM = m, currentL = leverage, currentDir = selectedDirection) => {
    setSlDollar(dStr);
    const dVal = Math.abs(parseFloat(dStr));
    if (!isNaN(dVal) && dVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const calcPrice = currentDir === 'LONG'
        ? currentEp * (1 - dVal / (currentM * currentL))
        : currentEp * (1 + dVal / (currentM * currentL));
      if (calcPrice > 0) {
        setSlPrice(formatCalcPrice(calcPrice, currentEp));
      }
    } else if (!dStr.trim()) {
      setSlPrice('');
    }
  };

  const updateSlFromPrice = (pStr: string, currentEp = getEffectiveEp(), currentM = m, currentL = leverage, currentDir = selectedDirection) => {
    setSlPrice(pStr);
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && currentEp > 0 && currentM > 0 && currentL > 0) {
      const pnl = currentDir === 'LONG'
        ? currentM * currentL * ((pVal / currentEp) - 1)
        : currentM * currentL * (1 - (pVal / currentEp));
      setSlDollar(pnl < 0 ? parseFloat(Math.abs(pnl).toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setSlDollar('');
    }
  };

  const handleDirectionChange = (newDir: 'LONG' | 'SHORT') => {
    setSelectedDirection(newDir);
    const ep = getEffectiveEp();
    if (tpDollar) updateTpFromDollar(tpDollar, ep, m, leverage, newDir);
    if (slDollar) updateSlFromDollar(slDollar, ep, m, leverage, newDir);
  };

  // Reset and auto-fetch price when modal opens
  useEffect(() => {
    if (isOpen) {
      setMargin('5');
      if (activeSymbol && activeSymbol.length >= 5) {
        setFetchingPrice(true);
        fetchPriceOnce(activeSymbol)
          .then((p) => {
            if (p) {
              setEntryPrice(p.toString());
              if (tpDollar) updateTpFromDollar(tpDollar, p);
              if (slDollar) updateSlFromDollar(slDollar, p);
            }
          })
          .finally(() => setFetchingPrice(false));
      }
    }
  }, [isOpen, activeSymbol]);

  // Handle typing custom coin name
  const handleSymbolInputChange = (rawInput: string) => {
    const clean = rawInput.toUpperCase().trim();
    setSymbol(clean);
    const norm = normalizeSymbol(clean);
    if (norm.length >= 5) {
      setFetchingPrice(true);
      fetchPriceOnce(norm)
        .then((p) => {
          if (p) {
            setEntryPrice(p.toString());
            if (tpDollar) updateTpFromDollar(tpDollar, p);
            if (slDollar) updateSlFromDollar(slDollar, p);
          }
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
        if (p) {
          setEntryPrice(p.toString());
          if (tpDollar) updateTpFromDollar(tpDollar, p);
          if (slDollar) updateSlFromDollar(slDollar, p);
        }
      })
      .finally(() => setFetchingPrice(false));
  };

  const handleExecute = async (chosenDirection?: 'LONG' | 'SHORT') => {
    const dir = chosenDirection || selectedDirection;
    setSubmitting(true);

    try {
      // 1. FRESH PRICE CHECK AT CLICK TIME: Always fetch the latest live price so the order executes at the instant market price
      let priceToUse = 0;
      if (orderType === 'MARKET') {
        try {
          const live = await fetchPriceOnce(activeSymbol);
          if (live && live > 0) {
            priceToUse = live;
            setEntryPrice(live.toString());
          }
        } catch {}

        if (!priceToUse || priceToUse <= 0) {
          priceToUse = currentMarkPrice || parseFloat(entryPrice) || 0;
        }
      } else {
        priceToUse = parseFloat(entryPrice) || currentMarkPrice || 0;
      }

      if (!priceToUse || priceToUse <= 0) {
        toast.error(`Could not fetch live market price for ${activeSymbol}. Please check pair or enter price manually.`);
        setSubmitting(false);
        return;
      }

      // 2. Margin checks
      if (!m || m <= 0) {
        toast.error('Margin must be greater than $0');
        setSubmitting(false);
        return;
      }
      if (m * leverage < 5) {
        toast.error('Minimum position notional (Margin x Leverage) must be at least $5.00');
        setSubmitting(false);
        return;
      }
      if (m > maxAccountMargin) {
        toast.error(`Margin exceeds maximum 40% account limit ($${maxAccountMargin.toFixed(2)} max)`);
        setSubmitting(false);
        return;
      }
      if (m > availableBalance) {
        toast.error(`Insufficient balance. Available: $${availableBalance.toFixed(2)}`);
        setSubmitting(false);
        return;
      }

      // 3. MANDATORY TP & SL VALIDATION
      const numTp = parseFloat(tpPrice);
      const numSl = parseFloat(slPrice);

      if (!numTp || isNaN(numTp) || numTp <= 0 || !numSl || isNaN(numSl) || numSl <= 0) {
        toast.error('Take Profit (TP) and Stop Loss (SL) are strictly mandatory to open a trade.');
        setSubmitting(false);
        return;
      }

      const sizeInCoin = (m * leverage) / priceToUse;
      let calculatedTpDollar = 0;
      let calculatedSlDollar = 0;

      if (dir === 'LONG') {
        if (numTp <= priceToUse) {
          toast.error(`For LONG positions, Take Profit ($${numTp}) must be higher than Entry Price ($${priceToUse}).`);
          setSubmitting(false);
          return;
        }
        if (numSl >= priceToUse) {
          toast.error(`For LONG positions, Stop Loss ($${numSl}) must be lower than Entry Price ($${priceToUse}).`);
          setSubmitting(false);
          return;
        }
        calculatedTpDollar = (numTp - priceToUse) * sizeInCoin;
        calculatedSlDollar = (priceToUse - numSl) * sizeInCoin;
      } else {
        if (numTp >= priceToUse) {
          toast.error(`For SHORT positions, Take Profit ($${numTp}) must be lower than Entry Price ($${priceToUse}).`);
          setSubmitting(false);
          return;
        }
        if (numSl <= priceToUse) {
          toast.error(`For SHORT positions, Stop Loss ($${numSl}) must be higher than Entry Price ($${priceToUse}).`);
          setSubmitting(false);
          return;
        }
        calculatedTpDollar = (priceToUse - numTp) * sizeInCoin;
        calculatedSlDollar = (numSl - priceToUse) * sizeInCoin;
      }

      // 4. TP & SL Max 20% of Account Balance
      if (calculatedTpDollar > maxTpSlDollar + 0.05) {
        toast.error(`Take Profit exceeds maximum allowed limit. Max profit cannot exceed 20% of balance ($${maxTpSlDollar.toFixed(2)} max, current target: $${calculatedTpDollar.toFixed(2)}).`);
        setSubmitting(false);
        return;
      }
      if (calculatedSlDollar > maxTpSlDollar + 0.05) {
        toast.error(`Stop Loss exceeds maximum risk limit. Max loss cannot exceed 20% of balance ($${maxTpSlDollar.toFixed(2)} max, current risk: $${calculatedSlDollar.toFixed(2)}).`);
        setSubmitting(false);
        return;
      }

      // 5. Submit order
      const payload: Record<string, any> = {
        symbol: activeSymbol,
        direction: dir,
        leverage,
        margin: m,
        entryPrice: priceToUse,
        tp: numTp,
        sl: numSl,
      };

      const res = await API.post('/user/order-requests', payload);

      if (res.data.success) {
        toast.success(`${leverage}x ${dir} position opened at $${priceToUse}!`, { duration: 4000 });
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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md overflow-hidden animate-in fade-in duration-150">
      <div className="bg-[#181a20] border-t sm:border border-[#2b313a] rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[94vh] sm:max-h-[90vh] flex flex-col shadow-2xl relative text-gray-200 overflow-hidden">
        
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
                      if (p) {
                        setEntryPrice(p.toString());
                        if (tpDollar) updateTpFromDollar(tpDollar, p);
                        if (slDollar) updateSlFromDollar(slDollar, p);
                      }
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
              <span>Crypto Pair Search</span>
            </label>
            {currentMarkPrice ? (
              <span className="text-[11px] font-mono font-bold text-emerald-400">
                Live: ${currentMarkPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
              </span>
            ) : null}
          </div>

          <div className="relative">
            <input
              type="text"
              value={symbol}
              onChange={(e) => handleSymbolInputChange(e.target.value)}
              placeholder="Search crypto pair: BTC, SOL, AVAX, NEAR, LINK..."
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
          
          {/* DIRECTION SELECTOR (LONG / SHORT) */}
          <div>
            <label className="text-[11px] font-semibold text-gray-400 block mb-1">Position Direction</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDirectionChange('LONG')}
                className={`py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                  selectedDirection === 'LONG'
                    ? 'bg-[#0ECB81]/20 text-[#0ECB81] border-[#0ECB81] shadow-md shadow-[#0ECB81]/20'
                    : 'bg-[#181a20] text-gray-400 border-[#2b313a] hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>LONG / Buy</span>
              </button>
              <button
                type="button"
                onClick={() => handleDirectionChange('SHORT')}
                className={`py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                  selectedDirection === 'SHORT'
                    ? 'bg-[#F6465D]/20 text-[#F6465D] border-[#F6465D] shadow-md shadow-[#F6465D]/20'
                    : 'bg-[#181a20] text-gray-400 border-[#2b313a] hover:text-white'
                }`}
              >
                <TrendingDown className="w-3.5 h-3.5" />
                <span>SHORT / Sell</span>
              </button>
            </div>
          </div>

          {/* LEVERAGE SELECTOR (MANUAL 1x - 20x) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-semibold text-gray-400 flex items-center gap-1">
                <SlidersHorizontal className="w-3 h-3 text-[#F0B90B]" />
                Leverage ({leverage}x)
              </label>
              <span className="text-[10px] text-[#F0B90B] font-bold font-mono">Maximum 20x</span>
            </div>

            <div className="grid grid-cols-6 gap-1">
              {LEVERAGE_PRESETS.map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => {
                    setLeverage(x);
                    const ep = getEffectiveEp();
                    if (tpDollar) updateTpFromDollar(tpDollar, ep, m, x);
                    if (slDollar) updateSlFromDollar(slDollar, ep, m, x);
                  }}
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
              onChange={(e) => {
                const x = parseInt(e.target.value) || 1;
                setLeverage(x);
                const ep = getEffectiveEp();
                if (tpDollar) updateTpFromDollar(tpDollar, ep, m, x);
                if (slDollar) updateSlFromDollar(slDollar, ep, m, x);
              }}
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
                <label className="text-[11px] font-semibold text-gray-400">Limit Price (USDT)</label>
                <button
                  type="button"
                  onClick={() => {
                    if (currentMarkPrice) {
                      setEntryPrice(currentMarkPrice.toString());
                      if (tpDollar) updateTpFromDollar(tpDollar, currentMarkPrice);
                      if (slDollar) updateSlFromDollar(slDollar, currentMarkPrice);
                    }
                  }}
                  className="text-[10px] text-[#F0B90B] hover:underline"
                >
                  Use Current Mark Price
                </button>
              </div>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => {
                  setEntryPrice(e.target.value);
                  const ep = parseFloat(e.target.value) || 0;
                  if (tpDollar) updateTpFromDollar(tpDollar, ep);
                  if (slDollar) updateSlFromDollar(slDollar, ep);
                }}
                placeholder="Enter limit price"
                className="w-full bg-[#121418] border border-[#2b313a] rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-[#F0B90B]"
              />
            </div>
          )}

          {/* MARGIN INPUT + PRESETS (DEFAULT 5, MAX 40%) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-semibold text-gray-400">
                Margin Amount (Max 40% of Balance)
              </label>
              <span className="text-[10px] text-gray-400 font-mono">
                Balance: <strong className="text-white">${availableBalance.toFixed(2)}</strong>
              </span>
            </div>

            <div className="relative">
              <input
                type="number"
                step="any"
                max={maxAccountMargin.toString()}
                value={margin}
                onChange={(e) => {
                  setMargin(e.target.value);
                  const newM = parseFloat(e.target.value) || 0;
                  const ep = getEffectiveEp();
                  if (tpDollar) updateTpFromDollar(tpDollar, ep, newM);
                  if (slDollar) updateSlFromDollar(slDollar, ep, newM);
                }}
                placeholder="5.00"
                className="w-full bg-[#121418] border border-[#2b313a] rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-[#F0B90B]"
              />
              <span className="absolute right-3 top-2 text-xs text-gray-500 font-bold font-mono">
                USDT
              </span>
            </div>

            {/* PRESET CHIPS */}
            <div className="grid grid-cols-4 gap-1.5 mt-1.5">
              {[
                { label: '$5', val: '5' },
                { label: '$10', val: '10' },
                { label: '$15', val: '15' },
                { label: `$${maxAccountMargin} (Max)`, val: maxAccountMargin.toString() },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    setMargin(chip.val);
                    const newM = parseFloat(chip.val) || 0;
                    const ep = getEffectiveEp();
                    if (tpDollar) updateTpFromDollar(tpDollar, ep, newM);
                    if (slDollar) updateSlFromDollar(slDollar, ep, newM);
                  }}
                  className={`py-1 rounded-lg text-[10px] font-bold font-mono transition border ${
                    margin === chip.val
                      ? 'bg-[#F0B90B]/20 text-[#F0B90B] border-[#F0B90B]/50'
                      : 'bg-[#20252e] text-gray-400 border-[#2b313a] hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* NOTIONAL / POSITION SUMMARY */}
          <div className="bg-[#121418] border border-[#2b313a] rounded-xl p-2.5 text-[11px] font-mono flex items-center justify-between">
            <span className="text-gray-400">Total Position Notional:</span>
            <span className="text-white font-bold">${notional.toFixed(2)} USDT ({leverage}x)</span>
          </div>

          {/* MANDATORY TAKE PROFIT (TP) - DUAL INPUT (PRICE & DOLLARS) */}
          <div className="bg-[#141724] border border-emerald-500/30 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                Take Profit (TP) <span className="text-[10px] text-rose-400 font-bold">*Required</span>
              </label>
              <span className="text-[10px] text-gray-400 font-mono">
                Max Profit: <b className="text-emerald-400">+${maxTpSlDollar.toFixed(2)}</b> (20%)
              </span>
            </div>
            
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">Target Price (USDT)</label>
                <input
                  type="number"
                  step="any"
                  value={tpPrice}
                  onChange={(e) => updateTpFromPrice(e.target.value)}
                  placeholder="Target Price"
                  className="w-full bg-[#121418] border border-[#2b313a] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">Profit Target (+USDT)</label>
                <input
                  type="number"
                  step="any"
                  value={tpDollar}
                  onChange={(e) => updateTpFromDollar(e.target.value)}
                  placeholder={`+$ (Max $${maxTpSlDollar.toFixed(2)})`}
                  className="w-full bg-[#121418] border border-[#2b313a] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Quick TP Chips */}
            <div className="flex items-center gap-1 pt-1">
              <span className="text-[10px] text-gray-500">Quick:</span>
              {[2, 5, 10].filter(v => v <= maxTpSlDollar).map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => updateTpFromDollar(v.toString())}
                  className="px-2 py-0.5 rounded text-[10px] bg-[#1e2230] hover:bg-[#282d40] text-emerald-400 font-mono border border-emerald-500/20"
                >
                  +${v}
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateTpFromDollar(maxTpSlDollar.toString())}
                className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-mono border border-emerald-500/40 font-bold ml-auto"
              >
                Max (+${maxTpSlDollar.toFixed(2)})
              </button>
            </div>
          </div>

          {/* MANDATORY STOP LOSS (SL) - DUAL INPUT (PRICE & DOLLARS) */}
          <div className="bg-[#1a141c] border border-rose-500/30 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                <TrendingDown className="w-3.5 h-3.5" />
                Stop Loss (SL) <span className="text-[10px] text-rose-400 font-bold">*Required</span>
              </label>
              <span className="text-[10px] text-gray-400 font-mono">
                Max Loss: <b className="text-rose-400">-${maxTpSlDollar.toFixed(2)}</b> (20%)
              </span>
            </div>
            
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">Stop Price (USDT)</label>
                <input
                  type="number"
                  step="any"
                  value={slPrice}
                  onChange={(e) => updateSlFromPrice(e.target.value)}
                  placeholder="Stop Price"
                  className="w-full bg-[#121418] border border-[#2b313a] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">Loss Limit (-USDT)</label>
                <input
                  type="number"
                  step="any"
                  value={slDollar}
                  onChange={(e) => updateSlFromDollar(e.target.value)}
                  placeholder={`-$ (Max $${maxTpSlDollar.toFixed(2)})`}
                  className="w-full bg-[#121418] border border-[#2b313a] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {/* Quick SL Chips */}
            <div className="flex items-center gap-1 pt-1">
              <span className="text-[10px] text-gray-500">Quick:</span>
              {[2, 5, 10].filter(v => v <= maxTpSlDollar).map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => updateSlFromDollar(v.toString())}
                  className="px-2 py-0.5 rounded text-[10px] bg-[#1e2230] hover:bg-[#282d40] text-rose-400 font-mono border border-rose-500/20"
                >
                  -${v}
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateSlFromDollar(maxTpSlDollar.toString())}
                className="px-2 py-0.5 rounded text-[10px] bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-mono border border-rose-500/40 font-bold ml-auto"
              >
                Max (-${maxTpSlDollar.toFixed(2)})
              </button>
            </div>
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
                <span>Open LONG</span>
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
                <span>Open SHORT</span>
              </div>
              <span className="text-[10px] font-medium opacity-80">{leverage}x Leverage</span>
            </button>
          </div>

          <div className="text-center text-[10px] text-gray-500 mt-2 font-mono flex items-center justify-center gap-1.5">
            <span>⚡ High-Speed Execution at Instant Live Price</span>
          </div>
        </div>

      </div>
    </div>
  );
};
