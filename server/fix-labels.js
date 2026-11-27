const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
(async () => {
  // Fix trades where notes say SL but profitLoss is positive -> should be TP
  const r1 = await p.trade.updateMany({
    where: { notes: { contains: 'Stop Loss (SL)' }, profitLoss: { gt: 0 } },
    data: { notes: 'Take Profit (TP) Triggered' }
  });
  console.log('Profitable trades mislabeled as SL -> fixed to TP:', r1.count);

  // Fix trades where notes say TP but profitLoss is negative -> should be SL
  const r2 = await p.trade.updateMany({
    where: { notes: { contains: 'Take Profit (TP)' }, profitLoss: { lt: 0 } },
    data: { notes: 'Stop Loss (SL) Triggered' }
  });
  console.log('Losing trades mislabeled as TP -> fixed to SL:', r2.count);

  // Same for LivePositions
  const positions = await p.livePosition.findMany({ where: { status: 'CLOSED' } });
  let fixCount = 0;
  for (const pos of positions) {
    if (!pos.notes || !pos.closePrice) continue;
    const ep = pos.entryPrice;
    const cp = pos.closePrice;
    const isProfit = pos.side === 'LONG' ? cp > ep : cp < ep;
    const shouldBeTP = isProfit;
    const hasTP = pos.notes.includes('Take Profit');
    const hasSL = pos.notes.includes('Stop Loss');
    
    if (shouldBeTP && hasSL) {
      const newNotes = pos.notes.replace(/Stop Loss \(SL\) Triggered/g, 'Take Profit (TP) Triggered');
      await p.livePosition.update({ where: { id: pos.id }, data: { notes: newNotes } });
      fixCount++;
    } else if (!shouldBeTP && hasTP) {
      const newNotes = pos.notes.replace(/Take Profit \(TP\) Triggered/g, 'Stop Loss (SL) Triggered');
      await p.livePosition.update({ where: { id: pos.id }, data: { notes: newNotes } });
      fixCount++;
    }
  }
  console.log('LivePositions label fixed:', fixCount);

  await p.$disconnect();
  console.log('Done!');
})();
