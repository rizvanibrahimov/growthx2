import { PrismaClient } from '@prisma/client';

const SUPABASE_DATABASE_URL =
  "postgresql://postgres.lfiuyehhakomboexyjrg:rXZtSQxzFc5nEFQ9@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true";
const SUPABASE_DIRECT_URL =
  "postgresql://postgres.lfiuyehhakomboexyjrg:rXZtSQxzFc5nEFQ9@aws-1-eu-west-1.pooler.supabase.com:5432/postgres";

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = SUPABASE_DATABASE_URL;
}
if (!process.env.DIRECT_URL) {
  process.env.DIRECT_URL = SUPABASE_DIRECT_URL;
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "growthx-super-secret-key-2026";
}

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    datasources: {
      db: {
        url: process.env.DATABASE_URL || SUPABASE_DATABASE_URL,
      },
    },
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
