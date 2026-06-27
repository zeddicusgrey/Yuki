'use strict';
const { User, Moderation } = require('../database');

// ─── Permission helpers ───────────────────────────────────────────────────────
async function callerCanRestrict(ctx) {
  try {
    const m = await ctx.getChatMember(ctx.from.id);
    return m.status === 'creator' || m.status === 'administrator';
  } catch { return false; }
}

async function targetIsProtected(ctx, userId) {
  try {
    const m = await ctx.getChatMember(userId);
    return m.status === 'creator' || m.status === 'administrator';
  } catch { return false; }
}

// ─── Target resolution ────────────────────────────────────────────────────────
async function resolveTarget(ctx) {
  if (ctx.message?.reply_to_message?.from) {
    const t = ctx.message.reply_to_message.from;
    if (t.is_bot) return null;
    return { id: String(t.id), username: t.username || null, name: t.first_name };
  }
  const args    = (ctx.message?.text || '').split(' ').slice(1);
  const mention = args.find(a => a.startsWith('@'));
  if (mention) {
    const u = await User.findOne({ username: mention.replace('@', '') });
    if (u) return { id: u.userId, username: u.username, name: u.name };
  }
  return null;
}

function reason(ctx) {
  const args = (ctx.message?.text || '').split(' ').slice(1);
  return args.filter(a => !a.startsWith('@') && isNaN(parseInt(a))).join(' ') || 'No reason provided';
}

// ─── Register ─────────────────────────────────────────────────────────────────
function register(bot) {

  // /warn
  bot.command('warn', async ctx => {
    try {
      if (ctx.chat.type === 'private') return ctx.reply('❌ Groups only nya~!');
      if (!await callerCanRestrict(ctx)) return ctx.reply('❌ You need admin rights to warn users uwu~');
      const target = await resolveTarget(ctx);
      if (!target) return ctx.reply('❌ Reply to or @mention someone nya~', { parse_mode: 'Markdown' });
      if (await targetIsProtected(ctx, parseInt(target.id))) return ctx.reply("❌ Nya~ can't warn admins uwu!");

      const r = reason(ctx);
      await Moderation.create({ userId: target.id, username: target.username, warnedBy: String(ctx.from.id), reason: r, type: 'warn', groupId: String(ctx.chat.id) });
      const updated = await User.findOneAndUpdate({ userId: target.id }, { $inc: { warnings: 1 } }, { upsert: true, new: true });

      await ctx.reply(
        `⚠️ *Warning Issued!* ⚠️\n\n👤 *${target.name}*${target.username ? ' (@' + target.username + ')' : ''}\n📝 Reason: ${r}\n⚠️ Total: \`${updated.warnings}\`\n\n_Nya~ please behave uwu~ 🙏_`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/warn error:', err.message); }
  });

  // /mute
  bot.command('mute', async ctx => {
    try {
      if (ctx.chat.type === 'private') return ctx.reply('❌ Groups only nya~!');
      if (!await callerCanRestrict(ctx)) return ctx.reply('❌ You need admin rights uwu~');
      const target = await resolveTarget(ctx);
      if (!target) return ctx.reply('❌ Reply to or @mention someone nya~');
      if (await targetIsProtected(ctx, parseInt(target.id))) return ctx.reply("❌ Nya~ can't mute admins uwu!");

      const args    = (ctx.message?.text || '').split(' ').slice(1);
      const minutes = parseInt(args.find(a => !isNaN(parseInt(a)))) || 10;
      const until   = Math.floor(Date.now() / 1_000) + minutes * 60;

      await ctx.restrictChatMember(parseInt(target.id), {
        permissions: {
          can_send_messages: false, can_send_media_messages: false,
          can_send_polls: false, can_send_other_messages: false,
          can_add_web_page_previews: false,
        },
        until_date: until,
      });

      await Moderation.create({ userId: target.id, username: target.username, warnedBy: String(ctx.from.id), reason: `Muted ${minutes}m`, type: 'mute', groupId: String(ctx.chat.id) });
      await ctx.reply(
        `🔇 *Muted!*\n\n👤 *${target.name}*\n⏱️ *${minutes} min*\n\n_Shh~ quiet time uwu~ 🤫_`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) {
      console.error('/mute error:', err.message);
      await ctx.reply('❌ Mute failed! Make sure I have admin + restrict rights nya~ 🙏');
    }
  });

  // /ban
  bot.command('ban', async ctx => {
    try {
      if (ctx.chat.type === 'private') return ctx.reply('❌ Groups only nya~!');
      if (!await callerCanRestrict(ctx)) return ctx.reply('❌ You need admin rights uwu~');
      const target = await resolveTarget(ctx);
      if (!target) return ctx.reply('❌ Reply to or @mention someone nya~');
      if (await targetIsProtected(ctx, parseInt(target.id))) return ctx.reply("❌ Nya~ can't ban admins uwu!");

      const r = reason(ctx);
      await ctx.banChatMember(parseInt(target.id));
      await Moderation.create({ userId: target.id, username: target.username, warnedBy: String(ctx.from.id), reason: r, type: 'ban', groupId: String(ctx.chat.id) });
      await ctx.reply(
        `🔨 *Banned!*\n\n👤 *${target.name}*\n📝 ${r}\n\n_Bye bye~ uwu 👋_`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) {
      console.error('/ban error:', err.message);
      await ctx.reply('❌ Ban failed! Make sure I have admin + ban rights nya~ 🙏');
    }
  });

  // /unwarn
  bot.command('unwarn', async ctx => {
    try {
      if (ctx.chat.type === 'private') return ctx.reply('❌ Groups only nya~!');
      if (!await callerCanRestrict(ctx)) return ctx.reply('❌ Admin only uwu~');
      const target = await resolveTarget(ctx);
      if (!target) return ctx.reply('❌ Reply to or @mention someone nya~');
      const user = await User.findOne({ userId: target.id });
      if (!user || user.warnings <= 0) return ctx.reply('❌ No warnings to remove nya~!');
      await User.findOneAndUpdate({ userId: target.id }, { $inc: { warnings: -1 } });
      await Moderation.findOneAndDelete({ userId: target.id, type: 'warn', groupId: String(ctx.chat.id) });
      await ctx.reply(`✅ Removed a warning from *${target.name}* uwu~ 🌸`, { parse_mode: 'Markdown' });
    } catch (err) { console.error('/unwarn error:', err.message); }
  });

  // /warnings
  bot.command('warnings', async ctx => {
    try {
      const target  = await resolveTarget(ctx);
      const uid     = target?.id   || String(ctx.from.id);
      const uname   = target?.name || ctx.from.first_name;
      const user    = await User.findOne({ userId: uid });
      const records = await Moderation.find({ userId: uid, type: 'warn', groupId: String(ctx.chat.id) }).sort({ timestamp: -1 }).limit(5);
      const lines   = records.map((r, i) => `${i + 1}. ${r.reason} _(${new Date(r.timestamp).toLocaleDateString()})_`);
      await ctx.reply(
        `📋 *Warnings — ${uname}*\n\nTotal: \`${user?.warnings ?? 0}\`\n\n` + (lines.length ? lines.join('\n') : '_None on record nya~_ 🌸'),
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/warnings error:', err.message); }
  });
}

module.exports = { register };
