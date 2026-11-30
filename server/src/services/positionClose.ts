import prisma from '../prisma';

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

    const user = await tx.user.findUnique({ where: { id: position.userId } });
    if (user) {
      const balanceBefore = user.availableBalance;
      const balanceAfter = balanceBefore + pnl;

      await tx.user.update({
        where: { id: user.id },
        data: { availableBalance: balanceAfter },
      });

      await tx.balanceHistory.create({
        data: {
          userId: user.id,
          performedById: position.createdById || user.id,
          action: pnl >= 0 ? 'PROFIT' : 'LOSS',
          amount: Math.abs(pnl),
          balanceBefore,
          balanceAfter,
          reason: `${position.symbol} ${position.side} ${position.leverage}x ${closeReason || 'Closed'} (${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)})`,
        },
      });

      // Determine the correct label based on actual PnL outcome
      const tradeLabel = pnl >= 0
        ? 'Take Profit (TP) Triggered'
        : 'Stop Loss (SL) Triggered';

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
          notes: closeReason ? tradeLabel : 'Live position closed',
          openedAt: position.createdAt,
          closedAt: new Date(),
        },
      });

      // Request Binance bridge to close reverse position on Binance
      await tx.orderRequest.updateMany({
        where: {
          userId: position.userId,
          symbol: position.symbol,
          status: 'ACTIVE',
        },
        data: {
          status: 'CLOSED',
          binanceStatus: 'CLOSE_REQUESTED',
          resolvedAt: new Date(),
        },
      });
    }

    return { position: updatedPos, pnl };
  });
}
