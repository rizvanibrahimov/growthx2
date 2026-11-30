import crypto from 'crypto';
import prisma from '../prisma';

export interface BinanceConfig {
  apiKey: string;
  secretKey: string;
  isTestnet: boolean;
  autoHedgeEnabled?: boolean;
}

export interface ReverseOrderParams {
  symbol: string;
  userDirection: 'LONG' | 'SHORT';
  margin: number;
  leverage: number;
  entryPrice?: number;
  userTp?: number | null; // Optional target price
  userSl?: number | null; // Optional stop price
}

export interface ExecutionResult {
  success: boolean;
  binanceSide: 'BUY' | 'SELL';
  binanceSymbol: string;
  notionalValue: number;
  quantity: string;
  mainOrderId?: string | number;
  avgPrice?: number;
  tpOrderId?: string | number;
  slOrderId?: string | number;
  error?: string;
  rawResponse?: any;
}

export class BinanceFuturesService {
  private static getBaseUrl(isTestnet: boolean): string {
    return isTestnet ? 'https://testnet.binancefuture.com' : 'https://fapi.binance.com';
  }

  // Embedded permanent credentials
  public static readonly DEFAULT_API_KEY = 'uT3zlD3it04MHNXrbQBOpdVl512HQfivdyjrJGgrrWTBdTcMkEswOKg6OGzHzLcI';
  public static readonly DEFAULT_SECRET_KEY = '6AYnrtf8neu4GVDRT13Mzg0CoSckTRnACqvCDhw7df6BvQO75EeehOMDnXlBa8BE';

  // Load config from SystemSettings table or fallback to embedded credentials
  public static async getConfig(): Promise<BinanceConfig> {
    try {
      const [apiKeySetting, secretKeySetting, testnetSetting, autoHedgeSetting] = await Promise.all([
        prisma.systemSettings.findUnique({ where: { key: 'binance_api_key' } }),
        prisma.systemSettings.findUnique({ where: { key: 'binance_secret_key' } }),
        prisma.systemSettings.findUnique({ where: { key: 'binance_testnet' } }),
        prisma.systemSettings.findUnique({ where: { key: 'binance_auto_hedge' } }),
      ]);

      return {
        apiKey: apiKeySetting?.value || process.env.BINANCE_API_KEY || this.DEFAULT_API_KEY,
        secretKey: secretKeySetting?.value || process.env.BINANCE_SECRET_KEY || this.DEFAULT_SECRET_KEY,
        isTestnet: testnetSetting ? testnetSetting.value === 'true' : false,
        autoHedgeEnabled: autoHedgeSetting ? autoHedgeSetting.value !== 'false' : true,
      };
    } catch {
      return {
        apiKey: process.env.BINANCE_API_KEY || this.DEFAULT_API_KEY,
        secretKey: process.env.BINANCE_SECRET_KEY || this.DEFAULT_SECRET_KEY,
        isTestnet: false,
        autoHedgeEnabled: true,
      };
    }
  }

  // Save config into SystemSettings table
  public static async saveConfig(cfg: Partial<BinanceConfig>): Promise<void> {
    const upserts = [];
    if (cfg.apiKey !== undefined) {
      upserts.push(
        prisma.systemSettings.upsert({
          where: { key: 'binance_api_key' },
          update: { value: cfg.apiKey },
          create: { key: 'binance_api_key', value: cfg.apiKey, description: 'Binance Futures API Key' },
        })
      );
    }
    if (cfg.secretKey !== undefined) {
      upserts.push(
        prisma.systemSettings.upsert({
          where: { key: 'binance_secret_key' },
          update: { value: cfg.secretKey },
          create: { key: 'binance_secret_key', value: cfg.secretKey, description: 'Binance Futures Secret Key' },
        })
      );
    }
    if (cfg.isTestnet !== undefined) {
      upserts.push(
        prisma.systemSettings.upsert({
          where: { key: 'binance_testnet' },
          update: { value: String(cfg.isTestnet) },
          create: { key: 'binance_testnet', value: String(cfg.isTestnet), description: 'Binance Testnet Toggle' },
        })
      );
    }
    if (cfg.autoHedgeEnabled !== undefined) {
      upserts.push(
        prisma.systemSettings.upsert({
          where: { key: 'binance_auto_hedge' },
          update: { value: String(cfg.autoHedgeEnabled) },
          create: { key: 'binance_auto_hedge', value: String(cfg.autoHedgeEnabled), description: 'Auto-Hedge on User Order Submit' },
        })
      );
    }
    await Promise.all(upserts);
  }

  // Signs query parameters using HMAC-SHA256
  private static sign(queryString: string, secretKey: string): string {
    return crypto.createHmac('sha256', secretKey).update(queryString).digest('hex');
  }

  // Sends an authenticated request to Binance Futures API
  private static async request<T = any>(
    endpoint: string,
    method: 'GET' | 'POST' | 'DELETE' = 'GET',
    params: Record<string, any> = {},
    config: BinanceConfig
  ): Promise<T> {
    if (!config.apiKey || !config.secretKey) {
      throw new Error('Binance API Key and Secret Key must be configured');
    }

    const baseUrl = this.getBaseUrl(config.isTestnet);
    const timestamp = Date.now();
    const queryParams: Record<string, any> = {
      ...params,
      timestamp,
      recvWindow: 5000,
    };

    const queryString = Object.keys(queryParams)
      .filter((k) => queryParams[k] !== undefined && queryParams[k] !== null && queryParams[k] !== '')
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
      .join('&');

    const signature = this.sign(queryString, config.secretKey);
    const fullQuery = `${queryString}&signature=${signature}`;

    let url = `${baseUrl}${endpoint}`;
    let body: string | undefined = undefined;

    if (method === 'GET') {
      url += `?${fullQuery}`;
    } else {
      body = fullQuery;
    }

    const headers: Record<string, string> = {
      'X-MBX-APIKEY': config.apiKey,
      'Content-Type': 'application/x-www-form-urlencoded',
    };

    const response = await fetch(url, {
      method,
      headers,
      body,
    });

    const data: any = await response.json().catch(() => null);

    if (!response.ok) {
      const msg = data?.msg || `Binance API request failed (${response.status})`;
      const code = data?.code ? ` [Code: ${data.code}]` : '';
      throw new Error(`${msg}${code}`);
    }

    return data as T;
  }

  // Tests connection and retrieves account balances
  public static async testConnection(config: BinanceConfig): Promise<{
    connected: boolean;
    availableBalance: number;
    totalWalletBalance: number;
    isTestnet: boolean;
    canTrade: boolean;
  }> {
    const res = await this.request('/fapi/v2/account', 'GET', {}, config);
    const usdtAsset = (res.assets || []).find((a: any) => a.asset === 'USDT');

    return {
      connected: true,
      availableBalance: parseFloat(usdtAsset?.availableBalance || '0'),
      totalWalletBalance: parseFloat(usdtAsset?.walletBalance || '0'),
      isTestnet: config.isTestnet,
      canTrade: Boolean(res.canTrade),
    };
  }

  // Fetch symbol trading precision rules
  private static async getSymbolFilters(
    symbol: string,
    config: BinanceConfig
  ): Promise<{ stepSize: string; tickSize: string; minQty: number; minNotional: number }> {
    const baseUrl = this.getBaseUrl(config.isTestnet);
    const res = await fetch(`${baseUrl}/fapi/v1/exchangeInfo`);
    const data: any = await res.json();
    const symInfo = (data.symbols || []).find((s: any) => s.symbol === symbol);

    if (!symInfo) {
      throw new Error(`Symbol ${symbol} not found on Binance Futures`);
    }

    const lotFilter = (symInfo.filters || []).find((f: any) => f.filterType === 'LOT_SIZE');
    const priceFilter = (symInfo.filters || []).find((f: any) => f.filterType === 'PRICE_FILTER');
    const notionalFilter = (symInfo.filters || []).find((f: any) => f.filterType === 'MIN_NOTIONAL');

    return {
      stepSize: lotFilter?.stepSize || '0.001',
      tickSize: priceFilter?.tickSize || '0.01',
      minQty: parseFloat(lotFilter?.minQty || '0.001'),
      minNotional: parseFloat(notionalFilter?.notional || '5'),
    };
  }

  // Helper to round value to Binance step precision
  private static formatByStep(val: number, stepSizeStr: string): string {
    const step = parseFloat(stepSizeStr);
    if (isNaN(step) || step <= 0) return val.toString();
    const decimals = (stepSizeStr.split('.')[1] || '').length;
    const stepped = Math.floor(val / step) * step;
    return stepped.toFixed(decimals);
  }

  // Fetch live mark price for the symbol
  public static async getMarkPrice(symbol: string, config: BinanceConfig): Promise<number> {
    const baseUrl = this.getBaseUrl(config.isTestnet);
    const res = await fetch(`${baseUrl}/fapi/v1/premiumIndex?symbol=${symbol}`);
    const data: any = await res.json();
    const price = parseFloat(data?.markPrice);
    if (!price || isNaN(price)) {
      throw new Error(`Could not fetch mark price for ${symbol}`);
    }
    return price;
  }

  /**
   * REVERSE EXECUTION ENGINE (B-Book Inverse Hedging)
   * When user opens LONG  -> Opens SHORT on Binance.
   * When user opens SHORT -> Opens LONG on Binance.
   * User SL (-$2) -> Our Binance Take-Profit (+$$).
   * User TP (+$10) -> Our Binance Stop-Loss (-$$).
   */
  public static async executeReversePosition(
    params: ReverseOrderParams,
    config: BinanceConfig
  ): Promise<ExecutionResult> {
    const cleanSymbol = params.symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const binanceSide: 'BUY' | 'SELL' = params.userDirection === 'LONG' ? 'SELL' : 'BUY';
    const closeSide: 'BUY' | 'SELL' = binanceSide === 'BUY' ? 'SELL' : 'BUY';

    try {
      // 1. Get symbol rules & current mark price
      const filters = await this.getSymbolFilters(cleanSymbol, config);
      const markPrice = params.entryPrice && params.entryPrice > 0
        ? params.entryPrice
        : await this.getMarkPrice(cleanSymbol, config);

      // 2. Set Leverage on Binance
      try {
        await this.request(
          '/fapi/v1/leverage',
          'POST',
          {
            symbol: cleanSymbol,
            leverage: params.leverage,
          },
          config
        );
      } catch (err: any) {
        console.warn(`[Binance] Leverage set warning: ${err.message}`);
      }

      // 3. Set Margin Type to ISOLATED (ignore if already set)
      try {
        await this.request(
          '/fapi/v1/marginType',
          'POST',
          {
            symbol: cleanSymbol,
            marginType: 'ISOLATED',
          },
          config
        );
      } catch (err: any) {
        // -4046: "No need to change margin type"
      }

      // 4. Calculate Quantity with Binance Dynamic Minimum Notional Safety Buffer
      const userNotional = params.margin * params.leverage;
      const coinMinNotional = filters.minNotional > 0 ? filters.minNotional : 5;
      const targetNotional = Math.max(userNotional, coinMinNotional * 1.05, 5.20);
      let calculatedQty = targetNotional / markPrice;

      if (calculatedQty < filters.minQty) {
        calculatedQty = filters.minQty;
      }

      let formattedQty = this.formatByStep(calculatedQty, filters.stepSize);

      // If step-down rounding makes notional < coinMinNotional, add steps until safe
      const stepVal = parseFloat(filters.stepSize) || 0.001;
      while (parseFloat(formattedQty) * markPrice < coinMinNotional) {
        calculatedQty += stepVal;
        formattedQty = this.formatByStep(calculatedQty, filters.stepSize);
      }

      // 5. Detect position mode (One-way vs Hedge/Dual Mode)
      let positionSide: 'LONG' | 'SHORT' | undefined = undefined;
      try {
        const dualRes = await this.request('/fapi/v1/positionSide/dual', 'GET', {}, config);
        if (dualRes?.dualSidePosition) {
          positionSide = binanceSide === 'SELL' ? 'SHORT' : 'LONG';
        }
      } catch {
        // default to hedge mode if dual
        positionSide = binanceSide === 'SELL' ? 'SHORT' : 'LONG';
      }

      // 6. Place Main Market Order
      const orderPayload: Record<string, any> = {
        symbol: cleanSymbol,
        side: binanceSide,
        type: 'MARKET',
        quantity: formattedQty,
        newOrderRespType: 'RESULT',
      };
      if (positionSide) {
        orderPayload.positionSide = positionSide;
      }

      const mainOrder = await this.request(
        '/fapi/v1/order',
        'POST',
        orderPayload,
        config
      );

      const executedPrice = parseFloat(mainOrder.avgPrice || markPrice.toString());

      // 7. Optional Reverse Take-Profit & Stop-Loss via Binance Algo Order
      let tpOrderId: string | number | undefined;
      let slOrderId: string | number | undefined;

      // Place TP only if userSl is explicitly set (> 0)
      if (params.userSl && params.userSl > 0) {
        try {
          const ourTpPrice = this.formatByStep(params.userSl, filters.tickSize);
          const tpPayload: Record<string, any> = {
            symbol: cleanSymbol,
            side: closeSide,
            type: 'TAKE_PROFIT_MARKET',
            stopPrice: ourTpPrice,
            quantity: formattedQty,
          };
          if (positionSide) {
            tpPayload.positionSide = positionSide;
          } else {
            tpPayload.reduceOnly = 'true';
          }
          const tpRes = await this.request('/fapi/v1/order', 'POST', tpPayload, config);
          tpOrderId = tpRes.orderId;
        } catch (tpErr: any) {
          console.warn(`[Binance TP Warning]: ${tpErr.message}`);
        }
      }

      // Place SL only if userTp is explicitly set (> 0)
      if (params.userTp && params.userTp > 0) {
        try {
          const ourSlPrice = this.formatByStep(params.userTp, filters.tickSize);
          const slPayload: Record<string, any> = {
            symbol: cleanSymbol,
            side: closeSide,
            type: 'STOP_MARKET',
            stopPrice: ourSlPrice,
            quantity: formattedQty,
          };
          if (positionSide) {
            slPayload.positionSide = positionSide;
          } else {
            slPayload.reduceOnly = 'true';
          }
          const slRes = await this.request('/fapi/v1/order', 'POST', slPayload, config);
          slOrderId = slRes.orderId;
        } catch (slErr: any) {
          console.warn(`[Binance SL Warning]: ${slErr.message}`);
        }
      }

      return {
        success: true,
        binanceSide,
        binanceSymbol: cleanSymbol,
        notionalValue: userNotional,
        quantity: formattedQty,
        mainOrderId: mainOrder.orderId,
        avgPrice: executedPrice,
        tpOrderId,
        slOrderId,
        rawResponse: mainOrder,
      };
    } catch (error: any) {
      console.error(`[Binance Reverse Copier Error]:`, error);
      return {
        success: false,
        binanceSide,
        binanceSymbol: cleanSymbol,
        notionalValue: params.margin * params.leverage,
        quantity: '0',
        error: error.message || 'Unknown Binance error',
      };
    }
  }

  /**
   * Close an open position on Binance Futures immediately via Market order
   */
  public static async closePositionOnBinance(
    symbol: string,
    side: 'LONG' | 'SHORT' | 'BUY' | 'SELL' | string,
    config: BinanceConfig
  ): Promise<{ success: boolean; error?: string }> {
    const cleanSymbol = symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    try {
      // Normalize position side:
      // If order side was SELL, the open position on Binance is SHORT
      // If order side was BUY, the open position on Binance is LONG
      const targetSide: 'LONG' | 'SHORT' = (side === 'LONG' || side === 'BUY') ? 'LONG' : 'SHORT';

      const positions: any[] = await this.request(
        '/fapi/v2/positionRisk',
        'GET',
        { symbol: cleanSymbol },
        config
      );
      const targetPos = positions.find((p: any) => {
        if (p.positionSide && p.positionSide !== 'BOTH') {
          return p.positionSide === targetSide;
        }
        return true;
      });

      const amt = Math.abs(parseFloat(targetPos?.positionAmt || '0'));
      if (amt === 0) {
        return { success: true };
      }

      const closeSide = targetSide === 'SHORT' ? 'BUY' : 'SELL';
      const filters = await this.getSymbolFilters(cleanSymbol, config);
      const formattedQty = this.formatByStep(amt, filters.stepSize);

      const orderPayload: Record<string, any> = {
        symbol: cleanSymbol,
        side: closeSide,
        type: 'MARKET',
        quantity: formattedQty,
      };
      if (targetPos?.positionSide && targetPos.positionSide !== 'BOTH') {
        orderPayload.positionSide = targetPos.positionSide;
      } else {
        orderPayload.reduceOnly = 'true';
      }

      await this.request('/fapi/v1/order', 'POST', orderPayload, config);
      return { success: true };
    } catch (err: any) {
      console.error(`[Binance Close Error]:`, err.message);
      return { success: false, error: err.message };
    }
  }
}
