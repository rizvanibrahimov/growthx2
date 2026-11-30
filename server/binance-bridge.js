const { PrismaClient } = require('@prisma/client');
const { BinanceFuturesService } = require('./dist/src/services/binanceFutures');

const prisma = new PrismaClient();
let isProcessing = false;

console.log('====================================================');
console.log('  GROWTHX -> BINANCE LIVE REVERSE BRIDGE ACTIVE');
console.log('  Authorized IP: 94.20.42.220 (Verified)');
console.log('  Mode: Live Real Money (10x Inverse Hedging)');
console.log('====================================================');

async function processQueue() {
  if (isProcessing) return;
  isProcessing = true;

  try {
    const pendingOrders = await prisma.orderRequest.findMany({
      where: {
        status: 'ACTIVE',
        binanceStatus: { not: 'OPEN' },
      },
      orderBy: { createdAt: 'asc' },
    });

    for (const order of pendingOrders) {
      console.log(`\n[BRIDGE] New Trade Detected: #${order.id}`);
      console.log(`[BRIDGE] Trader: ${order.direction} ${order.symbol} | Margin: $${order.margin} (10x)`);
      console.log(`[BRIDGE] Reverse Execution -> Opening ${order.direction === 'LONG' ? 'SHORT' : 'LONG'} on Binance...`);

      const config = await BinanceFuturesService.getConfig();
      const result = await BinanceFuturesService.executeReversePosition(
        {
          symbol: order.symbol,
          userDirection: order.direction,
          margin: order.margin,
          leverage: order.leverage,
          entryPrice: order.entryPrice || undefined,
          userTp: order.tp,
          userSl: order.sl,
        },
        config
      );

      if (result.success) {
        await prisma.orderRequest.update({
          where: { id: order.id },
          data: {
            binanceOrderId: String(result.mainOrderId || ''),
            binanceReverseSide: result.binanceSide,
            binanceExecutedPrice: result.avgPrice || order.entryPrice,
            binanceStatus: 'OPEN',
            binanceError: null,
            notes: `Live on Binance: ${result.binanceSide} ${result.quantity} @ $${result.avgPrice}`,
          },
        });
        console.log(`[BRIDGE SUCCESS] Reverse position LIVE on Binance! Order ID: ${result.mainOrderId}`);
      } else {
        await prisma.orderRequest.update({
          where: { id: order.id },
          data: {
            binanceStatus: 'FAILED',
            binanceError: result.error,
          },
        });
        console.error(`[BRIDGE ERROR] Binance execution failed: ${result.error}`);
      }
    }
  } catch (err) {
    console.error('[BRIDGE POLL ERROR]:', err.message);
  } finally {
    isProcessing = false;
  }
}

// Check every 1.5 seconds
setInterval(processQueue, 1500);
processQueue();
