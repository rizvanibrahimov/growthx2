import { useEffect, useState, useRef, useCallback } from 'react';

export interface PriceMap {
  [symbol: string]: number;
}

export interface TrendMap {
  [symbol: string]: 'up' | 'down';
}

// Multi-source REST endpoints matching index (2).html
const REST_SOURCES = [
  {
    url: 'https://fapi.binance.com/fapi/v1/ticker/price',
    parse: (d: any[]) => {
      const o: PriceMap = {};
      if (Array.isArray(d)) {
        d.forEach(x => {
          const p = parseFloat(x.price);
          if (x.symbol && !isNaN(p) && p > 0) o[x.symbol.toUpperCase()] = p;
        });
      }
      return o;
    }
  },
  {
    url: 'https://data-api.binance.vision/api/v3/ticker/price',
    parse: (d: any[]) => {
      const o: PriceMap = {};
      if (Array.isArray(d)) {
        d.forEach(x => {
          const p = parseFloat(x.price);
          if (x.symbol && !isNaN(p) && p > 0) o[x.symbol.toUpperCase()] = p;
        });
      }
      return o;
    }
  },
  {
    url: 'https://api.bybit.com/v5/market/tickers?category=linear',
    parse: (d: any) => {
      const o: PriceMap = {};
      const list = d?.result?.list;
      if (Array.isArray(list)) {
        list.forEach(x => {
          const p = parseFloat(x.lastPrice || x.markPrice);
          if (x.symbol && !isNaN(p) && p > 0) o[x.symbol.toUpperCase()] = p;
        });
      }
      return o;
    }
  },
  {
    url: 'https://api.binance.com/api/v3/ticker/price',
    parse: (d: any[]) => {
      const o: PriceMap = {};
      if (Array.isArray(d)) {
        d.forEach(x => {
          const p = parseFloat(x.price);
          if (x.symbol && !isNaN(p) && p > 0) o[x.symbol.toUpperCase()] = p;
        });
      }
      return o;
    }
  }
];

export function normalizeSymbol(s: string): string {
  if (!s) return '';
  let clean = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean.endsWith('USDT') && !clean.endsWith('BUSD')) {
    clean += 'USDT';
  }
  return clean;
}

export function useBinancePrices(activeSymbols: string[] = []) {
  const [prices, setPrices] = useState<PriceMap>({});
  const [trends, setTrends] = useState<TrendMap>({});
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [sourceName, setSourceName] = useState<string>('Connecting...');

  const prevPricesRef = useRef<PriceMap>({});
  const wsMarkRef = useRef<WebSocket | null>(null);
  const wsFastRef = useRef<WebSocket | null>(null);
  const pollTimerRef = useRef<any>(null);
  const restIdxRef = useRef<number>(0);
  const activeSymbolsRef = useRef<string[]>(activeSymbols);

  useEffect(() => {
    activeSymbolsRef.current = activeSymbols;
  }, [activeSymbols]);

  // Update prices and compute flash trends
  const updatePricesBatch = useCallback((newPricesMap: PriceMap, source: string) => {
    if (!newPricesMap || Object.keys(newPricesMap).length === 0) return;

    setPrices(prev => {
      const updated = { ...prev };
      const newTrends: TrendMap = {};
      let changed = false;

      for (const [rawSym, p] of Object.entries(newPricesMap)) {
        const sym = normalizeSymbol(rawSym);
        if (p > 0) {
          const oldP = prevPricesRef.current[sym];
          if (oldP && p > oldP) newTrends[sym] = 'up';
          else if (oldP && p < oldP) newTrends[sym] = 'down';

          if (updated[sym] !== p) {
            updated[sym] = p;
            changed = true;
          }
          prevPricesRef.current[sym] = p;
        }
      }

      if (Object.keys(newTrends).length > 0) {
        setTrends(tPrev => ({ ...tPrev, ...newTrends }));
      }

      if (changed) {
        setIsConnected(true);
        setSourceName(source);
      }
      return changed ? updated : prev;
    });
  }, []);

  // Poll one REST source
  const pollNextRest = useCallback(async () => {
    const src = REST_SOURCES[restIdxRef.current];
    try {
      const res = await fetch(src.url, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const mapped = src.parse(data);
      if (Object.keys(mapped).length > 0) {
        updatePricesBatch(mapped, 'REST API');
      } else {
        throw new Error('Empty data');
      }
    } catch (e) {
      // rotate to next source
      restIdxRef.current = (restIdxRef.current + 1) % REST_SOURCES.length;
    }
  }, [updatePricesBatch]);

  // On-demand fetch for modal
  const fetchPriceOnce = useCallback(async (sym: string): Promise<number | null> => {
    const s = normalizeSymbol(sym);
    const urls = [
      `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${s}`,
      `https://data-api.binance.vision/api/v3/ticker/price?symbol=${s}`,
      `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${s}`,
      `https://api.binance.com/api/v3/ticker/price?symbol=${s}`
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) continue;
        const d = await res.json();
        let p = parseFloat(d.price);
        if (isNaN(p) && d.result?.list?.[0]) {
          p = parseFloat(d.result.list[0].lastPrice);
        }
        if (!isNaN(p) && p > 0) {
          updatePricesBatch({ [s]: p }, 'Single Price');
          return p;
        }
      } catch (e) {
        // try next
      }
    }
    return null;
  }, [updatePricesBatch]);

  useEffect(() => {
    let unmounted = false;

    // Immediately poll REST once on mount so prices appear instantly!
    pollNextRest();

    // Start background REST interval every 2.5s as rock-solid guaranteed fallback
    pollTimerRef.current = setInterval(() => {
      if (!unmounted) pollNextRest();
    }, 2500);

    // Also connect to Binance Futures Mark Price WebSocket
    const connectMarkWs = () => {
      try {
        const ws = new WebSocket('wss://fstream.binance.com/ws/!markPrice@arr@1s');
        wsMarkRef.current = ws;

        ws.onopen = () => {
          if (unmounted) return;
          setIsConnected(true);
          setSourceName('Binance WS Live');
        };

        ws.onmessage = (event) => {
          if (unmounted) return;
          try {
            const list = JSON.parse(event.data);
            if (!Array.isArray(list)) return;
            const batch: PriceMap = {};
            for (let i = 0; i < list.length; i++) {
              const item = list[i];
              if (item.s && item.p) {
                batch[item.s] = parseFloat(item.p);
              }
            }
            updatePricesBatch(batch, 'Binance WS Live');
          } catch (e) {}
        };

        ws.onerror = () => {};
        ws.onclose = () => {
          if (unmounted) return;
          setTimeout(() => {
            if (!unmounted) connectMarkWs();
          }, 5000);
        };
      } catch (e) {}
    };

    connectMarkWs();

    return () => {
      unmounted = true;
      if (wsMarkRef.current) wsMarkRef.current.close();
      if (wsFastRef.current) wsFastRef.current.close();
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [pollNextRest, updatePricesBatch]);

  return { prices, trends, isConnected, sourceName, fetchPriceOnce };
}
