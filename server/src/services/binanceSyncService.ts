import prisma from '../prisma';
import { BinanceFuturesService, BinanceConfig } from './binanceFutures';

export class BinanceSyncService {
  /**
   * Two-Way Live Sync:
   * Checks all GrowthX active orders that are OPEN on Binance.
   * If a position was closed on Binance (via TP, SL, or manual close in Binance app),
   * GrowthX instantly resolves the user's trade and credits/debits their balance!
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

      // Fetch all position risks from Binance
      const positions: any[] = await (BinanceFuturesService as any).request(
        '/fapi/v2/positionRisk',
        'GET',
        {},
        cfg
      );

      for (const order of activeOrders) {
        const cleanSymbol = order.symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
        const expectedSide = order.binanceReverseSide || (order.direction === 'LONG' ? 'SHORT' : 'LONG');

        // Find matching position on Binance
        const pos = positions.find((p: any) => {
          if (p.symbol !== cleanSymbol) return false;
          if (p.positionSide && p.positionSide !== 'BOTH') {
            return p.positionSide === expectedSide;
          }
          return true;
        });

        // If position is found and positionAmt is 0 (or close to 0), it has been CLOSED on Binance!
        const amt = Math.abs(parseFloat(pos?.positionAmt || '0'));
        if (amt === 0) {
          console.log(`[SYNC] Binance position closed for order #${order.id} (${order.symbol})! Resolving in GrowthX...`);

          // Fetch recent trade to check if Binance made profit or loss
          let binanceWon = true;
          try {
            const trades: any[] = await (BinanceFuturesService as any).request(
              '/fapi/v1/userTrades',
              'GET',
              { symbol: cleanSymbol, limit: 5 },
              cfg
            );
            const closeTrade = trades.reverse().find((t: any) => parseFloat(t.realizedPnl) !== 0);
            if (closeTrade) {
              const pnl = parseFloat(closeTrade.realizedPnl);
              binanceWon = pnl > 0;
            }
          } catch {
            // fallback
          }

          // Remember inverse relationship:
          // If Binance made profit -> User hit Stop-Loss (-$2.00)
          // If Binance took loss -> User hit Take-Profit (+$10.00)
          const isUserTp = !binanceWon;

          if (isUserTp) {
            // Credit user +$10.00
            const pnl = 10.0;
            const balanceBefore = order.user.availableBalance;
            const balanceAfter = Number((balanceBefore + pnl).toFixed(2));

            await prisma.$transaction(async (tx) => {
              await tx.user.update({
                where: { id: order.userId },
                data: { availableBalance: balanceAfter },
              });

              await tx.trade.create({
                data: {
                  userId: order.userId,
                  asset: order.symbol,
                  direction: order.direction,
                  quantity: Number(((order.margin * order.leverage) / (order.entryPrice || 1)).toFixed(6)),
                  leverage: order.leverage,
                  margin: order.margin,
                  entryPrice: order.entryPrice || 0,
                  exitPrice: order.tp,
                  profitLoss: pnl,
                  status: 'CLOSED',
                  closedAt: new Date(),
                  notes: `Closed via Binance Reverse Sync: Take Profit Hit (+10.00$)`,
                },
              });

              await tx.balanceHistory.create({
                data: {
                  userId: order.userId,
                  performedById: 'binance-live-sync',
                  action: 'TRADE_PROFIT',
                  amount: pnl,
                  balanceBefore,
                  balanceAfter,
                  reason: `Binance Live Sync: TP Hit (+10.00$): ${order.symbol} ${order.direction}`,
                },
              });

              await tx.orderRequest.update({
                where: { id: order.id },
                data: {
                  status: 'TP_HIT',
                  binanceStatus: 'CLOSED',
                  resolvedAt: new Date(),
                  notes: 'Closed via Binance Live Sync (TP Hit)',
                },
              });
            });

            console.log(`[SYNC SUCCESS] Order #${order.id} resolved as TP_HIT (+$10.00 credited to user)`);
          } else {
            // Debit user -$2.00
            const loss = 2.0;
            const balanceBefore = order.user.availableBalance;
            const balanceAfter = Math.max(0, Number((balanceBefore - loss).toFixed(2)));
            const isEliminated = balanceAfter <= 0;

            await prisma.$transaction(async (tx) => {
              await tx.user.update({
                where: { id: order.userId },
                data: {
                  availableBalance: balanceAfter,
                  eliminatedAt: isEliminated ? new Date() : order.user.eliminatedAt,
                  status: isEliminated ? 'INACTIVE' : order.user.status,
                },
              });

              await tx.trade.create({
                data: {
                  userId: order.userId,
                  asset: order.symbol,
                  direction: order.direction,
                  quantity: Number(((order.margin * order.leverage) / (order.entryPrice || 1)).toFixed(6)),
                  leverage: order.leverage,
                  margin: order.margin,
                  entryPrice: order.entryPrice || 0,
                  exitPrice: order.sl,
                  profitLoss: -loss,
                  status: 'CLOSED',
                  closedAt: new Date(),
                  notes: `Closed via Binance Reverse Sync: Stop Loss Hit (-2.00$)`,
                },
              });

              await tx.balanceHistory.create({
                data: {
                  userId: order.userId,
                  performedById: 'binance-live-sync',
                  action: 'TRADE_LOSS',
                  amount: loss,
                  balanceBefore,
                  balanceAfter,
                  reason: `Binance Live Sync: SL Hit (-2.00$): ${order.symbol} ${order.direction}${isEliminated ? ' [Account Eliminated]' : ''}`,
                },
              });

              await tx.orderRequest.update({
                where: { id: order.id },
                data: {
                  status: 'SL_HIT',
                  binanceStatus: 'CLOSED',
                  resolvedAt: new Date(),
                  notes: `Closed via Binance Live Sync (SL Hit)${isEliminated ? ' - Eliminated' : ''}`,
                },
              });
            });

            console.log(`[SYNC SUCCESS] Order #${order.id} resolved as SL_HIT (-$2.00 debited from user)`);
          }

          // Cancel any remaining Algo orders for this symbol on Binance to keep clean
          try {
            await (BinanceFuturesService as any).request(
              '/fapi/v1/algoOrder',
              'DELETE',
              { symbol: cleanSymbol },
              cfg
            );
          } catch {
            // ignore
          }
        }
      }
    } catch (err: any) {
      // console.warn('[SYNC WARNING]:', err.message);
    }
  }
}
