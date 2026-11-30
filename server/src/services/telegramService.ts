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
   * Tests connection with specific or stored credentials and returns descriptive human-friendly errors
   */
  public static async testMessage(customToken?: string, customChatId?: string): Promise<{ success: boolean; error?: string }> {
    try {
      let token = customToken;
      let chatId = customChatId;

      if (!token || !chatId) {
        const cfg = await this.getConfig();
        token = token || cfg.token;
        chatId = chatId || cfg.chatId;
      }

      if (!token || !chatId) {
        return { success: false, error: 'Bot Token ve Chat ID alanları doldurulmalıdır.' };
      }

      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: '🔔 <b>GrowthX Telegram Bildirim Sistemi Başarıyla Bağlandı!</b>\n\nArtık yatırımcılar işlem açtığında, kapattığında veya çekim talebi verdiğinde bu sohbete anında bildirim gelecektir.',
          parse_mode: 'HTML',
        }),
      });

      const data: any = await res.json();
      if (data.ok) {
        return { success: true };
      }

      const desc = String(data.description || '');
      if (desc.includes('chat not found') || desc.includes("bot can't initiate conversation") || desc.includes('blocked')) {
        return {
          success: false,
          error: 'Telegram Kuralı: Lütfen önce Telegram uygulamasında oluşturduğunuz botu bulun ve "BAŞLAT" (/start) butonuna basın! Ardından tekrar test edin.',
        };
      }

      return {
        success: false,
        error: `Telegram Hatası: ${desc}`,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Telegram sunucusuna bağlanılamadı' };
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
⚡ <b>YENİ İŞLEM BİLDİRİMİ (GrowthX)</b>

👤 <b>Müşteri:</b> ${user.fullName || user.email}
🪙 <b>Parite:</b> <code>${cleanSymbol}</code>
📊 <b>Müşteri Emri:</b> <b>${order.direction}</b>
⚡ <b>TERS İŞLEM (Senin Açacağın):</b> <b>${reverseDirection}</b>

💵 <b>Margin:</b> $${order.margin} (${order.leverage}x) — Hacim: $${notional}
📈 <b>Giriş Fiyatı:</b> $${order.entryPrice}
🎯 <b>Take Profit (TP):</b> ${order.tp ? `$${order.tp}` : 'Yok'}
🛑 <b>Stop Loss (SL):</b> ${order.sl ? `$${order.sl}` : 'Yok'}

💰 <b>Müşteri Bakiyesi:</b> $${user.availableBalance.toFixed(2)}
⏰ <b>Saat:</b> ${new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' })}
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
${emoji} <b>POZİSYON KAPANDI (GrowthX)</b>

👤 <b>Müşteri:</b> ${data.user.fullName || data.user.email}
🪙 <b>Parite:</b> <code>${data.symbol}</code> (${data.direction})
💵 <b>Kapanış Fiyatı:</b> ${data.exitPrice ? `$${data.exitPrice}` : 'Piyasa Fiyatı'}
📈 <b>Kâr / Zarar (PnL):</b> <b>${sign}$${data.pnl.toFixed(2)}</b>
📝 <b>Kapanış Sebebi:</b> ${data.reason || 'Piyasa Kapanışı'}

⏰ <b>Saat:</b> ${new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' })}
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
💳 <b>YENİ ÇEKİM TALEBİ (GrowthX)</b>

👤 <b>Müşteri:</b> ${data.user.fullName || data.user.email}
💵 <b>Çekim Tutarı:</b> $${data.amount.toFixed(2)} USDT
🏦 <b>Ağ / Yöntem:</b> ${data.method}
📬 <b>Cüzdan Adresi / UID:</b> <code>${data.destination}</code>

⏰ <b>Saat:</b> ${new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' })}
`.trim();

    await this.sendMessage(message);
  }
}
