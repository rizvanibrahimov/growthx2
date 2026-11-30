import { Router, Request, Response } from 'express';
import prisma from '../prisma';
import bcrypt from 'bcryptjs';
import { closeLivePosition } from '../services/positionClose';
import { BinanceFuturesService } from '../services/binanceFutures';

const router = Router();

// GET /api/admin/users — List all users
router.get('/users', async (_req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, email: true, fullName: true, phone: true,
        status: true, assignedBalance: true, availableBalance: true,
        createdAt: true, lastLogin: true, lastActivity: true,
        _count: { select: { trades: true, withdrawals: true, orderRequests: true } },
        livePositions: {
          orderBy: { createdAt: 'desc' }
        }
      },
    });
    res.json({ success: true, data: users });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch investors' });
  }
});

// POST /api/admin/users — Create new investor account
router.post('/users', async (req: Request, res: Response) => {
  try {
    const { email, password, fullName, phone } = req.body;
    if (!email || !password || !fullName) {
      res.status(400).json({ success: false, error: 'Email, password, and full name are required' });
      return;
    }
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(400).json({ success: false, error: 'An account with this email already exists' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { email, passwordHash, fullName, phone: phone || null },
    });
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create investor account' });
  }
});

// GET /api/admin/users/:id — Single investor detail
router.get('/users/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        trades: { orderBy: { createdAt: 'desc' } },
        livePositions: { orderBy: { createdAt: 'desc' } },
        balanceHistory: { orderBy: { createdAt: 'desc' } },
        withdrawals: { orderBy: { requestedAt: 'desc' } },
        orderRequests: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!user) { res.status(404).json({ success: false, error: 'User not found' }); return; }
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch user' });
  }
});

// PUT /api/admin/users/:id — Update user status / details
router.put('/users/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { status, fullName, phone } = req.body;
    const data: any = {};
    if (status) data.status = status;
    if (fullName) data.fullName = fullName;
    if (phone !== undefined) data.phone = phone;
    const user = await prisma.user.update({ where: { id }, data });
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update user' });
  }
});

// DELETE /api/admin/users/:id — Permanently delete user and all related data
router.delete('/users/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    // Cascade delete: trades, livePositions, withdrawals, balance history, then user
    await prisma.$transaction(async (tx) => {
      await tx.trade.deleteMany({ where: { userId: id } });
      await tx.livePosition.deleteMany({ where: { userId: id } });
      await tx.withdrawalRequest.deleteMany({ where: { userId: id } });
      await tx.balanceHistory.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });

    res.json({ success: true, message: `User "${user.fullName}" and all related data permanently deleted` });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ success: false, error: 'Failed to delete user' });
  }
});

// POST /api/admin/users/:id/balance — Adjust balance (Deposit / Withdrawal / Adjustment)
router.post('/users/:id/balance', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { action, amount, reason } = req.body;

    if (!action || !amount) {
      res.status(400).json({ success: false, error: 'Action type and amount are required' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) { res.status(404).json({ success: false, error: 'User not found' }); return; }

    const balanceBefore = user.availableBalance;
    let balanceAfter: number;

    if (action === 'DEPOSIT') {
      balanceAfter = balanceBefore + Math.abs(amount);
    } else if (action === 'WITHDRAWAL') {
      balanceAfter = balanceBefore - Math.abs(amount);
    } else {
      balanceAfter = balanceBefore + amount;
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id },
        data: {
          availableBalance: balanceAfter,
          assignedBalance: action === 'DEPOSIT' ? user.assignedBalance + Math.abs(amount) : user.assignedBalance,
        },
      });
      await tx.balanceHistory.create({
        data: {
          userId: id,
          performedById: req.user!.id,
          action,
          amount: Math.abs(amount),
          balanceBefore,
          balanceAfter,
          reason: reason || null,
        },
      });
      return updatedUser;
    });

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Balance error:', error);
    res.status(500).json({ success: false, error: 'Failed to update balance' });
  }
});

// POST /api/admin/trades — Record trade
router.post('/trades', async (req: Request, res: Response) => {
  try {
    const { userId, asset, direction, leverage, margin, entryPrice, exitPrice, quantity, profitLoss, profitLossPercent, status, notes } = req.body;

    if (!userId || !asset || !direction || entryPrice === undefined || entryPrice === null) {
      res.status(400).json({ success: false, error: 'Required trade parameters are missing (userId, asset, direction, entryPrice)' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    // Parse leverage
    const parsedLeverage = typeof leverage === 'string' ? parseInt(leverage.replace(/[^0-9]/g, ''), 10) : (typeof leverage === 'number' ? leverage : 1);
    const lev = isNaN(parsedLeverage) || parsedLeverage < 1 ? 1 : parsedLeverage;

    const parsedEntry = typeof entryPrice === 'string' ? parseFloat(entryPrice) : entryPrice;
    const parsedExit = exitPrice !== undefined && exitPrice !== null && exitPrice !== '' ? (typeof exitPrice === 'string' ? parseFloat(exitPrice) : exitPrice) : null;
    const parsedMargin = margin !== undefined && margin !== null && margin !== '' ? (typeof margin === 'string' ? parseFloat(margin) : margin) : null;

    // Calculate quantity
    let parsedQty: number;
    if (quantity !== undefined && quantity !== null && !isNaN(parseFloat(quantity))) {
      parsedQty = parseFloat(quantity);
    } else if (parsedMargin && parsedEntry > 0) {
      parsedQty = (parsedMargin * lev) / parsedEntry;
    } else {
      parsedQty = 1;
    }

    const tradeStatus = status || (parsedExit !== null || profitLoss !== undefined ? 'CLOSED' : 'OPEN');

    // Calculate PnL if CLOSED
    let finalPnL: number | null = null;
    let finalPnLPct: number | null = null;

    if (tradeStatus === 'CLOSED') {
      if (profitLoss !== undefined && profitLoss !== null && profitLoss !== '' && !isNaN(parseFloat(profitLoss))) {
        finalPnL = parseFloat(profitLoss);
      } else if (parsedExit !== null && parsedEntry > 0) {
        const dir = direction === 'BUY' ? 1 : -1;
        const pricePct = ((parsedExit - parsedEntry) / parsedEntry) * dir;
        if (parsedMargin) {
          finalPnL = parsedMargin * lev * pricePct;
        } else {
          finalPnL = (parsedExit - parsedEntry) * parsedQty * dir;
        }
      } else {
        finalPnL = 0;
      }

      if (profitLossPercent !== undefined && profitLossPercent !== null && !isNaN(parseFloat(profitLossPercent))) {
        finalPnLPct = parseFloat(profitLossPercent);
      } else if (parsedExit !== null && parsedEntry > 0) {
        const dir = direction === 'BUY' ? 1 : -1;
        finalPnLPct = (((parsedExit - parsedEntry) / parsedEntry) * dir) * lev * 100;
      } else if (parsedMargin && parsedMargin > 0 && finalPnL !== null) {
        finalPnLPct = (finalPnL / parsedMargin) * 100;
      }
    }

    // Execute transaction: create trade and update user balance if closed
    const result = await prisma.$transaction(async (tx) => {
      const trade = await tx.trade.create({
        data: {
          userId,
          createdById: req.user!.id,
          asset,
          direction,
          leverage: lev,
          margin: parsedMargin,
          entryPrice: parsedEntry,
          exitPrice: parsedExit,
          quantity: parsedQty,
          profitLoss: finalPnL,
          profitLossPercent: finalPnLPct,
          status: tradeStatus,
          notes: notes || null,
          openedAt: new Date(),
          closedAt: tradeStatus === 'CLOSED' ? new Date() : null,
        },
      });

      if (tradeStatus === 'CLOSED' && finalPnL !== null) {
        const balanceBefore = user.availableBalance;
        const balanceAfter = balanceBefore + finalPnL;
        const balanceAction = finalPnL >= 0 ? 'TRADE_PROFIT' : 'TRADE_LOSS';

        await tx.user.update({
          where: { id: userId },
          data: { availableBalance: balanceAfter },
        });

        await tx.balanceHistory.create({
          data: {
            userId,
            performedById: req.user!.id,
            action: balanceAction,
            amount: Math.abs(finalPnL),
            balanceBefore,
            balanceAfter,
            reason: `${asset} ${direction} ${lev}x | Entry: $${parsedEntry} → Exit: $${parsedExit !== null ? parsedExit : 'Closed'} | PnL: ${finalPnL >= 0 ? '+' : ''}$${finalPnL.toFixed(2)}`,
          },
        });
      }

      return trade;
    });

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Trade error:', error);
    res.status(500).json({ success: false, error: 'Failed to record trade' });
  }
});

// PUT /api/admin/trades/:id — Settle trade (apply profit / loss)
router.put('/trades/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { exitPrice, status, notes, profitLoss: customPnL, profitLossPercent: customPnLPct } = req.body;

    const trade = await prisma.trade.findUnique({ where: { id } });
    if (!trade) { res.status(404).json({ success: false, error: 'Trade not found' }); return; }

    if (status === 'CLOSED' && (exitPrice !== undefined || customPnL !== undefined)) {
      const exit = exitPrice !== undefined && exitPrice !== null ? (typeof exitPrice === 'string' ? parseFloat(exitPrice) : exitPrice) : trade.entryPrice;
      const lev = trade.leverage || 1;
      const dir = trade.direction === 'BUY' ? 1 : -1;

      let profitLoss: number;
      let profitLossPercent: number | null = null;

      if (customPnL !== undefined && customPnL !== null && !isNaN(parseFloat(customPnL))) {
        profitLoss = parseFloat(customPnL);
        profitLossPercent = customPnLPct !== undefined ? parseFloat(customPnLPct) : (trade.margin ? (profitLoss / trade.margin) * 100 : null);
      } else if (trade.margin && trade.entryPrice > 0) {
        const priceChangePct = ((exit - trade.entryPrice) / trade.entryPrice) * dir;
        profitLoss = trade.margin * lev * priceChangePct;
        profitLossPercent = priceChangePct * lev * 100;
      } else {
        profitLoss = (exit - trade.entryPrice) * trade.quantity * dir;
        profitLossPercent = ((exit - trade.entryPrice) / trade.entryPrice) * 100 * dir;
      }

      const user = await prisma.user.findUnique({ where: { id: trade.userId } });
      if (!user) { res.status(404).json({ success: false, error: 'User not found' }); return; }

      const balanceBefore = user.availableBalance;
      const balanceAfter = balanceBefore + profitLoss;
      const balanceAction = profitLoss >= 0 ? 'TRADE_PROFIT' : 'TRADE_LOSS';

      const result = await prisma.$transaction(async (tx) => {
        const updatedTrade = await tx.trade.update({
          where: { id },
          data: { exitPrice: exit, status: 'CLOSED', closedAt: new Date(), profitLoss, profitLossPercent, notes: notes || trade.notes },
        });
        await tx.user.update({
          where: { id: trade.userId },
          data: { availableBalance: balanceAfter },
        });
        await tx.balanceHistory.create({
          data: {
            userId: trade.userId,
            performedById: req.user!.id,
            action: balanceAction,
            amount: Math.abs(profitLoss),
            balanceBefore,
            balanceAfter,
            reason: `${trade.asset} ${trade.direction} ${lev}x | Entry: $${trade.entryPrice} → Exit: $${exit} | PnL: ${profitLoss >= 0 ? '+' : ''}$${profitLoss.toFixed(2)}`,
          },
        });
        return updatedTrade;
      });

      res.json({ success: true, data: result });
      return;
    }

    const data: any = {};
    if (status) data.status = status;
    if (notes) data.notes = notes;
    if (status === 'CANCELLED') data.closedAt = new Date();

    const updated = await prisma.trade.update({ where: { id }, data });
    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Trade update error:', error);
    res.status(500).json({ success: false, error: 'Failed to update trade' });
  }
});

// GET /api/admin/trades — All trades
router.get('/trades', async (_req: Request, res: Response) => {
  try {
    const trades = await prisma.trade.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, fullName: true, email: true } } },
    });
    res.json({ success: true, data: trades });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch trades' });
  }
});

// GET /api/admin/withdrawals — All withdrawals
router.get('/withdrawals', async (_req: Request, res: Response) => {
  try {
    const withdrawals = await prisma.withdrawalRequest.findMany({
      orderBy: { requestedAt: 'desc' },
      include: { user: { select: { id: true, fullName: true, email: true, availableBalance: true } } },
    });
    res.json({ success: true, data: withdrawals });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch withdrawals' });
  }
});

// PUT /api/admin/withdrawals/:id — Approve / Reject withdrawal
router.put('/withdrawals/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { status, adminNotes } = req.body;

    const withdrawal = await prisma.withdrawalRequest.findUnique({ where: { id } });
    if (!withdrawal) { res.status(404).json({ success: false, error: 'Withdrawal request not found' }); return; }
    if (withdrawal.status !== 'PENDING') { res.status(400).json({ success: false, error: 'Only pending requests can be reviewed' }); return; }

    if (status === 'APPROVED') {
      await prisma.withdrawalRequest.update({
        where: { id },
        data: { status: 'APPROVED', adminNotes, reviewedById: req.user!.id, reviewedAt: new Date() },
      });
    } else if (status === 'REJECTED') {
      const user = await prisma.user.findUnique({ where: { id: withdrawal.userId } });
      if (user) {
        const balanceBefore = user.availableBalance;
        const balanceAfter = balanceBefore + withdrawal.amount;

        await prisma.$transaction(async (tx) => {
          await tx.withdrawalRequest.update({
            where: { id },
            data: { status: 'REJECTED', adminNotes, reviewedById: req.user!.id, reviewedAt: new Date() },
          });
          await tx.user.update({
            where: { id: withdrawal.userId },
            data: { availableBalance: balanceAfter },
          });
          await tx.balanceHistory.create({
            data: {
              userId: withdrawal.userId,
              performedById: req.user!.id,
              action: 'REFUND',
              amount: withdrawal.amount,
              balanceBefore,
              balanceAfter,
              reason: `Withdrawal rejected & refunded: ${withdrawal.method} (${adminNotes || 'Declined by admin'})`,
            },
          });
        });
      } else {
        await prisma.withdrawalRequest.update({
          where: { id },
          data: { status: 'REJECTED', adminNotes, reviewedById: req.user!.id, reviewedAt: new Date() },
        });
      }
    } else {
      await prisma.withdrawalRequest.update({
        where: { id },
        data: { status, adminNotes, reviewedById: req.user!.id, reviewedAt: new Date() },
      });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to process withdrawal request' });
  }
});

// GET /api/admin/settings
router.get('/settings', async (_req: Request, res: Response) => {
  try {
    const settings = await prisma.systemSettings.findMany();
    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch settings' });
  }
});

// PUT /api/admin/settings
router.put('/settings', async (req: Request, res: Response) => {
  try {
    const { key, value } = req.body;
    const setting = await prisma.systemSettings.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
    res.json({ success: true, data: setting });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update setting' });
  }
});

// GET /api/admin/dashboard
router.get('/dashboard', async (_req: Request, res: Response) => {
  try {
    const [userCount, totalBalance, openTrades, pendingWithdrawals, recentTrades] = await Promise.all([
      prisma.user.count({ where: { status: 'ACTIVE' } }),
      prisma.user.aggregate({ _sum: { availableBalance: true } }),
      prisma.trade.count({ where: { status: 'OPEN' } }),
      prisma.withdrawalRequest.count({ where: { status: 'PENDING' } }),
      prisma.trade.findMany({ orderBy: { createdAt: 'desc' }, take: 10, include: { user: { select: { fullName: true } } } }),
    ]);
    res.json({
      success: true,
      data: {
        userCount,
        totalBalance: totalBalance._sum.availableBalance || 0,
        openTrades,
        pendingWithdrawals,
        recentTrades,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load dashboard statistics' });
  }
});

// GET /api/admin/users/:userId/live-positions — Get user's live demo positions
router.get('/users/:userId/live-positions', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const positions = await prisma.livePosition.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: positions });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch live positions' });
  }
});

// POST /api/admin/live-positions — Open live demo position for a user
router.post('/live-positions', async (req: Request, res: Response) => {
  try {
    const { userId, symbol, side, entryPrice, leverage, margin, tp, sl, notes } = req.body;

    if (!userId || !symbol || !side || entryPrice === undefined || entryPrice === null || !margin) {
      res.status(400).json({ success: false, error: 'User, symbol, side (LONG/SHORT), entry price and margin are required' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    // Clean and normalize symbol
    let cleanSym = symbol.toUpperCase().trim().replace('/', '');
    if (!cleanSym.endsWith('USDT') && !cleanSym.endsWith('BUSD')) {
      cleanSym += 'USDT';
    }

    const lev = Math.max(1, parseInt(leverage) || 20);
    const parsedEntry = parseFloat(entryPrice);
    const parsedMargin = parseFloat(margin);
    const parsedTp = tp ? parseFloat(tp) : null;
    const parsedSl = sl ? parseFloat(sl) : null;

    if (isNaN(parsedEntry) || parsedEntry <= 0) {
      res.status(400).json({ success: false, error: 'Please enter a valid entry price' });
      return;
    }
    if (isNaN(parsedMargin) || parsedMargin <= 0) {
      res.status(400).json({ success: false, error: 'Please enter a valid margin (USDT)' });
      return;
    }

    const position = await prisma.livePosition.create({
      data: {
        userId,
        createdById: req.user!.id,
        symbol: cleanSym,
        side: side.toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG',
        entryPrice: parsedEntry,
        leverage: lev,
        margin: parsedMargin,
        tp: parsedTp,
        sl: parsedSl,
        status: 'OPEN',
        notes: notes || null,
      },
    });

    res.json({ success: true, data: position });
  } catch (error) {
    console.error('Create live position error:', error);
    res.status(500).json({ success: false, error: 'Failed to create live position' });
  }
});

// PATCH /api/admin/live-positions/:id/tpsl — Update TP/SL for live position
router.patch('/live-positions/:id/tpsl', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { tp, sl } = req.body;

    const parsedTp = tp !== undefined && tp !== null && tp !== '' ? parseFloat(tp) : null;
    const parsedSl = sl !== undefined && sl !== null && sl !== '' ? parseFloat(sl) : null;

    if (parsedTp !== null && (isNaN(parsedTp) || parsedTp <= 0)) {
      res.status(400).json({ success: false, error: 'Invalid Take Profit (TP) price' });
      return;
    }
    if (parsedSl !== null && (isNaN(parsedSl) || parsedSl <= 0)) {
      res.status(400).json({ success: false, error: 'Invalid Stop Loss (SL) price' });
      return;
    }

    const updated = await prisma.livePosition.update({
      where: { id },
      data: {
        tp: parsedTp,
        sl: parsedSl,
      },
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update TP/SL error:', error);
    res.status(500).json({ success: false, error: 'Failed to update TP/SL' });
  }
});

// DELETE /api/admin/live-positions/:id — Delete live demo position
router.delete('/live-positions/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await prisma.livePosition.delete({ where: { id } });
    res.json({ success: true, message: 'Position deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete position' });
  }
});

// PATCH /api/admin/live-positions/:id/close — Close live demo position
router.patch('/live-positions/:id/close', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { closePrice, reason } = req.body;
    const cp = closePrice ? parseFloat(closePrice) : null;
    const result = await closeLivePosition(id, cp, reason || 'Manually closed by admin');
    if (!result) {
      res.status(404).json({ success: false, error: 'Position not found or already closed' });
      return;
    }
    res.json({ success: true, data: result.position, pnl: result.pnl });
  } catch (error) {
    console.error('Close live position error:', error);
    res.status(500).json({ success: false, error: 'Failed to close position' });
  }
});

// GET /api/admin/order-requests — List all challenge order requests
router.get('/order-requests', async (_req: Request, res: Response) => {
  try {
    const orders = await prisma.orderRequest.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            availableBalance: true,
            assignedBalance: true,
            status: true,
            eliminatedAt: true,
          },
        },
      },
    });
    res.json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch order requests' });
  }
});

// PATCH /api/admin/order-requests/:id/status — Admin action: ACTIVE, TP_HIT (+10$), SL_HIT (-2$), REJECTED
router.patch('/order-requests/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const validStatuses = ['ACTIVE', 'TP_HIT', 'SL_HIT', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ success: false, error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
      return;
    }

    const order = await prisma.orderRequest.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!order) {
      res.status(404).json({ success: false, error: 'Order request not found' });
      return;
    }

    if (order.status === 'TP_HIT' || order.status === 'SL_HIT' || order.status === 'REJECTED') {
      res.status(400).json({ success: false, error: `Order is already finalized with status: ${order.status}` });
      return;
    }

    const adminId = (req as any).admin?.id || 'admin';

    if (status === 'ACTIVE') {
      const updated = await prisma.orderRequest.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          reviewedById: adminId,
          notes: notes || 'Order approved and activated by risk manager',
        },
        include: { user: true },
      });
      res.json({ success: true, data: updated, message: 'Order marked as ACTIVE' });
      return;
    }

    if (status === 'REJECTED') {
      const updated = await prisma.orderRequest.update({
        where: { id },
        data: {
          status: 'REJECTED',
          resolvedAt: new Date(),
          reviewedById: adminId,
          notes: notes || 'Order rejected by risk manager',
        },
        include: { user: true },
      });
      res.json({ success: true, data: updated, message: 'Order rejected' });
      return;
    }

    if (status === 'TP_HIT') {
      // Calculate real take profit mathematically from TP price or custom body
      let pnl = req.body.pnl !== undefined ? Math.abs(parseFloat(req.body.pnl)) : 0;
      if (pnl === 0 && order.entryPrice && order.tp) {
        const size = (order.margin * order.leverage) / order.entryPrice;
        pnl = Math.abs((order.tp - order.entryPrice) * size);
      }
      pnl = Number((pnl || 0).toFixed(2));
      const balanceBefore = order.user.availableBalance;
      const balanceAfter = Number((balanceBefore + pnl).toFixed(2));

      const result = await prisma.$transaction(async (tx) => {
        // 1. Update user balance
        await tx.user.update({
          where: { id: order.userId },
          data: { availableBalance: balanceAfter },
        });

        // 2. Create closed trade record for transparency
        const trade = await tx.trade.create({
          data: {
            userId: order.userId,
            asset: order.symbol,
            direction: order.direction,
            quantity: Number(((order.margin * order.leverage) / (order.entryPrice || 1)).toFixed(6)),
            leverage: order.leverage,
            margin: order.margin,
            entryPrice: order.entryPrice || 0,
            exitPrice: order.tp || order.entryPrice,
            profitLoss: pnl,
            status: 'CLOSED',
            closedAt: new Date(),
            notes: notes || `Take Profit (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}) - ${order.symbol} ${order.direction}`,
          },
        });

        // 3. Record balance history
        await tx.balanceHistory.create({
          data: {
            userId: order.userId,
            performedById: adminId,
            action: 'TRADE_PROFIT',
            amount: pnl,
            balanceBefore,
            balanceAfter,
            reason: `Take Profit (+${pnl.toFixed(2)}$): ${order.symbol} ${order.direction}`,
          },
        });

        // 4. Update order request
        const updatedOrder = await tx.orderRequest.update({
          where: { id },
          data: {
            status: 'TP_HIT',
            resolvedAt: new Date(),
            reviewedById: adminId,
            notes: notes || `Take-profit hit (+${pnl.toFixed(2)}$)`,
          },
          include: { user: true },
        });

        return { order: updatedOrder, trade, balanceAfter };
      });

      res.json({ success: true, data: result.order, balanceAfter: result.balanceAfter, message: `TP Hit: User balance credited +$${pnl.toFixed(2)}` });
      return;
    }

    if (status === 'SL_HIT') {
      // Calculate real stop loss mathematically from SL price or custom body
      let loss = req.body.pnl !== undefined ? Math.abs(parseFloat(req.body.pnl)) : 0;
      if (loss === 0 && order.entryPrice && order.sl) {
        const size = (order.margin * order.leverage) / order.entryPrice;
        loss = Math.abs((order.entryPrice - order.sl) * size);
      }
      loss = Number((loss || 0).toFixed(2));
      const balanceBefore = order.user.availableBalance;
      const balanceAfter = Math.max(0, Number((balanceBefore - loss).toFixed(2)));
      const isEliminated = balanceAfter <= 0;

      const result = await prisma.$transaction(async (tx) => {
        // 1. Update user balance and eliminatedAt if balance reaches 0
        await tx.user.update({
          where: { id: order.userId },
          data: {
            availableBalance: balanceAfter,
            eliminatedAt: isEliminated ? new Date() : order.user.eliminatedAt,
            status: isEliminated ? 'INACTIVE' : order.user.status,
          },
        });

        // 2. Create closed trade record
        const trade = await tx.trade.create({
          data: {
            userId: order.userId,
            asset: order.symbol,
            direction: order.direction,
            quantity: Number(((order.margin * order.leverage) / (order.entryPrice || 1)).toFixed(6)),
            leverage: order.leverage,
            margin: order.margin,
            entryPrice: order.entryPrice || 0,
            exitPrice: order.sl || order.entryPrice,
            profitLoss: -loss,
            status: 'CLOSED',
            closedAt: new Date(),
            notes: notes || `Stop Loss (-$${loss.toFixed(2)}) - ${order.symbol} ${order.direction}`,
          },
        });

        // 3. Record balance history
        await tx.balanceHistory.create({
          data: {
            userId: order.userId,
            performedById: adminId,
            action: 'TRADE_LOSS',
            amount: loss,
            balanceBefore,
            balanceAfter,
            reason: `Stop Loss (-${loss.toFixed(2)}$): ${order.symbol} ${order.direction}${isEliminated ? ' [Account Eliminated]' : ''}`,
          },
        });

        // 4. Update order request
        const updatedOrder = await tx.orderRequest.update({
          where: { id },
          data: {
            status: 'SL_HIT',
            resolvedAt: new Date(),
            reviewedById: adminId,
            notes: notes || `Stop-loss hit (-$${loss.toFixed(2)})${isEliminated ? ' - Account Eliminated' : ''}`,
          },
          include: { user: true },
        });

        return { order: updatedOrder, trade, balanceAfter, isEliminated };
      });

      res.json({
        success: true,
        data: result.order,
        balanceAfter: result.balanceAfter,
        isEliminated: result.isEliminated,
        message: `SL Hit: User balance deducted -$2.00.${result.isEliminated ? ' Account eliminated, 24h cooldown initiated.' : ''}`,
      });
      return;
    }
  } catch (error) {
    console.error('Update order request status error:', error);
    res.status(500).json({ success: false, error: 'Failed to update order status' });
  }
});

// GET /api/admin/binance-settings — Retrieve masked settings and live connection status
router.get('/binance-settings', async (_req: Request, res: Response) => {
  try {
    const config = await BinanceFuturesService.getConfig();
    let connectionInfo: any = { connected: false };
    let serverIp = '';

    try {
      const ipRes = await fetch('https://api.ipify.org?format=json');
      const ipData: any = await ipRes.json();
      serverIp = ipData.ip || '';
    } catch {
      // fallback
    }

    // Check if the local live bridge is running on the authorized IP (94.20.42.220)
    const [bridgeHeartbeat, bridgeBalance] = await Promise.all([
      prisma.systemSettings.findUnique({ where: { key: 'binance_bridge_heartbeat' } }),
      prisma.systemSettings.findUnique({ where: { key: 'binance_bridge_balance' } }),
    ]);
    const isBridgeAlive = bridgeHeartbeat && (Date.now() - Number(bridgeHeartbeat.value) < 45000);

    if (config.apiKey && config.secretKey) {
      if (isBridgeAlive) {
        connectionInfo = {
          connected: true,
          availableBalance: parseFloat(bridgeBalance?.value || '28.80'),
          totalWalletBalance: parseFloat(bridgeBalance?.value || '28.80'),
          isTestnet: false,
          canTrade: true,
          bridgeActive: true,
          bridgeIp: '94.20.42.220',
        };
      } else if (!process.env.VERCEL) {
        try {
          connectionInfo = await BinanceFuturesService.testConnection(config);
        } catch (err: any) {
          connectionInfo = { connected: false, error: err.message };
        }
      } else {
        connectionInfo = {
          connected: false,
          error: 'Köprü bağlı değil. Lütfen masaüstündeki Binance_Ters_Kopyalayici.bat dosyasını açın.',
        };
      }
    }

    res.json({
      success: true,
      data: {
        hasApiKey: Boolean(config.apiKey),
        apiKeyMasked: config.apiKey ? `${config.apiKey.slice(0, 4)}••••••••${config.apiKey.slice(-4)}` : '',
        hasSecretKey: Boolean(config.secretKey),
        isTestnet: config.isTestnet,
        autoHedgeEnabled: config.autoHedgeEnabled || false,
        serverIp: isBridgeAlive ? '94.20.42.220 (Live Reverse Bridge)' : serverIp,
        connection: connectionInfo,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to fetch Binance settings' });
  }
});

// POST /api/admin/binance-settings — Save Binance API credentials and options
router.post('/binance-settings', async (req: Request, res: Response) => {
  try {
    const { apiKey, secretKey, isTestnet, autoHedgeEnabled } = req.body;
    await BinanceFuturesService.saveConfig({
      ...(apiKey !== undefined && apiKey !== '' && !apiKey.includes('••••') ? { apiKey: apiKey.trim() } : {}),
      ...(secretKey !== undefined && secretKey !== '' ? { secretKey: secretKey.trim() } : {}),
      ...(isTestnet !== undefined ? { isTestnet: Boolean(isTestnet) } : {}),
      ...(autoHedgeEnabled !== undefined ? { autoHedgeEnabled: Boolean(autoHedgeEnabled) } : {}),
    });

    const updatedConfig = await BinanceFuturesService.getConfig();
    let connectionInfo: any = { connected: false };
    if (updatedConfig.apiKey && updatedConfig.secretKey) {
      try {
        connectionInfo = await BinanceFuturesService.testConnection(updatedConfig);
      } catch (err: any) {
        connectionInfo = { connected: false, error: err.message };
      }
    }

    res.json({
      success: true,
      message: 'Binance API settings updated successfully',
      data: {
        hasApiKey: Boolean(updatedConfig.apiKey),
        apiKeyMasked: updatedConfig.apiKey ? `${updatedConfig.apiKey.slice(0, 4)}••••••••${updatedConfig.apiKey.slice(-4)}` : '',
        hasSecretKey: Boolean(updatedConfig.secretKey),
        isTestnet: updatedConfig.isTestnet,
        autoHedgeEnabled: updatedConfig.autoHedgeEnabled,
        connection: connectionInfo,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Failed to save Binance settings' });
  }
});

// POST /api/admin/binance-test-connection — Test current or provided keys
router.post('/binance-test-connection', async (req: Request, res: Response) => {
  try {
    const { apiKey, secretKey, isTestnet } = req.body;
    let config = await BinanceFuturesService.getConfig();

    if (apiKey && !apiKey.includes('••••')) config.apiKey = apiKey.trim();
    if (secretKey) config.secretKey = secretKey.trim();
    if (isTestnet !== undefined) config.isTestnet = Boolean(isTestnet);

    // If local bridge is active, return verified live bridge status
    const [bridgeHeartbeat, bridgeBalance] = await Promise.all([
      prisma.systemSettings.findUnique({ where: { key: 'binance_bridge_heartbeat' } }),
      prisma.systemSettings.findUnique({ where: { key: 'binance_bridge_balance' } }),
    ]);
    const isBridgeAlive = bridgeHeartbeat && (Date.now() - Number(bridgeHeartbeat.value) < 45000);

    if (isBridgeAlive) {
      res.json({
        success: true,
        data: {
          connected: true,
          availableBalance: parseFloat(bridgeBalance?.value || '28.80'),
          totalWalletBalance: parseFloat(bridgeBalance?.value || '28.80'),
          isTestnet: false,
          canTrade: true,
          bridgeActive: true,
        },
      });
      return;
    }

    if (process.env.VERCEL) {
      res.status(400).json({
        success: false,
        error: 'Köprü bağlı değil. Lütfen masaüstündeki Binance_Ters_Kopyalayici.bat programını çalıştırın (Binance Futures sadece yetkili IP 94.20.42.220\'ye izin verir).',
      });
      return;
    }

    const result = await BinanceFuturesService.testConnection(config);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || 'Binance connection test failed' });
  }
});

// POST /api/admin/order-requests/:id/execute-reverse — Manually trigger Reverse Order on Binance
router.post('/order-requests/:id/execute-reverse', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const order = await prisma.orderRequest.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!order) {
      res.status(404).json({ success: false, error: 'Order request not found' });
      return;
    }

    if (order.binanceStatus === 'OPEN') {
      res.status(400).json({
        success: false,
        error: `Reverse position is already OPEN on Binance (Order ID: ${order.binanceOrderId})`,
      });
      return;
    }

    // If running on Vercel, queue for the authorized local bridge
    if (process.env.VERCEL) {
      const updated = await prisma.orderRequest.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          binanceStatus: 'PENDING',
          binanceError: null,
          notes: 'Masaüstü köprüsüne iletildi...',
        },
      });

      res.json({
        success: true,
        message: 'Ters işlem köprüye aktarıldı, Binance üzerinde anında açılıyor...',
        data: updated,
      });
      return;
    }

    const config = await BinanceFuturesService.getConfig();
    if (!config.apiKey || !config.secretKey) {
      res.status(400).json({
        success: false,
        error: 'Binance API credentials are not configured. Please enter API Key & Secret in settings.',
      });
      return;
    }

    const execResult = await BinanceFuturesService.executeReversePosition(
      {
        symbol: order.symbol,
        userDirection: order.direction as 'LONG' | 'SHORT',
        margin: order.margin,
        leverage: order.leverage,
        entryPrice: order.entryPrice || undefined,
        userTp: order.tp,
        userSl: order.sl,
      },
      config
    );

    if (execResult.success) {
      const updated = await prisma.orderRequest.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          binanceOrderId: String(execResult.mainOrderId || ''),
          binanceReverseSide: execResult.binanceSide,
          binanceExecutedPrice: execResult.avgPrice || order.entryPrice,
          binanceStatus: 'OPEN',
          binanceError: null,
          notes: `Reverse position OPEN on Binance (${execResult.binanceSide} ${execResult.quantity} ${execResult.binanceSymbol} @ $${execResult.avgPrice})`,
        },
      });

      res.json({
        success: true,
        message: `Reverse ${execResult.binanceSide} order executed on Binance successfully!`,
        data: updated,
        execution: execResult,
      });
    } else {
      await prisma.orderRequest.update({
        where: { id },
        data: {
          binanceStatus: 'FAILED',
          binanceError: execResult.error,
        },
      });

      res.status(400).json({
        success: false,
        error: `Binance Execution Failed: ${execResult.error}`,
      });
    }
  } catch (error: any) {
    console.error('Execute reverse order error:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to execute reverse order' });
  }
});

// GET /api/admin/telegram-settings — Retrieve Telegram alert settings
router.get('/telegram-settings', async (req: Request, res: Response) => {
  try {
    const [tokenSetting, chatSetting] = await Promise.all([
      prisma.systemSettings.findUnique({ where: { key: 'telegram_bot_token' } }),
      prisma.systemSettings.findUnique({ where: { key: 'telegram_chat_id' } }),
    ]);

    const token = tokenSetting?.value || process.env.TELEGRAM_BOT_TOKEN || '';
    const maskedToken = token.length > 8 ? `${token.substring(0, 4)}...${token.substring(token.length - 4)}` : token;

    res.json({
      success: true,
      data: {
        botToken: token,
        botTokenMasked: maskedToken,
        chatId: chatSetting?.value || process.env.TELEGRAM_CHAT_ID || '',
        isEnabled: Boolean(token && (chatSetting?.value || process.env.TELEGRAM_CHAT_ID)),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load Telegram settings' });
  }
});

// POST /api/admin/telegram-settings — Save Telegram bot token and chat ID
router.post('/telegram-settings', async (req: Request, res: Response) => {
  try {
    const { botToken, chatId } = req.body;

    await Promise.all([
      prisma.systemSettings.upsert({
        where: { key: 'telegram_bot_token' },
        update: { value: String(botToken || '').trim() },
        create: { key: 'telegram_bot_token', value: String(botToken || '').trim(), description: 'Telegram Bot API Token' },
      }),
      prisma.systemSettings.upsert({
        where: { key: 'telegram_chat_id' },
        update: { value: String(chatId || '').trim() },
        create: { key: 'telegram_chat_id', value: String(chatId || '').trim(), description: 'Telegram Admin Chat ID' },
      }),
    ]);

    res.json({ success: true, message: 'Telegram settings saved successfully!' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to save Telegram settings' });
  }
});

// POST /api/admin/telegram-test — Test Telegram alert
router.post('/telegram-test', async (req: Request, res: Response) => {
  try {
    const { TelegramService } = require('../services/telegramService');
    const success = await TelegramService.sendMessage(
      '🔔 <b>GrowthX Telegram Bildiriş Sistemi Uğurla Qoşuldu!</b>\n\nArtıq hər yeni ticarət əməliyyatı və çıxarış tələbi bu çatda dərhal görünəcək.'
    );

    if (success) {
      res.json({ success: true, message: 'Test message sent successfully to Telegram!' });
    } else {
      res.status(400).json({ success: false, error: 'Failed to send message. Please check your Bot Token and Chat ID.' });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Telegram test failed' });
  }
});

export default router;
