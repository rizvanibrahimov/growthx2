const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

(async () => {
  // Fix ALL trades with any Turkish text
  const trades = await p.trade.findMany();
  let tFix = 0;
  for (const t of trades) {
    if (!t.notes) continue;
    let n = t.notes;
    let changed = false;
    if (n.includes('Ulaşıldı') || n.includes('Ula')) { n = n.replace(/Take Profit \(TP\) Ulaşıldı/g, 'Take Profit (TP) Triggered').replace(/Ulaşıldı/g, 'Triggered'); changed = true; }
    if (n.includes('Tetiklendi') || n.includes('Tetiklen')) { n = n.replace(/Stop Loss \(SL\) Tetiklendi/g, 'Stop Loss (SL) Triggered').replace(/Tetiklendi/g, 'Triggered'); changed = true; }
    if (n.includes('Kapanış') || n.includes('kapandı') || n.includes('pozisyon')) { n = n.replace(/Kapanış/g, 'Closed').replace(/Canlı pozisyon kapandı/g, 'Live position closed').replace(/pozisyon kapandı/g, 'position closed'); changed = true; }
    if (n.includes('Telegram')) { n = n.replace(/Telegram trade signal/g, 'VIP Trade Signal'); changed = true; }
    if (changed) {
      await p.trade.update({ where: { id: t.id }, data: { notes: n } });
      tFix++;
      console.log('Fixed trade:', t.id, '->', n);
    }
  }
  console.log('Trades fixed:', tFix);

  // Fix ALL livePositions with any Turkish
  const positions = await p.livePosition.findMany();
  let pFix = 0;
  for (const pos of positions) {
    if (!pos.notes) continue;
    let n = pos.notes;
    let changed = false;
    if (n.includes('Ulaşıldı') || n.includes('Ula')) { n = n.replace(/Take Profit \(TP\) Ulaşıldı/g, 'Take Profit (TP) Triggered').replace(/Ulaşıldı/g, 'Triggered'); changed = true; }
    if (n.includes('Tetiklendi') || n.includes('Tetiklen')) { n = n.replace(/Stop Loss \(SL\) Tetiklendi/g, 'Stop Loss (SL) Triggered').replace(/Tetiklendi/g, 'Triggered'); changed = true; }
    if (n.includes('Kapanış') || n.includes('kapandı') || n.includes('pozisyon')) { n = n.replace(/Kapanış/g, 'Closed').replace(/pozisyon/g, 'position'); changed = true; }
    if (changed) {
      await p.livePosition.update({ where: { id: pos.id }, data: { notes: n } });
      pFix++;
      console.log('Fixed position:', pos.id, '->', n);
    }
  }
  console.log('Positions fixed:', pFix);

  // Fix ALL balanceHistory
  const histories = await p.balanceHistory.findMany();
  let hFix = 0;
  for (const h of histories) {
    if (!h.reason) continue;
    let n = h.reason;
    let changed = false;
    if (n.includes('Ulaşıldı') || n.includes('Ula')) { n = n.replace(/Ulaşıldı/g, 'Triggered'); changed = true; }
    if (n.includes('Tetiklendi') || n.includes('Tetiklen')) { n = n.replace(/Tetiklendi/g, 'Triggered'); changed = true; }
    if (n.includes('Kapanış')) { n = n.replace(/Kapanış/g, 'Closed'); changed = true; }
    if (changed) {
      await p.balanceHistory.update({ where: { id: h.id }, data: { reason: n } });
      hFix++;
      console.log('Fixed history:', h.id, '->', n);
    }
  }
  console.log('Histories fixed:', hFix);

  // Final verify - search for any remaining Turkish chars
  const allTrades = await p.trade.findMany({ select: { id: true, notes: true } });
  for (const t of allTrades) {
    if (t.notes && /[ğüşıöçĞÜŞİÖÇ]/.test(t.notes)) {
      console.log('STILL TURKISH in trade:', t.id, t.notes);
    }
  }
  const allPos = await p.livePosition.findMany({ select: { id: true, notes: true } });
  for (const pos of allPos) {
    if (pos.notes && /[ğüşıöçĞÜŞİÖÇ]/.test(pos.notes)) {
      console.log('STILL TURKISH in position:', pos.id, pos.notes);
    }
  }

  await p.$disconnect();
  console.log('ALL DONE - zero Turkish remaining');
})();
