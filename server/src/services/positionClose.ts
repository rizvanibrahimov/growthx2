import prisma from '../prisma';

/**
 * Close a live position on GrowthX and request the bridge to close it on Binance.
 * 
 * IMPORTANT: This function does NOT calculate PnL or update the user's balance.
 * The bridge daemon handles Binance close → fetches real PnL from Binance → updates balance.
 * This prevents fake/incorrect PnL values and ensures 1:1 accuracy with Binance.
 */
export async function closeLivePosition(id: string, closePrice?: number | null, closeReason?: string) {
  return await prisma.$transaction(async (tx) => {
    const position = await tx.livePosition.findUnique({ where: { id } });
    if (!position || position.status === 'CLOSED') {
      return null;
    }

    const cp = closePrice && closePrice > 0 ? closePrice : position.entryPrice;

    // 1. Mark LivePosition as CLOSED (user sees it disappear from active positions)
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

    // 2. Request bridge to close the reverse position on Binance
    // The bridge will: close on Binance → fetch real PnL → update user balance → create trade record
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

    return { position: updatedPos, pnl: 0 };
  });
}
