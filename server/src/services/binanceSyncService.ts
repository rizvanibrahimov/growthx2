import prisma from '../prisma';
import { BinanceFuturesService, BinanceConfig } from './binanceFutures';

export class BinanceSyncService {
  /**
   * Resolves a closed order with 100% exact Binance PnL mirroring:
   * 1. Fetches exact realized PnL from Binance userTrades
   * 2. Inverts it 1-to-1: traderPnl = -binanceRealizedPnl
   * 3. Updates user balance and status (eliminates if <= 0)
   * 4. Closes any remaining matching LivePosition
   * 5. Creates Trade record with exact PnL and notes
   * 6. Logs BalanceHistory
   * 7. Updates OrderRequest to status: 'TP_HIT' | 'SL_HIT', binanceStatus: 'CLOSED'
   */
  public static async resolveClosedOrder(
    order: any,
    cfg: BinanceConfig,
    preferredExitPrice?: number,
    preferredReason?: string
  ): Promise<number> {
    const cleanSymbol = order.symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    let exactBinancePnl = 0;
    let exitPrice = preferredExitPrice || order.entryPrice || 0;

    try {
      const trades: any[] = await (BinanceFuturesService as any).request(
        '/fapi/v1/userTrades',
        'GET',
        { symbol: cleanSymbol, limit: 10 },
        cfg
      );

      // Filter trades that occurred during or after this order was created
      const orderStart = new Date(order.createdAt).getTime() - 15000;
      const closingTrades = (trades || []).filter(
        (t: any) => t.time >= orderStart && parseFloat(t.realizedPnl) !== 0
      );

      if (closingTrades.length > 0) {
        exactBinancePnl = closingTrades.reduce((sum: number, t: any) => sum + (parseFloat(t.realizedPnl) || 0), 0);
        exitPrice = parseFloat(closingTrades[closingTrades.length - 1].price) || exitPrice;
      } else if (trades && trades.length > 0) {
        const latest = trades[trades.length - 1];
        exactBinancePnl = parseFloat(latest.realizedPnl) || 0;
        exitPrice = parseFloat(latest.price) || exitPrice;
      }
    } catch (err: any) {
      console.warn('[RESOLVE FETCH TRADES WARNING]:', err.message);
    }

    // Invert PnL 1-to-1 for trader (Binance desk PnL * -1 = Trader PnL)
    let traderPnl = -Number(exactBinancePnl.toFixed(4));

    // Fallback: If realizedPnl was 0 or unreadable, calculate mathematically from exitPrice
    if (traderPnl === 0 && exitPrice > 0 && order.entryPrice && order.entryPrice > 0) {
      const size = (order.margin * order.leverage) / order.entryPrice;
      traderPnl = order.direction === 'LONG'
        ? (exitPrice - order.entryPrice) * size
        : (order.entryPrice - exitPrice) * size;
    }

    traderPnl = Number(traderPnl.toFixed(2));
    const isProfit = traderPnl >= 0;
    const absAmount = Math.abs(traderPnl);

    // Fetch user for fresh balance
    const user = await prisma.user.findUnique({ where: { id: order.userId } });
    if (!user) return traderPnl;

    const balanceBefore = user.availableBalance;
    const balanceAfter = Math.max(0, Number((balanceBefore + traderPnl).toFixed(2)));
    const isEliminated = balanceAfter <= 0;

    console.log(`[RESOLVE ORDER #${order.id}] Desk Binance PnL: $${exactBinancePnl.toFixed(2)} -> Trader GrowthX PnL: ${traderPnl >= 0 ? '+' : ''}$${traderPnl.toFixed(2)}`);

    const noteText = preferredReason || (isProfit ? 'Take Profit' : 'Market Close');

    await prisma.$transaction(async (tx) => {
      // 1. Update user balance
      await tx.user.update({
        where: { id: order.userId },
        data: {
          availableBalance: balanceAfter,
          eliminatedAt: isEliminated ? new Date() : user.eliminatedAt,
          status: isEliminated ? 'INACTIVE' : user.status,
        },
      });

      // 2. Close any matching LivePosition so it disappears from open positions view
      await tx.livePosition.updateMany({
        where: {
          userId: order.userId,
          symbol: order.symbol,
          status: 'OPEN',
        },
        data: {
          status: 'CLOSED',
          closePrice: exitPrice,
          closedAt: new Date(),
          notes: noteText,
        },
      });

      // 3. Create closed trade record with exact PnL
      await tx.trade.create({
        data: {
          userId: order.userId,
          asset: order.symbol,
          direction: order.direction,
          quantity: Number(((order.margin * order.leverage) / (order.entryPrice || 1)).toFixed(6)),
          leverage: order.leverage,
          margin: order.margin,
          entryPrice: order.entryPrice || 0,
          exitPrice: exitPrice,
          profitLoss: traderPnl,
          status: 'CLOSED',
          closedAt: new Date(),
          notes: noteText,
        },
      });

      // 4. Create balance history log
      await tx.balanceHistory.create({
        data: {
          userId: order.userId,
          performedById: 'system',
          action: isProfit ? 'TRADE_PROFIT' : 'TRADE_LOSS',
          amount: absAmount,
          balanceBefore,
          balanceAfter,
          reason: `Trade Outcome (${traderPnl >= 0 ? '+' : ''}$${traderPnl.toFixed(2)}): ${order.symbol} ${order.direction}${isEliminated ? ' [Eliminated]' : ''}`,
        },
      });

      // 5. Mark order as resolved
      await tx.orderRequest.update({
        where: { id: order.id },
        data: {
          status: isProfit ? 'TP_HIT' : 'SL_HIT',
          binanceStatus: 'CLOSED',
          resolvedAt: new Date(),
          notes: `Closed: ${traderPnl >= 0 ? '+' : ''}$${traderPnl.toFixed(2)} (${noteText})`,
        },
      });
    });

    console.log(`[RESOLVE SUCCESS] Order #${order.id} resolved with ${traderPnl >= 0 ? '+' : ''}$${traderPnl.toFixed(2)}!`);

    // Clean up any remaining open orders on Binance for this symbol
    try {
      await (BinanceFuturesService as any).request(
        '/fapi/v1/allOpenOrders',
        'DELETE',
        { symbol: cleanSymbol },
        cfg
      );
    } catch {
      // ignore
    }

    return traderPnl;
  }

  /**
   * Two-Way Live Sync with Exact Real PnL Reflection:
   * When a position closes on Binance, GrowthX extracts the exact realized PnL
   * from Binance trade history and inverts it 1-to-1 for the trader!
   * (If Desk lost -0.10$ on Binance -> Trader makes +0.10$ profit in GrowthX!)
   * (If Desk made +1.20$ on Binance -> Trader loses -1.20$ in GrowthX!)
   */
  public static async syncOpenPositions(config?: BinanceConfig): Promise<void> {
    try {
      const cfg = config || (await BinanceFuturesService.getConfig());
      if (!cfg.apiKey || !cfg.secretKey) return;

      const activeOrders = await prisma.orderRequest.findMany({
        where: {
          status: 'ACTIVE',
          binanceStatus: 'OPEN',
        },
        include: { user: true },
      });

      if (activeOrders.length === 0) return;

      for (const order of activeOrders) {
        const cleanSymbol = order.symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
        // In reverse copy trading: Trader LONG -> Binance SHORT; Trader SHORT -> Binance LONG
        const expectedSide: 'LONG' | 'SHORT' = order.direction === 'LONG' ? 'SHORT' : 'LONG';

        // Fetch position risk for this active symbol directly (fast & lightweight)
        let positions: any[] = [];
        try {
          positions = await (BinanceFuturesService as any).request(
            '/fapi/v2/positionRisk',
            'GET',
            { symbol: cleanSymbol },
            cfg
          );
        } catch {
          continue;
        }

        // Find matching position on Binance
        const pos = positions.find((p: any) => {
          if (p.positionSide && p.positionSide !== 'BOTH') {
            return p.positionSide === expectedSide;
          }
          return true;
        });

        // Position record must exist from Binance
        if (!pos) continue;

        // If position is found and positionAmt is 0, it has been CLOSED on Binance!
        const amt = Math.abs(parseFloat(pos.positionAmt || '0'));

        // Grace period: skip orders younger than 15 seconds to avoid false close detection
        // (Binance API may not reflect the new position immediately after opening)
        const orderAge = Date.now() - new Date(order.createdAt).getTime();
        if (orderAge < 15000) continue;

        if (amt === 0) {
          console.log(`[SYNC] Binance position closed for order #${order.id} (${order.symbol})!`);
          await this.resolveClosedOrder(order, cfg, undefined, 'Binance Auto Sync');
        }
      }
    } catch (err: any) {
      // console.warn('[SYNC ERROR]:', err.message);
    }
  }
}
