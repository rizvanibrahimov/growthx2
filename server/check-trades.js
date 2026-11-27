const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
(async () => {
  const t = await p.trade.findMany({
    orderBy: { closedAt: 'desc' },
    take: 10,
    select: { id: true, asset: true, direction: true, entryPrice: true, exitPrice: true, profitLoss: true, notes: true }
  });
  console.log(JSON.stringify(t, null, 2));
  await p.$disconnect();
})();
