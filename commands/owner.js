'use strict';
const { User, updateSoul, setSoulAmount, getRealm } = require('../database');

// ─── Owner guard ──────────────────────────────────────────────────────────────
function isOwner(userId) {
  return (process.env.ADMIN_IDS || '')
    .split(',').map(s => s.trim()).filter(Boolean)
    .includes(String(userId));
}

function ownerOnly(fn) {
  return async ctx => {
    if (!isOwner(ctx.from.id)) return ctx.reply("❌ Nya~ only my owner can do that uwu! 👑");
    try { await fn(ctx); }
    catch (err) { console.error('Owner cmd error:', err.message); }
  };
}

// ─── Target resolution ────────────────────────────────────────────────────────
async function resolveUser(ctx) {
  if (ctx.message?.reply_to_message?.from) {
    return await User.findOne({ userId: String(ctx.message.reply_to_message.from.id) });
  }
  const args    = (ctx.message?.text || '').split(' ').slice(1);
  const mention = args.find(a => a.startsWith('@'));
  if (mention) return await User.findOne({ username: mention.replace('@', '') });
  return null;
}

function numArg(ctx) {
  const args = (ctx.message?.text || '').split(' ').slice(1);
  return parseInt(args.find(a => !a.startsWith('@') && !isNaN(parseInt(a))));
}

// ─── Register ─────────────────────────────────────────────────────────────────
function register(bot) {

  // /addSoul
  bot.command('addSoul', ownerOnly(async ctx => {
    const user   = await resolveUser(ctx);
    const amount = numArg(ctx);
    if (!user)            return ctx.reply('❌ User not found — they must interact with the bot first nya~');
    if (!amount || amount <= 0) return ctx.reply('❌ Provide a valid amount uwu~');
    await updateSoul(user.userId, amount);
    await ctx.reply(
      `Nya~ I gave *${amount} soul* to *${user.name}*-san! They're so lucky uwu 🎁✨`,
      { parse_mode: 'Markdown' },
    );
  }));

  // /removeSoul
  bot.command('removeSoul', ownerOnly(async ctx => {
    const user   = await resolveUser(ctx);
    const amount = numArg(ctx);
    if (!user)            return ctx.reply('❌ User not found nya~');
    if (!amount || amount <= 0) return ctx.reply('❌ Provide a valid amount uwu~');
    await updateSoul(user.userId, -amount);
    await ctx.reply(
      `Hehe I took *${amount} soul* from *${user.name}*-san nya~ 😈`,
      { parse_mode: 'Markdown' },
    );
  }));

  // /setSoul
  bot.command('setSoul', ownerOnly(async ctx => {
    const user   = await resolveUser(ctx);
    const amount = numArg(ctx);
    if (!user)                              return ctx.reply('❌ User not found nya~');
    if (amount === undefined || isNaN(amount) || amount < 0) return ctx.reply('❌ Provide a valid amount uwu~');
    const updated = await setSoulAmount(user.userId, amount);
    const realm   = getRealm(updated.soul);
    await ctx.reply(
      `✅ Set *${user.name}*'s soul to *${amount.toLocaleString()}* nya~!\n${realm.emoji} Realm: *${realm.name}* uwu`,
      { parse_mode: 'Markdown' },
    );
  }));

  // /reset
  bot.command('reset', ownerOnly(async ctx => {
    const user = await resolveUser(ctx);
    if (!user) return ctx.reply('❌ User not found nya~');
    await setSoulAmount(user.userId, 500);
    await User.findOneAndUpdate({ userId: user.userId }, { warnings: 0, streak: 0, inventory: [], partnerId: null });
    await ctx.reply(
      `🔄 *${user.name}* has been fully reset to 500 soul nya~ uwu 🌸`,
      { parse_mode: 'Markdown' },
    );
  }));

  // /stats
  bot.command('stats', ownerOnly(async ctx => {
    const totalUsers = await User.countDocuments();
    const agg        = await User.aggregate([{ $group: { _id: null, total: { $sum: '$soul' } } }]);
    const totalSoul  = agg[0]?.total ?? 0;
    const top5       = await User.find().sort({ soul: -1 }).limit(5);
    const medals     = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    const lines      = top5.map((u, i) => `${medals[i]} *${u.name}* — \`${u.soul.toLocaleString()}\``);
    await ctx.reply(
      `📊 *Bot Statistics* 📊\n\n` +
      `👥 Total users: \`${totalUsers.toLocaleString()}\`\n` +
      `👻 Soul in circulation: \`${totalSoul.toLocaleString()}\`\n\n` +
      `🏆 *Top 5:*\n${lines.join('\n')}\n\n` +
      `_Nya~ your empire grows uwu~ 👑_`,
      { parse_mode: 'Markdown' },
    );
  }));

  // /giftAll
  bot.command('giftAll', ownerOnly(async ctx => {
    const amount = numArg(ctx);
    if (!amount || amount <= 0) return ctx.reply('❌ Usage: /giftAll <amount> nya~');
    const users = await User.find();
    let count   = 0;
    for (const u of users) {
      u.soul += amount;
      await u.save();
      count++;
    }
    await ctx.reply(
      `🎁 *Gift Complete!* 🎁\n\nGave *${amount} soul* to all *${count} users* nya~! uwu 🌟\nHow generous~ 💕`,
      { parse_mode: 'Markdown' },
    );
  }));
}

module.exports = { register };
