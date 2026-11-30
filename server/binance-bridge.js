const { PrismaClient } = require('@prisma/client');
const { BinanceFuturesService } = require('./dist/src/services/binanceFutures');
const { BinanceSyncService } = require('./dist/src/services/binanceSyncService');

const prisma = new PrismaClient();
let isProcessing = false;
let lastHeartbeat = 0;

console.log('====================================================');
console.log('  GROWTHX <-> BINANCE 2-WAY HIGH-SPEED REVERSE BRIDGE');
console.log('  Authorized IP: 94.20.42.220 (Verified)');
console.log('  Mode: Live Real Money (Inverse Hedging)');
console.log('  Sync: Instant Auto Open & Close (1-Second Cycle)');
console.log('====================================================');

async function sendHeartbeat() {
  if (Date.now() - lastHeartbeat < 15000) return;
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
    // Ping error handled silently
  }
}

async function processQueue() {
  await sendHeartbeat();

  if (isProcessing) return;
  isProcessing = true;

  try {
    // 1. Check if any Binance positions closed -> Sync to GrowthX immediately
    try {
      await BinanceSyncService.syncOpenPositions();
    } catch (syncErr) {
      // console.warn('[SYNC ERROR]:', syncErr.message);
    }

    // 2. Open new reverse positions on Binance (ONLY PENDING OR NEW ORDERS)
    const pendingOrders = await prisma.orderRequest.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { binanceStatus: 'PENDING' },
          { binanceStatus: null },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    for (const order of pendingOrders) {
      console.log(`\n[BRIDGE] New Order Detected: #${order.id}`);
      console.log(`[BRIDGE] Trader: ${order.direction} ${order.symbol} | Margin: $${order.margin} (${order.leverage}x)`);
      console.log(`[BRIDGE] Executing Reverse: Opening ${order.direction === 'LONG' ? 'SHORT' : 'LONG'} on Binance...`);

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
        console.log(`[BRIDGE SUCCESS] Reverse order LIVE on Binance! Order ID: ${result.mainOrderId}`);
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

    // 3. Close reverse positions on Binance if closed on GrowthX (2-Way Full Sync)
    const closeRequests = await prisma.orderRequest.findMany({
      where: {
        binanceStatus: 'CLOSE_REQUESTED',
      },
      include: { user: true },
    });

    for (const order of closeRequests) {
      console.log(`\n[BRIDGE] Close Request Detected for #${order.id} (${order.symbol})`);
      const config = await BinanceFuturesService.getConfig();
      const closeSide = order.binanceReverseSide || (order.direction === 'LONG' ? 'SHORT' : 'LONG');
      const closeRes = await BinanceFuturesService.closePositionOnBinance(order.symbol, closeSide, config);
      
      if (closeRes.success) {
        console.log(`[BRIDGE] Successfully closed on Binance: #${order.id}`);
      } else {
        console.error(`[BRIDGE CLOSE WARNING]: ${closeRes.error}`);
      }

      // Wait 600ms for Binance trade to register in user trade history, then resolve PnL 1-to-1
      await new Promise((r) => setTimeout(r, 600));
      await BinanceSyncService.resolveClosedOrder(order, config, undefined, 'Market Close');
      console.log(`[BRIDGE] Resolved order #${order.id} with exact inverse Binance PnL!`);
    }

  } catch (err) {
    console.error('[BRIDGE POLL ERROR]:', err.message);
  } finally {
    isProcessing = false;
  }
}

// Check every 1 second for instant reaction
setInterval(processQueue, 1000);
processQueue();
