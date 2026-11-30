import React, { useMemo, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';

interface BalanceChartProps {
  balanceHistory: Array<{
    id: string;
    action: string;
    amount: number;
    balanceBefore: number;
    balanceAfter: number;
    reason?: string;
    createdAt: string;
  }>;
  currentBalance: number;
}

type TimeRange = '24H' | '1W' | '1M' | '6M' | 'ALL';

export const BalanceChart: React.FC<BalanceChartProps> = ({ balanceHistory, currentBalance }) => {
  const [range, setRange] = useState<TimeRange>('1M');

  const filteredData = useMemo(() => {
    if (!balanceHistory || balanceHistory.length === 0) {
      return [{ time: Date.now(), balance: currentBalance, label: 'Now' }];
    }

    const now = Date.now();
    const rangeMs: Record<TimeRange, number> = {
      '24H': 24 * 60 * 60 * 1000,
      '1W': 7 * 24 * 60 * 60 * 1000,
      '1M': 30 * 24 * 60 * 60 * 1000,
      '6M': 180 * 24 * 60 * 60 * 1000,
      'ALL': Infinity,
    };

    const cutoff = rangeMs[range] === Infinity ? 0 : now - rangeMs[range];

    // Sort ascending by date
    const sorted = [...balanceHistory]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    // Build ALL balance points (each entry = one point using balanceAfter)
    // Skip entries where balanceAfter is 0 at the very start (pre-deposit)
    const allPoints: Array<{ time: number; balance: number }> = [];
    let foundNonZero = false;

    for (const entry of sorted) {
      if (!foundNonZero && entry.balanceAfter <= 0) continue;
      foundNonZero = true;
      allPoints.push({
        time: new Date(entry.createdAt).getTime(),
        balance: entry.balanceAfter,
      });
    }

    if (allPoints.length === 0) {
      return [{ time: now, balance: currentBalance, label: 'Now' }];
    }

    // Filter by time range
    const inRange = allPoints.filter(p => p.time >= cutoff);

    // Find the starting balance: last point before cutoff, or first point in range
    const beforeCutoff = allPoints.filter(p => p.time < cutoff);
    const startBal = beforeCutoff.length > 0
      ? beforeCutoff[beforeCutoff.length - 1].balance
      : inRange.length > 0 ? inRange[0].balance : currentBalance;

    // Build final chart points
    const points: Array<{ time: number; balance: number; label: string }> = [];

    // Starting anchor point
    const startTime = cutoff > 0 ? cutoff : allPoints[0].time;
    points.push({ time: startTime, balance: startBal, label: formatLabel(new Date(startTime), range) });

    // Add all in-range points
    for (const p of inRange) {
      points.push({ time: p.time, balance: p.balance, label: formatLabel(new Date(p.time), range) });
    }

    // End with current balance
    points.push({ time: now, balance: currentBalance, label: 'Now' });

    // Deduplicate labels that are too close
    return dedupeLabels(points);
  }, [balanceHistory, currentBalance, range]);

  const balances = filteredData.map(d => d.balance);
  const minBal = Math.min(...balances);
  const maxBal = Math.max(...balances);
  const spread = maxBal - minBal;
  const yMin = Math.max(0, Math.floor(minBal - spread * 0.15));
  const yMax = Math.ceil(maxBal + spread * 0.15) || Math.ceil(currentBalance * 1.1) || 10;

  const startBalance = filteredData[0]?.balance || 0;
  const endBalance = filteredData[filteredData.length - 1]?.balance || currentBalance;
  const pnlChange = endBalance - startBalance;
  const pnlPercent = startBalance > 0 ? (pnlChange / startBalance) * 100 : 0;
  const isPositive = pnlChange >= 0;

  const gradientColor = isPositive ? '#10b981' : '#ef4444';
  const gradientId = `balGrad_${isPositive ? 'up' : 'dn'}`;

  return (
    <div className="bg-[#12141c] border border-[#1e2230] rounded-2xl p-3 sm:p-4 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white">Portfolio Equity</h3>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="text-lg font-bold font-mono text-white">
              ${currentBalance.toFixed(2)}
            </span>
            <span className={`text-xs font-bold font-mono px-1.5 py-0.5 rounded ${
              isPositive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
            }`}>
              {isPositive ? '+' : ''}{pnlChange.toFixed(2)}$ ({isPositive ? '+' : ''}{pnlPercent.toFixed(1)}%)
            </span>
          </div>
        </div>

        {/* Time Range Tabs */}
        <div className="flex gap-0.5 bg-[#0a0b0f] rounded-xl p-0.5 border border-[#1e2230] self-start sm:self-auto shrink-0">
          {(['24H', '1W', '1M', '6M', 'ALL'] as TimeRange[]).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`text-[10px] font-bold px-2 py-1 rounded-lg transition ${
                range === r
                  ? 'bg-[#1e2230] text-white shadow-sm'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Chart */}
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={filteredData} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={gradientColor} stopOpacity={0.3} />
                <stop offset="100%" stopColor={gradientColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e2230" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: '#6b7280', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[yMin, yMax]}
              tick={{ fill: '#6b7280', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={50}
              tickFormatter={(v: number) => `$${v.toFixed(0)}`}
            />
            <Tooltip
              contentStyle={{
                background: '#1a1d2e',
                border: '1px solid #2a2d40',
                borderRadius: '12px',
                fontSize: '11px',
                color: '#fff',
                boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
              }}
              labelStyle={{ color: '#9ca3af', fontSize: '10px' }}
              formatter={(value: number) => [`${value.toFixed(2)}`, 'Balance']}
            />
            <Area
              type="monotone"
              dataKey="balance"
              stroke={gradientColor}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              dot={false}
              activeDot={{ r: 4, stroke: gradientColor, strokeWidth: 2, fill: '#12141c' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

function formatLabel(d: Date, range: TimeRange): string {
  if (range === '24H') {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (range === '1W') {
    return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function dedupeLabels(points: Array<{ time: number; balance: number; label: string }>) {
  // Keep all data but make sure consecutive duplicate labels show unique
  const seen: Record<string, number> = {};
  return points.map(p => {
    if (p.label === 'Now' || p.label === 'Şimdi') return p;
    seen[p.label] = (seen[p.label] || 0) + 1;
    if (seen[p.label] > 1) {
      const d = new Date(p.time);
      return { ...p, label: `${p.label} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}` };
    }
    return p;
  });
}
