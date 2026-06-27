'use strict';
const { Markup } = require('telegraf');
const { getOrCreateUser, getRealm, getRealmComment } = require('../database');

// ─── Owner check ──────────────────────────────────────────────────────────────
function isOwner(userId) {
  return (process.env.ADMIN_IDS || '')
    .split(',').map(s => s.trim()).filter(Boolean)
    .includes(String(userId));
}

// ─── Menu text ────────────────────────────────────────────────────────────────
const WELCOME = `✨ *Hiii~! I'm Yuki v2.0!* ✨

Nya~ I'm your playful AI companion uwu! 💕
Soul economy, games, quests, shop and more~

👇 *Pick a category to explore!*`;

const SECTIONS = {
  soul: {
    title: '👻 *SOUL SYSTEM*',
    body: `
/balance — Soul balance & realm 💰
/claim — Daily soul (streak bonus!) 🎁
/give @user amount — Send soul 💸
/top — Top 10 richest users 🏆

*Realm tiers:*
💀 Mortal    0 – 1,000
👻 Astral    1,001 – 5,000
✨ Luminous  5,001 – 15,000
🌟 Nexus     15,001 – 50,000
⚡ Zenith    50,001 – 150,000
👑 Divine    150,001+`,
  },
  economy: {
    title: '🎲 *ECONOMY & RISK*',
    body: `
/work — Earn soul (30 min cooldown) 💼
/steal @user — 20% chance to steal 50–200 soul 🗡️
/duel @user amount — 50/50 winner takes all ⚔️
/shop — Buy items 🛒
/use <item> — Use an item from inventory 🎒`,
  },
  games: {
    title: '🎮 *GAMES*',
    body: `
/duel @user amount — Challenge to a soul duel ⚔️
/steal @user — Attempt a sneaky heist 🗡️

*Items that affect games:*
🍀 LuckyCharm — +10% duel win chance
🛡️ Shield — Block 1 steal attempt`,
  },
  media: {
    title: '🎬 *MEDIA & TOOLS*',
    body: `
/ping — Check bot latency 🏓
/about — About Yuki 🌸
/profile — Your profile card 📋`,
  },
  admin: {
    title: '🛡️ *ADMIN & SAFETY*',
    body: `
*Requires \`can_restrict_members\` permission:*
/warn @user [reason] — Issue warning ⚠️
/mute @user [minutes] — Restrict messaging 🔇
/ban @user [reason] — Ban from group 🔨
/unwarn @user — Remove one warning ✅
/warnings @user — View warning history 📋`,
  },
  chat: {
    title: '💬 *CHAT SETTINGS*',
    body: `
Just talk to me and I'll reply nya~! 💕

• DM me directly anytime
• Mention me or reply to me in groups
• Powered by Groq AI uwu 🌸`,
  },
  quests: {
    title: '📋 *DAILY QUESTS*',
    body: `
/quests — View today's quest progress 📋

*Daily quests reset at midnight:*
✅ Use /claim once
✅ Use /work twice
✅ Win a /duel

*Complete all 3 = +300 soul bonus!* 🎉`,
  },
  streak: {
    title: '🔥 *STREAK SYSTEM*',
    body: `
/claim daily to build your streak! 🔥

*Claim reward = 100 × streak soul*
Max streak: 7 days (700 soul/day!)

Miss a day? Streak resets to 1 😢
🧊 StreakFreeze — Saves your streak once!

/claim to see your current streak~`,
  },
  owner: {
    title: '👑 *OWNER PANEL*',
    body: `
/addSoul @user amount — Grant soul
/removeSoul @user amount — Deduct soul
/setSoul @user amount — Set exact balance
/reset @user — Reset to 500 soul
/stats — Bot-wide statistics 📊
/giftAll amount — Give soul to all users 🎁`,
  },
  social: {
    title: '💍 *SOCIAL*',
    body: `
/marry @user — Propose marriage 💍
Partners get +10% on /claim!

/divorce — End a marriage (-200 soul) 💔`,
  },
};

// ─── Keyboard builders ────────────────────────────────────────────────────────
function mainMenu(userId) {
  const rows = [
    [
      Markup.button.callback('👻 SOUL SYSTEM',    'menu_soul'),
      Markup.button.callback('🎲 ECONOMY & RISK', 'menu_economy'),
    ],
    [
      Markup.button.callback('🎮 GAMES',          'menu_games'),
      Markup.button.callback('🎬 MEDIA & TOOLS',  'menu_media'),
    ],
    [
      Markup.button.callback('🛡️ ADMIN & SAFETY', 'menu_admin'),
      Markup.button.callback('💬 CHAT SETTINGS',  'menu_chat'),
    ],
    [
      Markup.button.callback('📋 QUESTS',         'menu_quests'),
      Markup.button.callback('🔥 STREAK',         'menu_streak'),
    ],
    [
      Markup.button.callback('💍 SOCIAL',         'menu_social'),
    ],
  ];
  if (isOwner(userId)) {
    rows.push([Markup.button.callback('👑 OWNER PANEL', 'menu_owner')]);
  }
  return Markup.inlineKeyboard(rows);
}

const BACK_KB = Markup.inlineKeyboard([[Markup.button.callback('◀️  Back', 'menu_main')]]);

// ─── Register ─────────────────────────────────────────────────────────────────
function register(bot) {

  // /start
  bot.start(async ctx => {
    try {
      await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      await ctx.reply(WELCOME, { parse_mode: 'Markdown', ...mainMenu(ctx.from.id) });
    } catch (err) { console.error('/start error:', err.message); }
  });

  // /help
  bot.help(async ctx => {
    try {
      await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      await ctx.reply(WELCOME, { parse_mode: 'Markdown', ...mainMenu(ctx.from.id) });
    } catch (err) { console.error('/help error:', err.message); }
  });

  // /ping
  bot.command('ping', async ctx => {
    try {
      const t   = Date.now();
      const msg = await ctx.reply('🏓 Pinging…');
      await ctx.telegram.editMessageText(
        ctx.chat.id, msg.message_id, undefined,
        `🏓 *Pong!* \`${Date.now() - t}ms\` nya~ ✨`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/ping error:', err.message); }
  });

  // /about
  bot.command('about', async ctx => {
    try {
      await ctx.reply(
        `🌸 *About Yuki v2.0* 🌸\n\n` +
        `Nya~ I'm *Yuki*, your playful AI companion! uwu 💕\n\n` +
        `✨ Soul economy & realm system\n` +
        `🔥 Daily streak bonuses\n` +
        `📋 Daily quests\n` +
        `🛒 Item shop\n` +
        `💍 Marriage system\n` +
        `🛡️ Group moderation\n` +
        `🤖 AI-powered chat\n\n` +
        `_Made with love and lots of nya~'s! 🌺_`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/about error:', err.message); }
  });

  // /balance
  bot.command('balance', async ctx => {
    try {
      const user  = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const realm = getRealm(user.soul);
      const note  = getRealmComment(realm.name);
      const partnerLine = user.partnerId ? `💍 Married: \`${user.partnerId}\`\n` : '';
      await ctx.reply(
        `💫 *Soul Balance* 💫\n\n` +
        `👤 *${esc(user.name)}*\n` +
        `👻 Soul: \`${user.soul.toLocaleString()}\`\n` +
        `${realm.emoji} Realm: *${realm.name}*\n` +
        `🔥 Streak: \`${user.streak}\` day(s)\n` +
        partnerLine +
        `\n_"${note}"_ — Yuki`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/balance error:', err.message); }
  });

  // /profile
  bot.command('profile', async ctx => {
    try {
      const user  = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const realm = getRealm(user.soul);
      const inv   = user.inventory.length ? user.inventory.join(', ') : 'Empty';
      await ctx.reply(
        `🌸 *Profile Card* 🌸\n\n` +
        `👤 Name: *${esc(user.name)}*\n` +
        `🆔 Username: ${user.username ? '@' + user.username : 'None'}\n` +
        `👻 Soul: \`${user.soul.toLocaleString()}\`\n` +
        `${realm.emoji} Realm: *${realm.name}*\n` +
        `🔥 Streak: \`${user.streak}\` day(s)\n` +
        `⚠️ Warnings: \`${user.warnings}\`\n` +
        `🎒 Inventory: ${inv}\n` +
        `💍 Partner: ${user.partnerId ? `\`${user.partnerId}\`` : 'None'}\n` +
        `📅 Joined: \`${user.createdAt.toDateString()}\`\n\n` +
        `_Nya~ looking great today uwu!_ 💕`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/profile error:', err.message); }
  });

  // ── Menu callbacks ──────────────────────────────────────────────────────────
  bot.action('menu_main', async ctx => {
    try {
      await ctx.editMessageText(WELCOME, { parse_mode: 'Markdown', ...mainMenu(ctx.from.id) });
      await ctx.answerCbQuery();
    } catch (err) {
      console.error('menu_main cb error:', err.message);
      try { await ctx.answerCbQuery(); } catch (_) {}
    }
  });

  for (const [key, sec] of Object.entries(SECTIONS)) {
    bot.action(`menu_${key}`, async ctx => {
      try {
        if (key === 'owner' && !isOwner(ctx.from.id)) {
          return ctx.answerCbQuery('Owner only nya~! 👑', { show_alert: true });
        }
        await ctx.editMessageText(`${sec.title}\n${sec.body}`, {
          parse_mode: 'Markdown',
          ...BACK_KB,
        });
        await ctx.answerCbQuery();
      } catch (err) {
        console.error(`menu_${key} cb error:`, err.message);
        try { await ctx.answerCbQuery(); } catch (_) {}
      }
    });
  }
}

function esc(str) {
  return String(str || '').replace(/[_*[\]()~`>#+\-=|{}.!]/g, '\\$&');
}

module.exports = { register, isOwner };
