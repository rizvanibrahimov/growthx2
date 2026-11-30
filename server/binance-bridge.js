const { PrismaClient } = require('@prisma/client');
const { BinanceFuturesService } = require('./dist/src/services/binanceFutures');
const { BinanceSyncService } = require('./dist/src/services/binanceSyncService');

const prisma = new PrismaClient();
let isProcessing = false;
let lastHeartbeat = 0;

console.log('====================================================');
console.log('  GROWTHX <-> BINANCE 2-WAY LIVE REVERSE BRIDGE ACTIVE');
console.log('  Authorized IP: 94.20.42.220 (Verified)');
console.log('  Mode: Live Real Money (10x Inverse Hedging)');
console.log('  Sync: Automatic Position Opening & Closing');
console.log('====================================================');

async function sendHeartbeat() {
  if (Date.now() - lastHeartbeat < 8000) return;
  lastHeartbeat = Date.now();

  try {
    const config = await BinanceFuturesService.getConfig();
    const conn = await BinanceFuturesService.testConnection(config);
    if (conn.connected) {
      await Promise.all([
        prisma.systemSettings.upsert({
          where: { key: 'binance_bridge_heartbeat' },
          update: { value: String(Date.now()) },
          create: { key: 'binance_bridge_heartbeat', value: String(Date.now()) },
        }),
        prisma.systemSettings.upsert({
          where: { key: 'binance_bridge_balance' },
          update: { value: String(conn.availableBalance) },
          create: { key: 'binance_bridge_balance', value: String(conn.availableBalance) },
        }),
        prisma.systemSettings.upsert({
          where: { key: 'binance_bridge_status' },
          update: { value: 'CONNECTED' },
          create: { key: 'binance_bridge_status', value: 'CONNECTED' },
        }),
      ]);
    }
  } catch (err) {
    // console.warn('[HEARTBEAT] Ping:', err.message);
  }
}

async function processQueue() {
  await sendHeartbeat();

  if (isProcessing) return;
  isProcessing = true;

  try {
    // 1. Two-way position close sync: check if any Binance positions closed
    try {
      await BinanceSyncService.syncOpenPositions();
    } catch (syncErr) {
      // console.warn('[SYNC ERROR]:', syncErr.message);
    }

    // 2. Open new reverse positions on Binance
    const pendingOrders = await prisma.orderRequest.findMany({
      where: {
        status: 'ACTIVE',
        binanceStatus: { not: 'OPEN' },
      },
      orderBy: { createdAt: 'asc' },
    });

    for (const order of pendingOrders) {
      if (order.binanceStatus === 'CLOSED' || order.status === 'TP_HIT' || order.status === 'SL_HIT' || order.status === 'CANCELLED') {
        continue;
      }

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
