'use strict';
require('dotenv').config();

// ─── Validate env vars ────────────────────────────────────────────────────────
const { BOT_TOKEN, MONGO_URI } = process.env;
if (!BOT_TOKEN) { console.error('❌ BOT_TOKEN is not set!'); process.exit(1); }
if (!MONGO_URI) { console.error('❌ MONGO_URI is not set!');  process.exit(1); }

const { Telegraf } = require('telegraf');
const { connectDB } = require('./database');
const { getYukiReply } = require('./chat');

const core    = require('./commands/core');
const economy = require('./commands/economy');
const admin   = require('./commands/admin');
const owner   = require('./commands/owner');
const media   = require('./commands/media');

const bot = new Telegraf(BOT_TOKEN);

// ─── Register command modules ─────────────────────────────────────────────────
core.register(bot);
economy.register(bot);
admin.register(bot);
owner.register(bot);
media.register(bot);

// ─── AI Chat handler ──────────────────────────────────────────────────────────
// Responds in DMs always; in groups only when mentioned or replied to
bot.on('text', async ctx => {
  try {
    const text      = ctx.message?.text || '';
    const isPrivate = ctx.chat?.type === 'private';

    if (!isPrivate) {
      const me          = await ctx.telegram.getMe();
      const mentioned   = text.includes(`@${me.username}`);
      const isReplyToMe = ctx.message?.reply_to_message?.from?.id === me.id;
      if (!mentioned && !isReplyToMe) return;
    }

    // Skip commands
    if (text.startsWith('/')) return;

    await ctx.sendChatAction('typing');

    const me      = await ctx.telegram.getMe();
    const cleaned = text.replace(new RegExp(`@${me.username}`, 'gi'), '').trim();
    if (!cleaned) return;

    const reply = await getYukiReply(ctx.from.id, cleaned);
    await ctx.reply(reply, { reply_to_message_id: ctx.message.message_id });
  } catch (err) {
    console.error('Chat handler error:', err.message);
  }
});

// ─── Global error handlers — bot must never crash ─────────────────────────────
bot.catch((err, ctx) => {
  console.error(`Bot error [update ${ctx?.update?.update_id ?? '?'}]:`, err.message);
});

process.on('uncaughtException',  err => console.error('Uncaught exception:',  err));
process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));

// ─── Start ────────────────────────────────────────────────────────────────────
(async () => {
  await connectDB();

  // Polling mode — no webhook, fully Pterodactyl-compatible
  await bot.launch({ dropPendingUpdates: true });
  console.log('🌸 Yuki v2.0 is online and ready nya~! uwu ✨');

  process.once('SIGINT',  () => { console.log('Stopping nya~...'); bot.stop('SIGINT');  });
  process.once('SIGTERM', () => { console.log('Stopping nya~...'); bot.stop('SIGTERM'); });
})();
