import prisma from '../prisma';
import { TelegramService } from './telegramService';

/**
 * Close a live position on GrowthX, settle PnL to user balance,
 * create transparent trade ledger entries, and send Telegram notification to owner.
 */
export async function closeLivePosition(id: string, closePrice?: number | null, closeReason?: string) {
  return await prisma.$transaction(async (tx) => {
    const position = await tx.livePosition.findUnique({ where: { id } });
    if (!position || position.status === 'CLOSED') {
      return null;
    }

    const cp = closePrice && closePrice > 0 ? closePrice : position.entryPrice;
    const ep = position.entryPrice;
    const m = position.margin;
    const l = position.leverage;
    const szU = m * l;
    const szC = ep > 0 ? szU / ep : 0;

    let pnl = 0;
    let pnlPercent = 0;
    if (cp > 0 && ep > 0) {
      if (position.side === 'LONG') {
        pnl = (cp - ep) * szC;
        pnlPercent = ((cp / ep) - 1) * l * 100;
      } else {
        pnl = (ep - cp) * szC;
        pnlPercent = (1 - (cp / ep)) * l * 100;
      }
    }

    pnl = Number(pnl.toFixed(2));
    const isProfit = pnl >= 0;
    const absAmount = Math.abs(pnl);

    // 1. Mark LivePosition as CLOSED
    const updatedPos = await tx.livePosition.update({
      where: { id },
      data: {
        status: 'CLOSED',
        closePrice: cp,
        closedAt: new Date(),
        notes: closeReason
          ? `${position.notes ? position.notes + ' | ' : ''}${closeReason}`
          : position.notes,
      },
    });

    // 2. Fetch user to update balance
    const user = await tx.user.findUnique({ where: { id: position.userId } });
    if (user) {
      const balanceBefore = user.availableBalance;
      const balanceAfter = Math.max(0, Number((balanceBefore + pnl).toFixed(2)));
      const isEliminated = balanceAfter <= 0;

      // 3. Update user balance
      await tx.user.update({
        where: { id: user.id },
        data: {
          availableBalance: balanceAfter,
          eliminatedAt: isEliminated ? new Date() : user.eliminatedAt,
          status: isEliminated ? 'INACTIVE' : user.status,
        },
      });

      // 4. Record balance ledger entry
      await tx.balanceHistory.create({
        data: {
          userId: user.id,
          performedById: position.createdById || user.id,
          action: isProfit ? 'TRADE_PROFIT' : 'TRADE_LOSS',
          amount: absAmount,
          balanceBefore,
          balanceAfter,
          reason: `${position.symbol} ${position.side} ${position.leverage}x ${closeReason || 'Closed'} (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)})${isEliminated ? ' [Eliminated]' : ''}`,
        },
      });

      const tradeLabel = closeReason || (isProfit ? 'Take Profit' : 'Market Close');

      // 5. Create closed trade record for user history
      await tx.trade.create({
        data: {
          userId: user.id,
          createdById: position.createdById || null,
          asset: position.symbol,
          direction: position.side === 'LONG' ? 'BUY' : 'SELL',
          leverage: position.leverage,
          margin: position.margin,
          entryPrice: position.entryPrice,
          exitPrice: cp,
          quantity: szC,
          profitLoss: pnl,
          profitLossPercent: pnlPercent,
          status: 'CLOSED',
          notes: tradeLabel,
          openedAt: position.createdAt,
          closedAt: new Date(),
        },
      });

      // 6. Close associated order requests for this position
      await tx.orderRequest.updateMany({
        where: {
          userId: position.userId,
          symbol: position.symbol,
          direction: position.side,
          status: { in: ['PENDING', 'ACTIVE'] },
        },
        data: {
          status: isProfit ? 'TP_HIT' : 'SL_HIT',
          binanceStatus: 'CLOSED',
          resolvedAt: new Date(),
          notes: `Closed (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)})`,
        },
      });

      // 7. Send Telegram Alert to owner
      try {
        await TelegramService.notifyClosedPosition({
          user,
          symbol: position.symbol,
          direction: position.side,
          pnl,
          exitPrice: cp,
          reason: closeReason,
        });
      } catch (tgErr: any) {
        console.warn('[Telegram Closed Alert Error]:', tgErr.message);
      }
    }

    return { position: updatedPos, pnl };
  });
}
