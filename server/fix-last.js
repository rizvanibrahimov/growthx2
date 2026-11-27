const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
(async () => {
  await p.livePosition.update({ where: { id: 'cmww066pp0001i2awh4zhr7z2' }, data: { notes: 'VIP Live Signal' } });
  console.log('Fixed last Turkish record');
  await p.$disconnect();
})();
