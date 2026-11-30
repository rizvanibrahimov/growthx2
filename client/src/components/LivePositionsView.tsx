import React, { useMemo, useState } from 'react';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';
import { 
  TrendingUp, TrendingDown, Activity, AlertCircle, 
  Trash2, Plus, Zap, Edit2, X
} from 'lucide-react';
import API from '../services/api';
import toast from 'react-hot-toast';

export interface LivePosition {
  id: string;
  userId: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  leverage: number;
  margin: number;
  tp?: number | null;
  sl?: number | null;
  status: 'OPEN' | 'CLOSED';
  closePrice?: number | null;
  notes?: string | null;
  createdAt: string;
}

interface LivePositionsViewProps {
  positions: LivePosition[];
  isAdmin?: boolean;
  onRefresh?: () => void;
  onOpenAddModal?: () => void;
}

export const LivePositionsView: React.FC<LivePositionsViewProps> = ({
  positions,
  isAdmin = false,
  onRefresh,
  onOpenAddModal,
}) => {
  // Edit TP/SL Modal state
  const [editingPosition, setEditingPosition] = useState<any | null>(null);
  const [editTp, setEditTp] = useState<string>('');
  const [editSl, setEditSl] = useState<string>('');
  const [editTpDollar, setEditTpDollar] = useState<string>('');
  const [editSlDollar, setEditSlDollar] = useState<string>('');
  const [savingTpSl, setSavingTpSl] = useState(false);

  const formatCalcPrice = (price: number, basePrice: number): string => {
    if (!price || price <= 0 || !isFinite(price)) return '';
    let decimals = 2;
    if (basePrice < 0.001) decimals = 8;
    else if (basePrice < 1) decimals = 6;
    else if (basePrice < 100) decimals = 4;
    else decimals = 2;
    return parseFloat(price.toFixed(decimals)).toString();
  };

  const openEditTpSlModal = (pos: any) => {
    setEditingPosition(pos);
    setEditTp(pos.tp !== undefined && pos.tp !== null ? String(pos.tp) : '');
    setEditSl(pos.sl !== undefined && pos.sl !== null ? String(pos.sl) : '');

    const ep = pos.entryPrice;
    const m = pos.margin;
    const l = pos.leverage;
    const side = pos.side;

    if (pos.tp && ep > 0 && m > 0 && l > 0) {
      const tpPnl = side === 'LONG'
        ? m * l * ((pos.tp / ep) - 1)
        : m * l * (1 - (pos.tp / ep));
      setEditTpDollar(tpPnl > 0 ? parseFloat(tpPnl.toFixed(2)).toString() : '');
    } else {
      setEditTpDollar('');
    }

    if (pos.sl && ep > 0 && m > 0 && l > 0) {
      const slPnl = side === 'LONG'
        ? m * l * ((pos.sl / ep) - 1)
        : m * l * (1 - (pos.sl / ep));
      setEditSlDollar(slPnl < 0 ? parseFloat(Math.abs(slPnl).toFixed(2)).toString() : '');
    } else {
      setEditSlDollar('');
    }
  };

  const handleEditTpDollar = (dStr: string) => {
    setEditTpDollar(dStr);
    if (!editingPosition) return;
    const ep = editingPosition.entryPrice;
    const m = editingPosition.margin;
    const l = editingPosition.leverage;
    const side = editingPosition.side;
    const dVal = parseFloat(dStr);
    if (!isNaN(dVal) && dVal > 0 && ep > 0 && m > 0 && l > 0) {
      const calcPrice = side === 'LONG'
        ? ep * (1 + dVal / (m * l))
        : ep * (1 - dVal / (m * l));
      if (calcPrice > 0) setEditTp(formatCalcPrice(calcPrice, ep));
    } else if (!dStr.trim()) {
      setEditTp('');
    }
  };

  const handleEditTpPrice = (pStr: string) => {
    setEditTp(pStr);
    if (!editingPosition) return;
    const ep = editingPosition.entryPrice;
    const m = editingPosition.margin;
    const l = editingPosition.leverage;
    const side = editingPosition.side;
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && ep > 0 && m > 0 && l > 0) {
      const pnl = side === 'LONG'
        ? m * l * ((pVal / ep) - 1)
        : m * l * (1 - (pVal / ep));
      setEditTpDollar(pnl > 0 ? parseFloat(pnl.toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setEditTpDollar('');
    }
  };

  const handleEditSlDollar = (dStr: string) => {
    setEditSlDollar(dStr);
    if (!editingPosition) return;
    const ep = editingPosition.entryPrice;
    const m = editingPosition.margin;
    const l = editingPosition.leverage;
    const side = editingPosition.side;
    const dVal = Math.abs(parseFloat(dStr));
    if (!isNaN(dVal) && dVal > 0 && ep > 0 && m > 0 && l > 0) {
      const calcPrice = side === 'LONG'
        ? ep * (1 - dVal / (m * l))
        : ep * (1 + dVal / (m * l));
      if (calcPrice > 0) setEditSl(formatCalcPrice(calcPrice, ep));
    } else if (!dStr.trim()) {
      setEditSl('');
    }
  };

  const handleEditSlPrice = (pStr: string) => {
    setEditSl(pStr);
    if (!editingPosition) return;
    const ep = editingPosition.entryPrice;
    const m = editingPosition.margin;
    const l = editingPosition.leverage;
    const side = editingPosition.side;
    const pVal = parseFloat(pStr);
    if (!isNaN(pVal) && pVal > 0 && ep > 0 && m > 0 && l > 0) {
      const pnl = side === 'LONG'
        ? m * l * ((pVal / ep) - 1)
        : m * l * (1 - (pVal / ep));
      setEditSlDollar(pnl < 0 ? parseFloat(Math.abs(pnl).toFixed(2)).toString() : '');
    } else if (!pStr.trim()) {
      setEditSlDollar('');
    }
  };

  const handleSaveTpSl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPosition) return;

    setSavingTpSl(true);
    try {
      const endpoint = isAdmin
        ? `/admin/live-positions/${editingPosition.id}/tpsl`
        : `/user/live-positions/${editingPosition.id}/tpsl`;
      const res = await API.patch(endpoint, {
        tp: editTp.trim() !== '' ? parseFloat(editTp) : null,
        sl: editSl.trim() !== '' ? parseFloat(editSl) : null,
      });

      if (res.data.success) {
        toast.success(`TP / SL updated for ${editingPosition.symbol}`);
        setEditingPosition(null);
        if (onRefresh) onRefresh();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update TP/SL');
    } finally {
      setSavingTpSl(false);
    }
  };

  // Collect symbols
  const activeSymbols = useMemo(() => {
    return Array.from(new Set(positions.map(p => normalizeSymbol(p.symbol))));
  }, [positions]);

  const { prices, trends, isConnected, sourceName } = useBinancePrices(activeSymbols);

  // Compute calculated metrics for each position
  const calculatedPositions = useMemo(() => {
    return positions.map((pos) => {
      const cleanSym = normalizeSymbol(pos.symbol);
      const livePrice = prices[cleanSym] || prices[pos.symbol];
      const hasLivePrice = livePrice !== undefined && livePrice > 0;
      const mark = hasLivePrice ? livePrice : pos.entryPrice;

      const ep = pos.entryPrice;
      const m = pos.margin;
      const l = pos.leverage;
      const szU = m * l; // Notional USDT
      const szC = ep > 0 ? szU / ep : 0; // Size in Coin

      let pnl = 0;
      let roe = 0;

      if (hasLivePrice && mark > 0 && ep > 0) {
        if (pos.side === 'LONG') {
          pnl = (mark - ep) * szC;
          roe = ((mark / ep) - 1) * l * 100;
        } else {
          pnl = (ep - mark) * szC;
          roe = (1 - (mark / ep)) * l * 100;
        }
      }

      const liq = pos.side === 'LONG'
        ? ep * (1 - 0.95 / l)
        : ep * (1 + 0.95 / l);

      const tpHit = pos.tp && hasLivePrice
        ? (pos.side === 'LONG' ? mark >= pos.tp : mark <= pos.tp)
        : false;

      const slHit = pos.sl && hasLivePrice
        ? (pos.side === 'LONG' ? mark <= pos.sl : mark >= pos.sl)
        : false;

      const tpPnl = pos.tp && ep > 0
        ? (pos.side === 'LONG' ? (pos.tp - ep) * szC : (ep - pos.tp) * szC)
        : null;

      const slPnl = pos.sl && ep > 0
        ? (pos.side === 'LONG' ? (pos.sl - ep) * szC : (ep - pos.sl) * szC)
        : null;

      return {
        ...pos,
        cleanSym,
        mark,
        hasLivePrice,
        szU,
        szC,
        pnl,
        roe,
        liq,
        tpHit,
        slHit,
        tpPnl,
        slPnl,
        trend: trends[cleanSym],
      };
    });
  }, [positions, prices, trends]);

  // Overall totals
  const totalPnL = useMemo(() => {
    return calculatedPositions.reduce((acc, p) => acc + p.pnl, 0);
  }, [calculatedPositions]);

  const totalMargin = useMemo(() => {
    return calculatedPositions.reduce((acc, p) => acc + p.margin, 0);
  }, [calculatedPositions]);

  const totalNotional = useMemo(() => {
    return calculatedPositions.reduce((acc, p) => acc + p.szU, 0);
  }, [calculatedPositions]);

  const totalRoe = totalMargin > 0 ? (totalPnL / totalMargin) * 100 : 0;

  const triggeredRef = React.useRef<{ [id: string]: boolean }>({});

  React.useEffect(() => {
    calculatedPositions.forEach(async (pos) => {
      if ((pos.tpHit || pos.slHit) && !triggeredRef.current[pos.id]) {
        triggeredRef.current[pos.id] = true;
        const triggerType = pos.tpHit ? 'TP' : 'SL';
        const targetPrice = pos.tpHit ? (pos.tp || pos.mark) : (pos.sl || pos.mark);
        try {
          if (isAdmin) {
            await API.patch(`/admin/live-positions/${pos.id}/close`, {
              closePrice: targetPrice,
              reason: triggerType === 'TP' ? 'Take Profit (TP) Triggered' : 'Stop Loss (SL) Triggered',
            });
          } else {
            await API.post(`/user/live-positions/${pos.id}/trigger`, {
              closePrice: targetPrice,
              triggerType,
            });
          }
          toast.success(
            `${pos.symbol} ${triggerType === 'TP' ? 'Take Profit (TP) hit! Settled to balance.' : 'Stop Loss (SL) triggered! Settled to balance.'}`
          );
          if (onRefresh) onRefresh();
        } catch (e) {
          triggeredRef.current[pos.id] = false;
        }
      }
    });
  }, [calculatedPositions, isAdmin, onRefresh]);

  const handleClosePosition = async (pos: any) => {
    if (!confirm(`${pos.symbol} pozisyonunu $${pos.mark.toFixed(2)} fiyatından kapatmak istiyor musunuz? Kâr/Zarar bakiyenize yansıtılacaktır.`)) {
      return;
    }
    try {
      if (isAdmin) {
        const res = await API.patch(`/admin/live-positions/${pos.id}/close`, { closePrice: pos.mark, reason: 'Yönetici tarafından kapatıldı' });
        const pnl = res.data?.pnl ?? 0;
        toast.success(`Pozisyon kapatıldı! ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)} bakiyeye eklendi.`);
      } else {
        const res = await API.post(`/user/live-positions/${pos.id}/trigger`, { closePrice: pos.mark, triggerType: 'MANUAL' });
        const pnl = res.data?.pnl ?? 0;
        toast.success(`Pozisyon kapatıldı! ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)} bakiyeye eklendi.`);
      }
      if (onRefresh) onRefresh();
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Pozisyon kapatılamadı');
    }
  };

  const handleDeletePosition = async (id: string) => {
    if (!confirm('Bu pozisyonu silmek istediğinize emin misiniz?')) {
      return;
    }
    try {
      await API.delete(`/admin/live-positions/${id}`);
      toast.success('Pozisyon silindi');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Pozisyon silinemedi');
    }
  };

  const formatPrice = (val: number) => {
    if (val === undefined || isNaN(val)) return '—';
    if (val < 0.001) return val.toFixed(6);
    if (val < 0.1) return val.toFixed(5);
    if (val < 1) return val.toFixed(4);
    if (val < 10) return val.toFixed(3);
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div className="space-y-4 w-full overflow-hidden">
      {/* Top Header / Live Connection Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#11131a] border border-[#1e2230] p-3 rounded-2xl">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative flex items-center justify-center shrink-0">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {isConnected && (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 absolute animate-ping opacity-75" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
              <span>Market Live Execution</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Institutional
              </span>
            </div>
            <span className="text-[10px] text-gray-400 block truncate">
              Live market execution with real-time unrealized PnL
            </span>
          </div>
        </div>

        {isAdmin && onOpenAddModal && (
          <button
            onClick={onOpenAddModal}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-black text-xs font-bold shadow-md shadow-emerald-500/20 hover:brightness-110 transition shrink-0 ml-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            New Position
          </button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {/* Total PnL Card */}
        <div className="bg-[#12141c] border border-[#1e2230] p-3 rounded-2xl overflow-hidden flex flex-col justify-between">
          <span className="text-[10px] uppercase font-bold text-gray-400 block truncate">
            Unrealized PnL
          </span>
          <div className="mt-1">
            <div
              className={`text-base sm:text-lg font-black font-mono truncate leading-none ${
                totalPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {totalPnL >= 0 ? '+' : ''}${totalPnL.toFixed(2)}
            </div>
            <div
              className={`text-[11px] font-bold font-mono mt-1 ${
                totalRoe >= 0 ? 'text-emerald-400/90' : 'text-rose-400/90'
              }`}
            >
              {totalRoe >= 0 ? '+' : ''}{totalRoe.toFixed(2)}% ROE
            </div>
          </div>
        </div>

        {/* Total Margin Card */}
        <div className="bg-[#12141c] border border-[#1e2230] p-3 rounded-2xl overflow-hidden flex flex-col justify-between">
          <span className="text-[10px] uppercase font-bold text-gray-400 block truncate">
            Total Margin
          </span>
          <div className="mt-1">
            <div className="text-base sm:text-lg font-black font-mono text-white truncate leading-none">
              ${totalMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-gray-500 block mt-1">Margin</span>
          </div>
        </div>

        {/* Total Volume Card */}
        <div className="bg-[#12141c] border border-[#1e2230] p-3 rounded-2xl overflow-hidden flex flex-col justify-between">
          <span className="text-[10px] uppercase font-bold text-gray-400 block truncate">
            Total Volume
          </span>
          <div className="mt-1">
            <div className="text-base sm:text-lg font-black font-mono text-gray-200 truncate leading-none">
              ${totalNotional.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-gray-500 block mt-1">Notional</span>
          </div>
        </div>

        {/* Open Positions Count Card */}
        <div className="bg-[#12141c] border border-[#1e2230] p-3 rounded-2xl overflow-hidden flex flex-col justify-between">
          <span className="text-[10px] uppercase font-bold text-gray-400 block truncate">
            Open Positions
          </span>
          <div className="mt-1">
            <div className="text-base sm:text-lg font-black font-mono text-amber-400 leading-none">
              {positions.length} <span className="text-xs font-normal text-gray-400">Active</span>
            </div>
            <span className="text-[10px] text-gray-500 block mt-1">Live</span>
          </div>
        </div>
      </div>

      {/* Positions Table / Cards */}
      {positions.length === 0 ? (
        <div className="text-center py-10 px-4 bg-[#11131a] border border-[#1e2230] rounded-2xl">
          <Activity className="w-8 h-8 text-gray-600 mx-auto mb-2 animate-pulse" />
          <h3 className="text-xs font-bold text-gray-200 mb-1">No Active Live Positions</h3>
          <p className="text-[11px] text-gray-500 max-w-sm mx-auto mb-3">
            {isAdmin
              ? 'Click the button above to open a live position for this investor.'
              : 'When your portfolio manager opens a live trade, it will be streamed here in real time.'}
          </p>
          {isAdmin && onOpenAddModal && (
            <button
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 text-black text-xs font-bold hover:bg-emerald-400 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Open Position
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto bg-[#11131a] border border-[#1e2230] rounded-2xl shadow-sm">
            <table className="w-full text-left text-xs whitespace-nowrap min-w-[700px]">
              <thead className="bg-[#161822] text-gray-400 border-b border-[#1e2230] uppercase text-[10px]">
                <tr>
                  <th className="px-3.5 py-2.5">Symbol</th>
                  <th className="px-3.5 py-2.5">Size</th>
                  <th className="px-3.5 py-2.5">Entry Price</th>
                  <th className="px-3.5 py-2.5">Mark Price</th>
                  <th className="px-3.5 py-2.5">Est. Liq</th>
                  <th className="px-3.5 py-2.5">Margin</th>
                  <th className="px-3.5 py-2.5">PnL / ROE</th>
                  <th className="px-3.5 py-2.5">TP / SL</th>
                  <th className="px-3.5 py-2.5 text-right font-bold text-gray-300">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e2230]/60">
                {calculatedPositions.map((pos) => {
                  const isProfit = pos.pnl >= 0;
                  return (
                    <tr key={pos.id} className="hover:bg-[#161924]/60 transition">
                      {/* Symbol & Side */}
                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                              pos.side === 'LONG'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                            }`}
                          >
                            {pos.side}
                          </span>
                          <span className="font-bold text-white font-mono">{pos.symbol}</span>
                          <span className="text-[10px] text-amber-400 font-semibold px-1 rounded bg-[#1e2230]">
                            {pos.leverage}x
                          </span>
                        </div>
                      </td>

                      {/* Notional Size */}
                      <td className="px-3.5 py-3 font-mono text-gray-200">
                        ${pos.szU.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        <span className="block text-[10px] text-gray-500">
                          {pos.szC.toFixed(4)} {pos.cleanSym.replace(/USDT|BUSD/, '')}
                        </span>
                      </td>

                      {/* Entry Price */}
                      <td className="px-3.5 py-3 font-mono text-gray-300">
                        ${formatPrice(pos.entryPrice)}
                      </td>

                      {/* Live Mark Price */}
                      <td className="px-3.5 py-3 font-mono">
                        {pos.hasLivePrice ? (
                          <span
                            className={`font-bold transition-colors duration-200 ${
                              pos.trend === 'up'
                                ? 'text-emerald-400 font-black'
                                : pos.trend === 'down'
                                ? 'text-rose-400 font-black'
                                : 'text-white'
                            }`}
                          >
                            ${formatPrice(pos.mark)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-400 font-sans flex items-center gap-1">
                            <Zap className="w-3 h-3 text-amber-400" />
                            Pending
                          </span>
                        )}
                      </td>

                      {/* Est Liq Price */}
                      <td className="px-3.5 py-3 font-mono text-amber-400/90">
                        ${formatPrice(pos.liq)}
                      </td>

                      {/* Margin */}
                      <td className="px-3.5 py-3 font-mono text-gray-200">
                        ${pos.margin.toFixed(2)}
                      </td>

                      {/* PnL and ROE */}
                      <td className="px-3.5 py-3 font-mono">
                        {pos.hasLivePrice ? (
                          <>
                            <div
                              className={`font-black text-sm leading-tight ${
                                isProfit ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isProfit ? '+' : ''}${pos.pnl.toFixed(2)}
                            </div>
                            <div
                              className={`text-[11px] font-bold ${
                                isProfit ? 'text-emerald-400/90' : 'text-rose-400/90'
                              }`}
                            >
                              {isProfit ? '+' : ''}{pos.roe.toFixed(2)}%
                            </div>
                          </>
                        ) : (
                          <span className="text-[10px] text-gray-500">Calculating</span>
                        )}
                      </td>

                      {/* TP / SL */}
                      <td className="px-3.5 py-3 font-mono text-[10px]">
                        <div className="flex items-center gap-2">
                          <div className="space-y-0.5">
                            {pos.tp ? (
                              <div
                                className={`flex items-center gap-1 ${
                                  pos.tpHit ? 'text-emerald-400 font-bold' : 'text-emerald-400/80'
                                }`}
                              >
                                <span>TP: ${formatPrice(pos.tp)}</span>
                                {pos.tpPnl !== null && (
                                  <span className="text-emerald-300 font-semibold">
                                    ({pos.tpPnl >= 0 ? '+' : ''}${pos.tpPnl.toFixed(2)})
                                  </span>
                                )}
                                {pos.tpHit && (
                                  <span className="text-[8px] bg-emerald-500 text-black px-1 rounded font-bold">
                                    Hit
                                  </span>
                                )}
                              </div>
                            ) : null}
                            {pos.sl ? (
                              <div
                                className={`flex items-center gap-1 ${
                                  pos.slHit ? 'text-rose-400 font-bold' : 'text-rose-400/80'
                                }`}
                              >
                                <span>SL: ${formatPrice(pos.sl)}</span>
                                {pos.slPnl !== null && (
                                  <span className="text-rose-300 font-semibold">
                                    ({pos.slPnl >= 0 ? '+' : ''}${pos.slPnl.toFixed(2)})
                                  </span>
                                )}
                                {pos.slHit && (
                                  <span className="text-[8px] bg-rose-500 text-white px-1 rounded font-bold">
                                    Hit
                                  </span>
                                )}
                              </div>
                            ) : null}
                            {!pos.tp && !pos.sl && <span className="text-gray-500">—</span>}
                          </div>

                          {isAdmin && (
                            <button
                              onClick={() => openEditTpSlModal(pos)}
                              title="Edit TP / SL"
                              className="p-1 rounded bg-[#1e2230] hover:bg-[#2a2f45] text-gray-400 hover:text-amber-400 transition shrink-0 ml-1"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Actions (Available to BOTH Trader & Admin) */}
                      <td className="px-3.5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleClosePosition(pos)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-xs font-bold transition flex items-center gap-1 shadow-sm hover:scale-105 active:scale-95"
                            title="Close position immediately at market price"
                          >
                            <X className="w-3.5 h-3.5" /> Close
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeletePosition(pos.id)}
                              className="p-1 rounded hover:bg-rose-500/20 text-gray-500 hover:text-rose-400 transition"
                              title="Delete position"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards View */}
          <div className="md:hidden space-y-2.5">
            {calculatedPositions.map((pos) => {
              const isProfit = pos.pnl >= 0;
              return (
                <div
                  key={pos.id}
                  className="bg-[#12141c] border border-[#1e2230] rounded-2xl p-3.5 space-y-2.5 overflow-hidden"
                >
                  {/* Card Header: Symbol, Side, Leverage, Actions */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span
                        className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                          pos.side === 'LONG'
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                            : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        }`}
                      >
                        {pos.side}
                      </span>
                      <span className="font-extrabold text-white text-sm font-mono truncate">{pos.symbol}</span>
                      <span className="text-[10px] font-bold text-amber-400 px-1 py-0.5 rounded bg-[#1e2230]">
                        {pos.leverage}x
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleClosePosition(pos)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1 transition"
                      >
                        <X className="w-3 h-3" /> Close
                      </button>
                      {isAdmin && (
                        <button
                          onClick={() => handleDeletePosition(pos.id)}
                          className="p-1 text-gray-500 hover:text-rose-400 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Warning if Symbol is Not on Exchange */}
                  {!pos.hasLivePrice && (
                    <div className="bg-amber-500/10 border border-amber-500/30 p-2 rounded-xl text-[10px] text-amber-300">
                      Pending live market feed for "{pos.symbol}".
                    </div>
                  )}

                  {/* PnL and ROE Display Box */}
                  <div className="grid grid-cols-2 gap-2 bg-[#171a26] border border-[#23283a] rounded-xl p-2.5 overflow-hidden">
                    <div className="min-w-0">
                      <span className="text-[9px] text-gray-400 uppercase font-bold block truncate">
                        Unrealized PnL
                      </span>
                      <div
                        className={`text-base font-black font-mono truncate mt-0.5 ${
                          isProfit ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {pos.hasLivePrice ? `${isProfit ? '+' : ''}$${pos.pnl.toFixed(2)}` : '—'}
                      </div>
                    </div>
                    <div className="text-right min-w-0">
                      <span className="text-[9px] text-gray-400 uppercase font-bold block truncate">
                        ROE
                      </span>
                      <div
                        className={`text-base font-black font-mono truncate mt-0.5 ${
                          isProfit ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {pos.hasLivePrice ? `${isProfit ? '+' : ''}${pos.roe.toFixed(2)}%` : '—'}
                      </div>
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                    <div className="bg-[#171922] p-2 rounded-xl overflow-hidden">
                      <span className="text-[9px] text-gray-400 block font-sans truncate">Entry Price</span>
                      <span className="text-white font-bold truncate block">${formatPrice(pos.entryPrice)}</span>
                    </div>

                    <div className="bg-[#171922] p-2 rounded-xl overflow-hidden">
                      <span className="text-[9px] text-gray-400 block font-sans truncate">Live Price</span>
                      <span
                        className={`font-bold truncate block ${
                          pos.trend === 'up'
                            ? 'text-emerald-400'
                            : pos.trend === 'down'
                            ? 'text-rose-400'
                            : 'text-white'
                        }`}
                      >
                        {pos.hasLivePrice ? `$${formatPrice(pos.mark)}` : 'Pending...'}
                      </span>
                    </div>

                    <div className="bg-[#171922] p-2 rounded-xl overflow-hidden">
                      <span className="text-[9px] text-gray-400 block font-sans truncate">Margin</span>
                      <span className="text-gray-200 truncate block">${pos.margin.toFixed(2)}</span>
                    </div>

                    <div className="bg-[#171922] p-2 rounded-xl overflow-hidden">
                      <span className="text-[9px] text-gray-400 block font-sans truncate">Est. Liq</span>
                      <span className="text-amber-400 truncate block">${formatPrice(pos.liq)}</span>
                    </div>
                  </div>

                  {/* TP / SL if present */}
                  <div className="flex items-center gap-1.5 text-[10px] font-mono">
                    <div className="flex-1 flex gap-1.5 min-w-0">
                      {pos.tp ? (
                        <div className="flex flex-col flex-1 bg-emerald-500/10 border border-emerald-500/30 p-1.5 rounded-lg text-emerald-400 min-w-0">
                          <span className="truncate">TP: ${formatPrice(pos.tp)}</span>
                          {pos.tpPnl !== null && (
                            <span className="text-[9px] font-bold text-emerald-300 truncate">
                              Est. {pos.tpPnl >= 0 ? '+' : ''}${pos.tpPnl.toFixed(2)}
                            </span>
                          )}
                        </div>
                      ) : null}
                      {pos.sl ? (
                        <div className="flex flex-col flex-1 bg-rose-500/10 border border-rose-500/30 p-1.5 rounded-lg text-rose-400 min-w-0">
                          <span className="truncate">SL: ${formatPrice(pos.sl)}</span>
                          {pos.slPnl !== null && (
                            <span className="text-[9px] font-bold text-rose-300 truncate">
                              Est. {pos.slPnl >= 0 ? '+' : ''}${pos.slPnl.toFixed(2)}
                            </span>
                          )}
                        </div>
                      ) : null}
                      {!pos.tp && !pos.sl && (
                        <div className="flex-1 bg-[#171922] p-1.5 rounded-lg text-gray-500 text-center">
                          No TP / SL Set
                        </div>
                      )}
                    </div>

                    {isAdmin && (
                      <button
                        onClick={() => openEditTpSlModal(pos)}
                        title="Edit TP / SL"
                        className="p-2 rounded-xl bg-[#1e2230] hover:bg-[#2a2f45] text-gray-400 hover:text-amber-400 transition shrink-0 flex items-center justify-center border border-[#2a2d40]"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Quick Full-Width Action Button for Mobile Screens */}
                  <button
                    onClick={() => handleClosePosition(pos)}
                    className="w-full mt-2 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 text-amber-300 border border-amber-500/40 font-extrabold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.98] shadow-sm"
                  >
                    <X className="w-4 h-4" /> Close Position (Market)
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* EDIT TP / SL MODAL (BINANCE STYLE) */}
      {editingPosition && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#12141c] border border-[#262a40] rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#1e2230]">
              <div className="flex items-center gap-2">
                <span
                  className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                    editingPosition.side === 'LONG'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                  }`}
                >
                  {editingPosition.side}
                </span>
                <span className="font-bold text-white font-mono text-sm">{editingPosition.symbol}</span>
                <span className="text-[10px] text-amber-400 font-semibold px-1 rounded bg-[#1e2230]">
                  {editingPosition.leverage}x
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingPosition(null)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#1e2230] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Position Info Strip */}
            <div className="grid grid-cols-2 gap-2 bg-[#0a0b0f] p-2.5 rounded-xl border border-[#1e2030] text-xs font-mono">
              <div>
                <span className="text-[10px] text-gray-500 block">Entry Price</span>
                <span className="text-white font-bold">${formatPrice(editingPosition.entryPrice)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-gray-500 block">Mark Price</span>
                <span className="text-emerald-400 font-bold">${formatPrice(editingPosition.mark)}</span>
              </div>
            </div>

            <form onSubmit={handleSaveTpSl} className="space-y-3.5">
              {/* Take Profit (TP) */}
              <div className="bg-[#141724] border border-emerald-500/30 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    Take Profit (TP)
                  </label>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-gray-400">Quick:</span>
                    {[5, 10, 20].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => handleEditTpDollar(amt.toString())}
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition ${
                          editTpDollar === amt.toString()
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
                        type="text"
                        inputMode="decimal"
                        placeholder="e.g. 10.00"
                        value={editTpDollar}
                        onChange={(e) => handleEditTpDollar(e.target.value.replace(/[^0-9.]/g, ''))}
                        className="w-full bg-[#0a0b0f] border border-[#1e2030] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none font-mono"
                      />
                      <span className="absolute right-2 top-1.5 text-[10px] font-bold text-emerald-400">USD</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 block mb-1">TP Price ($)</label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="e.g. 98500"
                        value={editTp}
                        onChange={(e) => handleEditTpPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                        className="w-full bg-[#0a0b0f] border border-[#1e2030] focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none font-mono"
                      />
                    </div>
                  </div>
                </div>
                {editTp && !isNaN(parseFloat(editTp)) && editingPosition.entryPrice > 0 && (
                  <div className="text-[10px] text-emerald-400 font-mono mt-1.5 flex items-center justify-between">
                    <span>
                      Est. Profit:{' '}
                      <b>
                        {(() => {
                          const tpVal = parseFloat(editTp);
                          const szC = (editingPosition.margin * editingPosition.leverage) / editingPosition.entryPrice;
                          const pnl = editingPosition.side === 'LONG'
                            ? (tpVal - editingPosition.entryPrice) * szC
                            : (editingPosition.entryPrice - tpVal) * szC;
                          return `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`;
                        })()}
                      </b>
                    </span>
                    <span className="text-gray-500">{editingPosition.side === 'LONG' ? '> Entry' : '< Entry'}</span>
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
                    <span className="text-[10px] text-gray-400">Quick:</span>
                    {[1, 2, 5].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => handleEditSlDollar(amt.toString())}
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition ${
                          editSlDollar === amt.toString()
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
                        type="text"
                        inputMode="decimal"
                        placeholder="e.g. 2.00"
                        value={editSlDollar}
                        onChange={(e) => handleEditSlDollar(e.target.value.replace(/[^0-9.]/g, ''))}
                        className="w-full bg-[#0a0b0f] border border-[#1e2030] focus:border-rose-500 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none font-mono"
                      />
                      <span className="absolute right-2 top-1.5 text-[10px] font-bold text-rose-400">USD</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 block mb-1">SL Price ($)</label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="e.g. 92000"
                        value={editSl}
                        onChange={(e) => handleEditSlPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                        className="w-full bg-[#0a0b0f] border border-[#1e2030] focus:border-rose-500 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none font-mono"
                      />
                    </div>
                  </div>
                </div>
                {editSl && !isNaN(parseFloat(editSl)) && editingPosition.entryPrice > 0 && (
                  <div className="text-[10px] text-rose-400 font-mono mt-1.5 flex items-center justify-between">
                    <span>
                      Est. Loss:{' '}
                      <b>
                        {(() => {
                          const slVal = parseFloat(editSl);
                          const szC = (editingPosition.margin * editingPosition.leverage) / editingPosition.entryPrice;
                          const pnl = editingPosition.side === 'LONG'
                            ? (slVal - editingPosition.entryPrice) * szC
                            : (editingPosition.entryPrice - slVal) * szC;
                          return `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`;
                        })()}
                      </b>
                    </span>
                    <span className="text-gray-500">{editingPosition.side === 'LONG' ? '< Entry' : '> Entry'}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1e2230]">
                <button
                  type="button"
                  onClick={() => setEditingPosition(null)}
                  className="px-3.5 py-2 rounded-xl text-xs text-gray-400 hover:text-white bg-[#1e2030] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTpSl}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 transition disabled:opacity-50"
                >
                  {savingTpSl ? 'Saving...' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
