import React, { useMemo } from 'react';
import { useBinancePrices, normalizeSymbol } from '../services/useBinancePrices';
import { 
  TrendingUp, TrendingDown, Activity, AlertCircle, 
  Trash2, Plus, Zap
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
              reason: triggerType === 'TP' ? 'Take Profit (TP) Hit' : 'Stop Loss (SL) Triggered',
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
    if (!confirm(`Are you sure you want to close ${pos.symbol} position at $${pos.mark.toFixed(2)}? Realized PnL will be settled to available balance.`)) {
      return;
    }
    try {
      const res = await API.patch(`/admin/live-positions/${pos.id}/close`, { closePrice: pos.mark, reason: 'Closed manually by admin' });
      const pnl = res.data?.pnl ?? 0;
      toast.success(`Position closed! ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)} settled to balance.`);
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Failed to close position');
    }
  };

  const handleDeletePosition = async (id: string) => {
    if (!confirm('Are you sure you want to delete this position?')) {
      return;
    }
    try {
      await API.delete(`/admin/live-positions/${id}`);
      toast.success('Position deleted');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Failed to delete position');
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
              <span>Binance Live Execution</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                {sourceName}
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
              ? 'Click the button above to open a live Binance Futures position for this investor.'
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
                  {isAdmin && <th className="px-3.5 py-2.5 text-right">Action</th>}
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
                      <td className="px-3.5 py-3 font-mono text-[10px] space-y-0.5">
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
                      </td>

                      {/* Admin Actions */}
                      {isAdmin && (
                        <td className="px-3.5 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => handleClosePosition(pos)}
                              className="px-2 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-[10px] font-semibold transition"
                            >
                              Close
                            </button>
                            <button
                              onClick={() => handleDeletePosition(pos.id)}
                              className="p-1 rounded hover:bg-rose-500/20 text-gray-500 hover:text-rose-400 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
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

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleClosePosition(pos)}
                          className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[10px] font-semibold"
                        >
                          Close
                        </button>
                        <button
                          onClick={() => handleDeletePosition(pos.id)}
                          className="p-1 text-gray-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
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
                  {(pos.tp || pos.sl) && (
                    <div className="flex gap-1.5 text-[10px] font-mono">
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
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
