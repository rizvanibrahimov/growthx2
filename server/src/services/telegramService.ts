import prisma from '../prisma';

export class TelegramService {
  /**
   * Retrieves bot token and chat id from SystemSettings or environment variables
   */
  public static async getConfig(): Promise<{ token: string; chatId: string }> {
    try {
      const [tokenSetting, chatSetting] = await Promise.all([
        prisma.systemSettings.findUnique({ where: { key: 'telegram_bot_token' } }),
        prisma.systemSettings.findUnique({ where: { key: 'telegram_chat_id' } }),
      ]);

      const token = tokenSetting?.value || process.env.TELEGRAM_BOT_TOKEN || '';
      const chatId = chatSetting?.value || process.env.TELEGRAM_CHAT_ID || '';

      return { token, chatId };
    } catch {
      return {
        token: process.env.TELEGRAM_BOT_TOKEN || '',
        chatId: process.env.TELEGRAM_CHAT_ID || '',
      };
    }
  }

  /**
   * Sends an instant Telegram message using HTML formatting
   */
  public static async sendMessage(htmlMessage: string): Promise<boolean> {
    try {
      const { token, chatId } = await this.getConfig();
      if (!token || !chatId) {
        // Silently skip if not configured yet
        return false;
      }

      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlMessage,
          parse_mode: 'HTML',
        }),
      });

      const data: any = await res.json();
      return Boolean(data.ok);
    } catch (err: any) {
      console.warn('[Telegram Alert Error]:', err.message);
      return false;
    }
  }

  /**
   * Notification when a trader opens a new position
   */
  public static async notifyNewOrder(order: any, user: any): Promise<void> {
    const reverseDirection = order.direction === 'LONG' ? 'SHORT' : 'LONG';
    const cleanSymbol = order.symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const notional = (order.margin * order.leverage).toFixed(2);

    const message = `
⚡ <b>YENİ TİCARƏT ƏMƏLİYYATI (GrowthX)</b>

👤 <b>Müştəri:</b> ${user.fullName || user.email}
🪙 <b>Cütlük:</b> <code>${cleanSymbol}</code>
📊 <b>Müştəri Əmri:</b> <b>${order.direction}</b>
⚡ <b>TƏRS ƏMƏLİYYAT (Sənin Üçün):</b> <b>${reverseDirection}</b>

💵 <b>Margin:</b> $${order.margin} (${order.leverage}x) — Həcm: $${notional}
📈 <b>Giriş Qiyməti:</b> $${order.entryPrice}
🎯 <b>Take Profit (TP):</b> ${order.tp ? `$${order.tp}` : 'Yoxdur'}
🛑 <b>Stop Loss (SL):</b> ${order.sl ? `$${order.sl}` : 'Yoxdur'}

💰 <b>Müştərinin Balansı:</b> $${user.availableBalance.toFixed(2)}
⏰ <b>Tarix:</b> ${new Date().toLocaleTimeString('az-AZ', { timeZone: 'Asia/Baku' })}
`.trim();

    await this.sendMessage(message);
  }

  /**
   * Notification when a trader closes a position
   */
  public static async notifyClosedPosition(data: {
    user: any;
    symbol: string;
    direction: string;
    pnl: number;
    exitPrice?: number;
    reason?: string;
  }): Promise<void> {
    const isProfit = data.pnl >= 0;
    const sign = isProfit ? '+' : '';
    const emoji = isProfit ? '🟢' : '🔴';

    const message = `
${emoji} <b>ƏMƏLİYYAT BAĞLANDI (GrowthX)</b>

👤 <b>Müştəri:</b> ${data.user.fullName || data.user.email}
🪙 <b>Cütlük:</b> <code>${data.symbol}</code> (${data.direction})
💵 <b>Çıxış Qiyməti:</b> ${data.exitPrice ? `$${data.exitPrice}` : 'Bazar qiyməti'}
📈 <b>Nəticə (PnL):</b> <b>${sign}$${data.pnl.toFixed(2)}</b>
📝 <b>Səbəb:</b> ${data.reason || 'Bazar Kapanışı'}

⏰ <b>Tarix:</b> ${new Date().toLocaleTimeString('az-AZ', { timeZone: 'Asia/Baku' })}
`.trim();

    await this.sendMessage(message);
  }

  /**
   * Notification for new withdrawal request
   */
  public static async notifyWithdrawal(data: {
    user: any;
    amount: number;
    method: string;
    destination: string;
  }): Promise<void> {
    const message = `
💳 <b>YENİ PUL ÇIXARIŞI TƏLƏBİ (GrowthX)</b>

👤 <b>Müştəri:</b> ${data.user.fullName || data.user.email}
💵 <b>Məbləğ:</b> $${data.amount.toFixed(2)} USDT
🏦 <b>Şəbəkə/Üsul:</b> ${data.method}
📬 <b>Ünvan / UID:</b> <code>${data.destination}</code>

⏰ <b>Tarix:</b> ${new Date().toLocaleTimeString('az-AZ', { timeZone: 'Asia/Baku' })}
`.trim();

    await this.sendMessage(message);
  }
}
