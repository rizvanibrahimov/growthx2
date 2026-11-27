const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

(async () => {
  try {
    // Fix Trade notes
    const r1 = await p.trade.updateMany({ where: { notes: { contains: 'Tetiklendi' } }, data: { notes: 'Stop Loss (SL) Triggered' } });
    console.log('Trades SL fixed:', r1.count);
    const r2 = await p.trade.updateMany({ where: { notes: { contains: 'Ulaşıldı' } }, data: { notes: 'Take Profit (TP) Triggered' } });
    console.log('Trades TP fixed:', r2.count);
    
    // Fix LivePosition notes  
    const r3 = await p.livePosition.updateMany({ where: { notes: { contains: 'Tetiklendi' } }, data: { notes: 'Stop Loss (SL) Triggered' } });
    console.log('Positions SL fixed:', r3.count);
    const r4 = await p.livePosition.updateMany({ where: { notes: { contains: 'Ulaşıldı' } }, data: { notes: 'Take Profit (TP) Triggered' } });
    console.log('Positions TP fixed:', r4.count);

    // Fix BalanceHistory reasons
    const histories = await p.balanceHistory.findMany({ where: { OR: [{ reason: { contains: 'Tetiklendi' } }, { reason: { contains: 'Ulaşıldı' } }, { reason: { contains: 'Kapanış' } }] } });
    let fixCount = 0;
    for (const h of histories) {
      const newReason = h.reason
        .replace(/Tetiklendi/g, 'Triggered')
        .replace(/Ulaşıldı/g, 'Triggered')
        .replace(/Kapanış/g, 'Closed');
      await p.balanceHistory.update({ where: { id: h.id }, data: { reason: newReason } });
      fixCount++;
    }
    console.log('BalanceHistory fixed:', fixCount);
    
    // Also fix trade notes that have 'pozisyon kapandı' 
    const r5 = await p.trade.updateMany({ where: { notes: { contains: 'pozisyon' } }, data: { notes: 'Live position closed' } });
    console.log('Trades pozisyon fixed:', r5.count);

    console.log('All database records fixed!');
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await p.$disconnect();
  }
})();
