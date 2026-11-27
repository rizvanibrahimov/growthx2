import prisma from '../prisma';
import { closeLivePosition } from './positionClose';

let isRunning = false;

export async function checkOpenPositionsTPSL() {
  if (isRunning) return;
  isRunning = true;
  try {
    const openPositions = await prisma.livePosition.findMany({
      where: {
        status: 'OPEN',
        OR: [
          { tp: { not: null } },
          { sl: { not: null } },
        ],
      },
    });

    if (openPositions.length === 0) return;

    // Fetch prices from public Binance endpoints (high availability)
    const endpoints = [
      'https://data-api.binance.vision/api/v3/ticker/price',
      'https://fapi.binance.com/fapi/v1/ticker/price',
      'https://api.binance.com/api/v3/ticker/price',
    ];

    let priceMap: Map<string, number> | null = null;

    for (const url of endpoints) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data: any = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          priceMap = new Map();
          for (const item of data) {
            const p = parseFloat(item.price);
            if (item.symbol && !isNaN(p) && p > 0) {
              priceMap.set(item.symbol.toUpperCase().replace(/[^A-Z0-9]/g, ''), p);
            }
          }
          break;
        }
      } catch (err) {}
    }

    if (!priceMap || priceMap.size === 0) return;

    for (const pos of openPositions) {
      const sym = pos.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const mark = priceMap.get(sym);
      if (!mark || mark <= 0) continue;

      if (pos.side === 'LONG') {
        if (pos.tp && mark >= pos.tp) {
          console.log(`[TPSL] Triggered LONG TP for ${pos.symbol} at ${mark} (target: ${pos.tp})`);
          await closeLivePosition(pos.id, pos.tp, 'Take Profit (TP) Triggered');
        } else if (pos.sl && mark <= pos.sl) {
          console.log(`[TPSL] Triggered LONG SL for ${pos.symbol} at ${mark} (target: ${pos.sl})`);
          await closeLivePosition(pos.id, pos.sl, 'Stop Loss (SL) Triggered');
        }
      } else {
        if (pos.tp && mark <= pos.tp) {
          console.log(`[TPSL] Triggered SHORT TP for ${pos.symbol} at ${mark} (target: ${pos.tp})`);
          await closeLivePosition(pos.id, pos.tp, 'Take Profit (TP) Triggered');
        } else if (pos.sl && mark >= pos.sl) {
          console.log(`[TPSL] Triggered SHORT SL for ${pos.symbol} at ${mark} (target: ${pos.sl})`);
          await closeLivePosition(pos.id, pos.sl, 'Stop Loss (SL) Triggered');
        }
      }
    }
  } catch (e) {
    // silent
  } finally {
    isRunning = false;
  }
}

export function startTPSLWatcher(intervalMs = 3000) {
  // Run once immediately
  checkOpenPositionsTPSL();
  setInterval(checkOpenPositionsTPSL, intervalMs);
}
