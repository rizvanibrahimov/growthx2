import { Router, Request, Response } from 'express';
import prisma from '../prisma';
import { closeLivePosition } from '../services/positionClose';
import { BinanceFuturesService } from '../services/binanceFutures';

const router = Router();

// POST /api/user/heartbeat — Update last activity timestamp (online detection)
router.post('/heartbeat', async (req: Request, res: Response) => {
  try {
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { lastActivity: new Date() },
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false });
  }
});

// GET /api/user/dashboard — User's dashboard summary
router.get('/dashboard', async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    const [user, trades] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.trade.findMany({ where: { userId } }),
    ]);

    if (!user) { res.status(404).json({ success: false, error: 'User not found' }); return; }

    const closedTrades = trades.filter(t => t.status === 'CLOSED');
    const totalProfit = closedTrades.filter(t => (t.profitLoss || 0) > 0).reduce((s, t) => s + (t.profitLoss || 0), 0);
    const totalLoss = closedTrades.filter(t => (t.profitLoss || 0) < 0).reduce((s, t) => s + (t.profitLoss || 0), 0);
    const winRate = closedTrades.length > 0
      ? (closedTrades.filter(t => (t.profitLoss || 0) > 0).length / closedTrades.length) * 100
      : 0;

    // Withdrawable balance rule: Requires min $100 total balance.
    // 60% Trader profit share payout rule: User receives 60% of profits above base capital ($50)
    const baseCapital = user.assignedBalance || 50;
    const netProfit = Math.max(0, user.availableBalance - baseCapital);
    const withdrawable = user.availableBalance >= 100 ? Number((netProfit * 0.60).toFixed(2)) : 0;

    res.json({
      success: true,
      data: {
        balance: {
          assigned: user.assignedBalance,
          available: user.availableBalance,
          withdrawable,
          netProfit,
          eliminatedAt: user.eliminatedAt,
        },
        stats: {
          totalProfit,
          totalLoss,
          netPnL: totalProfit + totalLoss,
          winRate: Math.round(winRate),
          totalTrades: trades.length,
          openTrades: trades.filter(t => t.status === 'OPEN').length,
          closedTrades: closedTrades.length,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load dashboard data' });
  }
});

// GET /api/user/trades — User's trades
router.get('/trades', async (req: Request, res: Response) => {
  try {
    const trades = await prisma.trade.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: trades });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load trades' });
  }
});

// GET /api/user/balance-history — User's balance history
router.get('/balance-history', async (req: Request, res: Response) => {
  try {
    const history = await prisma.balanceHistory.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: history });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load balance history' });
  }
});

// POST /api/user/withdrawal — Submit withdrawal request
router.post('/withdrawal', async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { amount, method, destination, userNotes } = req.body;

    if (!amount || !method || !destination) {
      res.status(400).json({ success: false, error: 'Amount, method, and destination account are required' });
      return;
    }

    const trimmedDest = destination.trim();

    // Strict blockchain address and UID validation
    if (method.includes('TRC20')) {
      const trcRegex = /^T[1-9A-HJ-NP-za-km-z]{33}$/;
      if (!trcRegex.test(trimmedDest)) {
        res.status(400).json({
          success: false,
          error: 'Invalid TRC20 address. It must start with capital "T" and be exactly 34 characters.',
        });
        return;
      }
    } else if (method.includes('BEP20')) {
      const bepRegex = /^0x[a-fA-F0-9]{40}$/;
      if (!bepRegex.test(trimmedDest)) {
        res.status(400).json({
          success: false,
          error: 'Invalid BEP20 address. It must start with "0x" and be exactly 42 characters (hexadecimal).',
        });
        return;
      }
    } else if (method.includes('Binance') || method.includes('UID')) {
      const uidRegex = /^\d{8,10}$/;
      if (!uidRegex.test(trimmedDest)) {
        res.status(400).json({
          success: false,
          error: 'Invalid Binance UID. It must contain only numbers (8 to 10 digits).',
        });
        return;
      }
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) { res.status(404).json({ success: false, error: 'User not found' }); return; }

    // Rule 1: Account total balance must reach at least $100 to unlock withdrawals
    const minThreshold = 100;
    if (user.availableBalance < minThreshold) {
      res.status(400).json({
        success: false,
        error: `Withdrawal threshold not reached. Your total balance must be at least $${minThreshold.toFixed(2)} to unlock withdrawals (current: $${user.availableBalance.toFixed(2)}).`,
      });
      return;
    }

    // Rule 2: Traders can only withdraw net trading profits earned above allocated capital ($50 base)
    // 60% Trader profit share payout rule: User receives 60% of profits, platform fee is 40%
    const baseCapital = user.assignedBalance || 50;
    const netProfit = Math.max(0, user.availableBalance - baseCapital);
    const withdrawableProfit = Number((netProfit * 0.60).toFixed(2));

    if (withdrawableProfit <= 0) {
      res.status(400).json({
        success: false,
        error: `Only trading profits above your allocated capital ($${baseCapital.toFixed(2)}) can be withdrawn (60% trader share). No withdrawable profit available.`,
      });
      return;
    }

    if (amount > withdrawableProfit) {
      res.status(400).json({
        success: false,
        error: `Amount exceeds your withdrawable profit ($${withdrawableProfit.toFixed(2)}). 60% of profits are withdrawable.`,
      });
      return;
    }

    // Rule 3: Network fee check (e.g. TRC20 has $1.00 fee, user cannot withdraw <= fee)
    const networkFee = method.includes('TRC20') ? 1.0 : 0;
    if (amount <= networkFee) {
      res.status(400).json({
        success: false,
        error: `Withdrawal amount must be greater than the network fee ($${networkFee.toFixed(2)} USDT).`,
      });
      return;
    }

    // Proportional deduction from balance: user withdraws 'amount' (their 60% share),
    // so total profit consumed from balance is amount / 0.60
    const totalProfitDeduction = Number((amount / 0.60).toFixed(2));
    if (totalProfitDeduction > user.availableBalance) {
      res.status(400).json({ success: false, error: 'Insufficient available balance' });
      return;
    }

    const balanceBefore = user.availableBalance;
    const balanceAfter = Math.max(0, balanceBefore - totalProfitDeduction);

    const result = await prisma.$transaction(async (tx) => {
      const withdrawal = await tx.withdrawalRequest.create({
        data: {
          userId,
          amount,
          method,
          destination,
          userNotes: userNotes ? `${userNotes} (Trader Share: $${amount.toFixed(2)}, Platform Split 40%: $${(totalProfitDeduction - amount).toFixed(2)})` : `Trader Share: $${amount.toFixed(2)}, Platform Split 40%: $${(totalProfitDeduction - amount).toFixed(2)}`
        },
      });

      // Deduct full consumed profit portion from user balance
      await tx.user.update({
        where: { id: userId },
        data: { availableBalance: balanceAfter },
      });

      // Record transaction in user's balance ledger
      await tx.balanceHistory.create({
        data: {
          userId,
          performedById: userId,
          action: 'WITHDRAWAL',
          amount: totalProfitDeduction,
          balanceBefore,
          balanceAfter,
          reason: `Withdrawal payout: $${amount.toFixed(2)} to ${method} (${destination}) [40% platform share: $${(totalProfitDeduction - amount).toFixed(2)}]`,
        },
      });

      return withdrawal;
    });

    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create withdrawal request' });
  }
});

// GET /api/user/withdrawals — User's withdrawal requests
router.get('/withdrawals', async (req: Request, res: Response) => {
  try {
    const withdrawals = await prisma.withdrawalRequest.findMany({
      where: { userId: req.user!.id },
      orderBy: { requestedAt: 'desc' },
    });
    res.json({ success: true, data: withdrawals });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load withdrawal requests' });
  }
});

// GET /api/user/live-positions — User's active live demo positions
router.get('/live-positions', async (req: Request, res: Response) => {
  try {
    const positions = await prisma.livePosition.findMany({
      where: { userId: req.user!.id, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: positions });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load live positions' });
  }
});

// POST /api/user/live-positions/:id/trigger — Auto-trigger TP or SL
router.post('/live-positions/:id/trigger', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { closePrice, triggerType } = req.body;

    const pos = await prisma.livePosition.findUnique({ where: { id } });
    if (!pos || pos.userId !== req.user!.id || pos.status === 'CLOSED') {
      res.status(404).json({ success: false, error: 'Position not found or already closed' });
      return;
    }

    const reason = triggerType === 'TP' ? 'Take Profit (TP) Triggered' : 'Stop Loss (SL) Triggered';
    const cp = closePrice ? parseFloat(closePrice) : pos.entryPrice;
    const result = await closeLivePosition(id, cp, reason);

    res.json({ success: true, data: result?.position, pnl: result?.pnl });
  } catch (error) {
    console.error('Trigger close error:', error);
    res.status(500).json({ success: false, error: 'Failed to trigger position' });
  }
});

// GET /api/user/order-requests — User's submitted challenge orders
router.get('/order-requests', async (req: Request, res: Response) => {
  try {
    const orders = await prisma.orderRequest.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load order requests' });
  }
});

// POST /api/user/order-requests — Submit challenge order for risk management approval
router.post('/order-requests', async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { symbol, direction, margin, entryPrice, tp, sl } = req.body;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    // 1. Account active check
    if (user.availableBalance <= 0) {
      res.status(400).json({
        success: false,
        error: 'Account is passive/eliminated ($0 balance). Cooldown timer is active.',
      });
      return;
    }

    // 2. Active position limit: Only 1 pending or active order allowed at a time
    const [existingOrder, openPosition] = await Promise.all([
      prisma.orderRequest.findFirst({
        where: {
          userId,
          status: { in: ['PENDING', 'ACTIVE'] },
        },
      }),
      prisma.livePosition.findFirst({
        where: { userId, status: 'OPEN' },
      }),
    ]);

    if (existingOrder || openPosition) {
      res.status(400).json({
        success: false,
        error: 'You already have an active order or position. Maximum 1 open order allowed at a time.',
      });
      return;
    }

    // 3. Symbol & Direction validation
    if (!symbol || typeof symbol !== 'string' || !symbol.trim()) {
      res.status(400).json({ success: false, error: 'Pair / Asset symbol is required (e.g. BTC/USDT).' });
      return;
    }

    const dir = String(direction).toUpperCase();
    if (dir !== 'LONG' && dir !== 'SHORT') {
      res.status(400).json({ success: false, error: 'Position direction must be LONG or SHORT.' });
      return;
    }

    // 4. Margin validation: Max 40% of starting $50 base ($20.00 max)
    const numMargin = parseFloat(margin);
    if (isNaN(numMargin) || numMargin <= 0) {
      res.status(400).json({ success: false, error: 'Margin amount must be greater than 0.' });
      return;
    }
    if (numMargin > 20.0) {
      res.status(400).json({
        success: false,
        error: 'Margin exceeds maximum allowed limit. Max 40% of base capital ($20.00) per order.',
      });
      return;
    }
    if (numMargin > user.availableBalance) {
      res.status(400).json({
        success: false,
        error: `Insufficient balance. Available: $${user.availableBalance.toFixed(2)}, requested margin: $${numMargin.toFixed(2)}.`,
      });
      return;
    }

    // 5. Entry price validation
    const numEntry = parseFloat(entryPrice);
    if (isNaN(numEntry) || numEntry <= 0) {
      res.status(400).json({ success: false, error: 'Valid entry price is required.' });
      return;
    }

    // 6. Leverage fixed at 10x
    const leverage = 10;
    const positionSize = (numMargin * leverage) / numEntry;

    // 7. Stop-Loss (SL) validation: MANDATORY! Loss must equal $2.00 (4% of $50 base)
    const numSl = parseFloat(sl);
    if (isNaN(numSl) || numSl <= 0) {
      res.status(400).json({
        success: false,
        error: 'Stop-Loss (SL) is MANDATORY. Loss amount must equal $2.00 (4% risk rule).',
      });
      return;
    }

    const slLoss = dir === 'LONG'
      ? (numEntry - numSl) * positionSize
      : (numSl - numEntry) * positionSize;

    if (slLoss <= 0) {
      res.status(400).json({
        success: false,
        error: dir === 'LONG'
          ? 'Stop-Loss price must be lower than entry price for LONG.'
          : 'Stop-Loss price must be higher than entry price for SHORT.',
      });
      return;
    }

    // Allow +- $0.25 tolerance for price decimals
    if (Math.abs(slLoss - 2.0) > 0.25) {
      res.status(400).json({
        success: false,
        error: `Stop-Loss must be set to exactly $2.00 loss (4% risk rule). Current calculated SL loss: $${slLoss.toFixed(2)}.`,
      });
      return;
    }

    // 8. Take-Profit (TP) validation: MANDATORY! Max profit is $10.00 (20% of $50 base)
    const numTp = parseFloat(tp);
    if (isNaN(numTp) || numTp <= 0) {
      res.status(400).json({
        success: false,
        error: 'Take-Profit (TP) is MANDATORY. Max target profit is $10.00.',
      });
      return;
    }

    const tpProfit = dir === 'LONG'
      ? (numTp - numEntry) * positionSize
      : (numEntry - numTp) * positionSize;

    if (tpProfit <= 0) {
      res.status(400).json({
        success: false,
        error: dir === 'LONG'
          ? 'Take-Profit price must be higher than entry price for LONG.'
          : 'Take-Profit price must be lower than entry price for SHORT.',
      });
      return;
    }

    if (tpProfit > 10.25) {
      res.status(400).json({
        success: false,
        error: `Take-Profit profit target cannot exceed $10.00 (20% target rule). Current calculated profit: $${tpProfit.toFixed(2)}.`,
      });
      return;
    }

    // Create OrderRequest directly as ACTIVE
    let order = await prisma.orderRequest.create({
      data: {
        userId,
        symbol: symbol.toUpperCase().trim(),
        direction: dir,
        leverage,
        margin: numMargin,
        entryPrice: numEntry,
        tp: numTp,
        sl: numSl,
        status: 'ACTIVE',
        reviewedById: 'auto-system',
        notes: 'Order placed via terminal and auto-activated',
      },
    });

    // Automatically execute Reverse Order on Binance Futures
    try {
      const binanceConfig = await BinanceFuturesService.getConfig();
      if (binanceConfig.apiKey && binanceConfig.secretKey) {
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
          binanceConfig
        );

        if (execResult.success) {
          order = await prisma.orderRequest.update({
            where: { id: order.id },
            data: {
              status: 'ACTIVE',
              binanceOrderId: String(execResult.mainOrderId || ''),
              binanceReverseSide: execResult.binanceSide,
              binanceExecutedPrice: execResult.avgPrice || order.entryPrice,
              binanceStatus: 'OPEN',
              binanceError: null,
              notes: `Auto-Hedged on Binance (${execResult.binanceSide} ${execResult.quantity} @ $${execResult.avgPrice})`,
            },
          });
        } else {
          order = await prisma.orderRequest.update({
            where: { id: order.id },
            data: {
              binanceStatus: 'FAILED',
              binanceError: execResult.error,
            },
          });
        }
      }
    } catch (hedgeErr: any) {
      console.error('[Auto-Hedge Error]:', hedgeErr.message);
    }

    res.json({ success: true, data: order });
  } catch (error) {
    console.error('Submit order request error:', error);
    res.status(500).json({ success: false, error: 'Failed to submit order request' });
  }
});

// POST /api/user/reload-account — Free $50 reload after 24h cooldown if eliminated
router.post('/reload-account', async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    if (user.availableBalance > 0) {
      res.status(400).json({
        success: false,
        error: `Account is not eliminated. You still have $${user.availableBalance.toFixed(2)} in your balance.`,
      });
      return;
    }

    const now = Date.now();
    const cooldownMs = 24 * 60 * 60 * 1000;

    // If eliminatedAt is not set, set it now
    if (!user.eliminatedAt) {
      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { eliminatedAt: new Date() },
      });
      res.status(400).json({
        success: false,
        error: '24-hour cooldown timer started. You can reload your $50 capital once the timer expires.',
        cooldownRemainingSeconds: 24 * 3600,
        eliminatedAt: updatedUser.eliminatedAt,
      });
      return;
    }

    const elapsed = now - new Date(user.eliminatedAt).getTime();
    if (elapsed < cooldownMs) {
      const remainingSeconds = Math.ceil((cooldownMs - elapsed) / 1000);
      const hours = Math.floor(remainingSeconds / 3600);
      const minutes = Math.floor((remainingSeconds % 3600) / 60);
      res.status(400).json({
        success: false,
        error: `Cooldown period active. You can reload your account in ${hours}h ${minutes}m.`,
        cooldownRemainingSeconds: remainingSeconds,
        eliminatedAt: user.eliminatedAt,
      });
      return;
    }

    // 24 hours passed — reload account to $50
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          availableBalance: 50.0,
          assignedBalance: 50.0,
          eliminatedAt: null,
          status: 'ACTIVE',
        },
      });

      await tx.balanceHistory.create({
        data: {
          userId,
          performedById: userId,
          action: 'RESET',
          amount: 50.0,
          balanceBefore: 0,
          balanceAfter: 50.0,
          reason: 'Challenge Cooldown Reload (Free $50 Starting Capital)',
        },
      });

      return updated;
    });

    res.json({
      success: true,
      message: 'Account successfully reloaded with $50 starting capital!',
      user: {
        availableBalance: result.availableBalance,
        assignedBalance: result.assignedBalance,
        eliminatedAt: result.eliminatedAt,
      },
    });
  } catch (error) {
    console.error('Reload account error:', error);
    res.status(500).json({ success: false, error: 'Failed to reload account' });
  }
});

export default router;
