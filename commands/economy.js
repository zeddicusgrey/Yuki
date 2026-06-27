'use strict';
const { Markup } = require('telegraf');
const {
  getOrCreateUser, updateSoul, User,
  todayStr, yesterdayStr, resetQuestsIfNeeded,
} = require('../database');

// ─── Cooldown maps ────────────────────────────────────────────────────────────
const stealCD = new Map();   // userId -> Date
const duelCD  = new Map();   // userId -> Date

function cdLeft(map, key, ms) {
  const last = map.get(String(key));
  if (!last) return 0;
  const rem = ms - (Date.now() - last.getTime());
  return rem > 0 ? rem : 0;
}

function fmt(ms) {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1_000);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

// ─── Target resolution ────────────────────────────────────────────────────────
async function resolveTarget(ctx) {
  if (ctx.message?.reply_to_message?.from) {
    const t = ctx.message.reply_to_message.from;
    if (t.is_bot) return null;
    return await getOrCreateUser(t.id, t.username, t.first_name, ctx.chat?.id);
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

// ─── Shop catalogue ───────────────────────────────────────────────────────────
const SHOP = {
  Shield:       { emoji: '🛡️', price: 500, desc: 'Blocks 1 steal attempt' },
  LuckyCharm:   { emoji: '🍀', price: 300, desc: '+10% duel win chance'    },
  StreakFreeze: { emoji: '❄️', price: 400, desc: 'Saves your streak once'  },
};

// ─── Register ─────────────────────────────────────────────────────────────────
function register(bot) {

  // ── /claim ──────────────────────────────────────────────────────────────────
  bot.command('claim', async ctx => {
    try {
      const user  = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const today = todayStr();
      const yest  = yesterdayStr();

      // 24h cooldown check
      if (user.lastClaim) {
        const diff = Date.now() - user.lastClaim.getTime();
        if (diff < 24 * 3_600_000) {
          return ctx.reply(
            `⏳ Nya~ you already claimed today! Come back in *${fmt(24 * 3_600_000 - diff)}* uwu 🌸`,
            { parse_mode: 'Markdown' },
          );
        }
      }

      // Streak logic
      let newStreak = 1;
      if (user.lastClaimDate === yest) {
        newStreak = Math.min((user.streak || 0) + 1, 7);
      } else if (user.lastClaimDate === today) {
        // Already claimed today (edge case)
        return ctx.reply('❌ Already claimed today nya~!');
      } else if (user.streak > 0 && user.lastClaimDate !== yest) {
        // Missed a day — check StreakFreeze
        const idx = user.inventory.indexOf('StreakFreeze');
        if (idx !== -1) {
          user.inventory.splice(idx, 1);
          newStreak = Math.min((user.streak || 0) + 1, 7);
          await ctx.reply('❄️ *StreakFreeze used!* Your streak was saved nya~! uwu', { parse_mode: 'Markdown' });
        } else {
          newStreak = 1;
        }
      }

      // Marriage bonus
      let bonusPct = 0;
      if (user.partnerId) {
        const partner = await User.findOne({ userId: user.partnerId });
        if (partner) bonusPct = 10;
      }

      const baseReward  = 100 * newStreak;
      const bonus       = Math.floor(baseReward * bonusPct / 100);
      const totalReward = baseReward + bonus;

      user.soul          = Math.max(0, user.soul + totalReward);
      user.streak        = newStreak;
      user.lastClaim     = new Date();
      user.lastClaimDate = today;

      // Quest tracking
      resetQuestsIfNeeded(user);
      user.questsCompleted.claimed = true;

      await user.save();

      // Quest completion check
      await checkQuestReward(ctx, user);

      await ctx.reply(
        `🎁 *Daily Soul Claimed!* 🎁\n\n` +
        `💰 Base: *${baseReward} soul* (${newStreak}× streak)\n` +
        (bonus ? `💍 Marriage bonus: *+${bonus} soul*\n` : '') +
        `✨ Total: *+${totalReward} soul*\n` +
        `🔥 Streak: \`${newStreak}/7\`\n\n` +
        (newStreak === 7 ? '_MAX streak! You\'re on fire uwu!_ 🔥🔥🔥' : '_Come back tomorrow to keep your streak nya~_ 🌸'),
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/claim error:', err.message); }
  });

  // ── /work ───────────────────────────────────────────────────────────────────
  bot.command('work', async ctx => {
    try {
      const user = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);

      // 30 min cooldown
      if (user.lastWork) {
        const diff = Date.now() - user.lastWork.getTime();
        if (diff < 30 * 60_000) {
          return ctx.reply(
            `⏳ Still working nya~! Rest for *${fmt(30 * 60_000 - diff)}* uwu 💼`,
            { parse_mode: 'Markdown' },
          );
        }
      }

      // Random -20 to +120, 10% crit doubles
      let earned = Math.floor(Math.random() * 141) - 20; // -20..120
      const isCrit = Math.random() < 0.1;
      if (isCrit && earned > 0) earned *= 2;

      user.lastWork = new Date();

      // Quest tracking
      resetQuestsIfNeeded(user);
      user.questsCompleted.worked = (user.questsCompleted.worked || 0) + 1;

      if (earned >= 0) {
        user.soul = Math.max(0, user.soul + earned);
        await user.save();
        await checkQuestReward(ctx, user);
        await ctx.reply(
          `💼 *Work Complete!* 💼\n\n` +
          (isCrit ? `⚡ *CRITICAL BONUS!* ×2!\n` : '') +
          `💰 Earned: *+${earned} soul*\n` +
          `💳 Balance: \`${user.soul.toLocaleString()}\`\n\n` +
          (isCrit ? '_Lucky day nya~! uwu_ 🍀' : '_Good work today uwu~ 💪_'),
          { parse_mode: 'Markdown' },
        );
      } else {
        user.soul = Math.max(0, user.soul + earned);
        await user.save();
        await ctx.reply(
          `💼 *Bad Shift…* 💼\n\n` +
          `😓 Lost: *${Math.abs(earned)} soul* (accidents happen nya~)\n` +
          `💳 Balance: \`${user.soul.toLocaleString()}\`\n\n` +
          `_Better luck next time uwu 💦_`,
          { parse_mode: 'Markdown' },
        );
      }
    } catch (err) { console.error('/work error:', err.message); }
  });

  // ── /give ───────────────────────────────────────────────────────────────────
  bot.command('give', async ctx => {
    try {
      const sender = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const target = await resolveTarget(ctx);
      const amount = numArg(ctx);

      if (!target)                                        return ctx.reply('❌ Reply to or @mention someone nya~!');
      if (String(target.userId) === String(ctx.from.id)) return ctx.reply("❌ Can't give soul to yourself silly~ 😄");
      if (!amount || amount <= 0)                         return ctx.reply('❌ Usage: `/give @user amount` nya~', { parse_mode: 'Markdown' });
      if (sender.soul < amount)                           return ctx.reply(`❌ Not enough soul! You have \`${sender.soul}\` uwu`, { parse_mode: 'Markdown' });

      await ctx.reply(
        `💸 *Confirm Transfer* 💸\n\nSend *${amount} soul* to *${target.name}*?\nBalance: \`${sender.soul}\` → \`${sender.soul - amount}\``,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            Markup.button.callback('✅ Confirm', `give_y_${ctx.from.id}_${target.userId}_${amount}`),
            Markup.button.callback('❌ Cancel',  `give_n_${ctx.from.id}`),
          ]),
        },
      );
    } catch (err) { console.error('/give error:', err.message); }
  });

  bot.action(/^give_y_(\d+)_(\d+)_(\d+)$/, async ctx => {
    try {
      const [, sid, tid, amt] = ctx.match;
      if (String(ctx.from.id) !== sid) return ctx.answerCbQuery("Not yours nya~!", { show_alert: true });
      const amount = parseInt(amt);
      const sender = await User.findOne({ userId: sid });
      const target = await User.findOne({ userId: tid });
      if (!sender || !target) return ctx.answerCbQuery('User not found!', { show_alert: true });
      if (sender.soul < amount) return ctx.answerCbQuery('Not enough soul nya~!', { show_alert: true });
      await updateSoul(sid, -amount);
      await updateSoul(tid,  amount);
      await ctx.editMessageText(
        `✅ *Transfer Done!* 🎉\n*${sender.name}* sent *${amount} soul* to *${target.name}*!\nNya~ so generous uwu 💕`,
        { parse_mode: 'Markdown' },
      );
      await ctx.answerCbQuery('Done! 💕');
    } catch (err) {
      console.error('give_y error:', err.message);
      try { await ctx.answerCbQuery(); } catch (_) {}
    }
  });

  bot.action(/^give_n_(\d+)$/, async ctx => {
    try {
      if (String(ctx.from.id) !== ctx.match[1]) return ctx.answerCbQuery("Not yours!", { show_alert: true });
      await ctx.editMessageText('❌ Transfer cancelled uwu~');
      await ctx.answerCbQuery();
    } catch (err) { console.error('give_n error:', err.message); try { await ctx.answerCbQuery(); } catch (_) {} }
  });

  // ── /steal ──────────────────────────────────────────────────────────────────
  bot.command('steal', async ctx => {
    try {
      const uid  = ctx.from.id;
      const left = cdLeft(stealCD, uid, 10 * 60_000);
      if (left) return ctx.reply(`⏳ Steal cooldown! Wait *${fmt(left)}* uwu~`, { parse_mode: 'Markdown' });

      const target = await resolveTarget(ctx);
      if (!target)                                      return ctx.reply('❌ Reply to or @mention someone nya~!');
      if (String(target.userId) === String(uid))        return ctx.reply("❌ Can't steal from yourself uwu!");
      if (target.soul < 200)                            return ctx.reply(`❌ *${target.name}* is too poor to steal from! (< 200 soul) nya~`, { parse_mode: 'Markdown' });

      stealCD.set(String(uid), new Date());

      // Shield check
      const shieldIdx = target.inventory.indexOf('Shield');
      if (shieldIdx !== -1) {
        target.inventory.splice(shieldIdx, 1);
        await target.save();
        return ctx.reply(
          `🛡️ *Steal Blocked!* 🛡️\n\n*${target.name}* had a Shield! It was destroyed protecting them nya~ uwu`,
          { parse_mode: 'Markdown' },
        );
      }

      if (Math.random() < 0.2) {
        const stolen = Math.min(Math.floor(Math.random() * 151) + 50, target.soul);
        await updateSoul(uid,          stolen);
        await updateSoul(target.userId, -stolen);
        await ctx.reply(
          `🗡️ *Heist Successful!* 🗡️\n\nNya~ you stole *${stolen} soul* from *${target.name}*! uwu 😈\n_Don't spend it all at once~_`,
          { parse_mode: 'Markdown' },
        );
      } else {
        await ctx.reply(
          `💨 *Steal Failed!* 💨\n\nNya~ you got caught trying to steal from *${target.name}*! How embarrassing uwu 😅\n_Better luck next time~_`,
          { parse_mode: 'Markdown' },
        );
      }
    } catch (err) { console.error('/steal error:', err.message); }
  });

  // ── /duel ───────────────────────────────────────────────────────────────────
  const pendingDuels = new Map(); // `${cid}_${tid}` -> { amount, challengerName }

  bot.command('duel', async ctx => {
    try {
      const uid  = ctx.from.id;
      const left = cdLeft(duelCD, uid, 5 * 60_000);
      if (left) return ctx.reply(`⏳ Duel cooldown! Wait *${fmt(left)}* uwu~`, { parse_mode: 'Markdown' });

      const amount = numArg(ctx);
      if (!amount || amount <= 0) return ctx.reply('❌ Usage: `/duel @user amount` nya~', { parse_mode: 'Markdown' });

      const challenger = await getOrCreateUser(uid, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      if (challenger.soul < amount) return ctx.reply(`❌ Not enough soul! You have \`${challenger.soul}\` uwu`, { parse_mode: 'Markdown' });

      const target = await resolveTarget(ctx);
      if (!target)                                      return ctx.reply('❌ Target not found nya~!');
      if (String(target.userId) === String(uid))        return ctx.reply("❌ Can't duel yourself uwu!");
      if (target.soul < amount)                         return ctx.reply(`❌ *${target.name}* doesn't have enough soul nya~!`, { parse_mode: 'Markdown' });

      const key = `${uid}_${target.userId}`;
      pendingDuels.set(key, { amount, challengerName: challenger.name });

      const msg = await ctx.reply(
        `⚔️ *DUEL CHALLENGE!* ⚔️\n\n*${challenger.name}* challenges *${target.name}*!\n💰 Wager: *${amount} soul*\n\nNya~ do you accept?! uwu`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            Markup.button.callback('⚔️ Accept!',   `duel_y_${uid}_${target.userId}`),
            Markup.button.callback('🏃 Decline', `duel_n_${uid}_${target.userId}`),
          ]),
        },
      );

      setTimeout(async () => {
        if (pendingDuels.has(key)) {
          pendingDuels.delete(key);
          try {
            await ctx.telegram.editMessageText(
              ctx.chat.id, msg.message_id, undefined,
              `⚔️ *Duel expired!* — *${target.name}* didn't respond nya~ 😴`,
              { parse_mode: 'Markdown' },
            );
          } catch (_) {}
        }
      }, 60_000);
    } catch (err) { console.error('/duel error:', err.message); }
  });

  bot.action(/^duel_y_(\d+)_(\d+)$/, async ctx => {
    try {
      const [, cid, tid] = ctx.match;
      if (String(ctx.from.id) !== tid) return ctx.answerCbQuery('Not for you nya~!', { show_alert: true });
      const key = `${cid}_${tid}`;
      const duel = pendingDuels.get(key);
      if (!duel) return ctx.answerCbQuery('Duel expired uwu~', { show_alert: true });
      pendingDuels.delete(key);

      const challenger = await User.findOne({ userId: cid });
      const target     = await User.findOne({ userId: tid });
      if (!challenger || !target) return ctx.answerCbQuery('User not found!');
      if (challenger.soul < duel.amount || target.soul < duel.amount) {
        await ctx.editMessageText('❌ Someone no longer has enough soul! Duel cancelled nya~');
        return ctx.answerCbQuery();
      }

      duelCD.set(cid, new Date());
      duelCD.set(tid, new Date());

      // LuckyCharm: +10% win chance for whoever has it
      let cWin = 0.5;
      const cHasCharm = challenger.inventory.includes('LuckyCharm');
      const tHasCharm = target.inventory.includes('LuckyCharm');
      if (cHasCharm && !tHasCharm) cWin = 0.6;
      if (tHasCharm && !cHasCharm) cWin = 0.4;

      const challengerWins = Math.random() < cWin;
      const winner = challengerWins ? challenger : target;
      const loser  = challengerWins ? target     : challenger;

      await updateSoul(winner.userId,  duel.amount);
      await updateSoul(loser.userId,  -duel.amount);

      // Quest tracking for both
      for (const u of [challenger, target]) {
        resetQuestsIfNeeded(u);
        u.questsCompleted.dueled = true;
        await u.save();
      }
      if (challengerWins) await checkQuestReward(ctx, challenger);
      else                await checkQuestReward(ctx, target);

      await ctx.editMessageText(
        `⚔️ *DUEL RESULT!* ⚔️\n\n` +
        `🏆 *${winner.name}* WINS!\n` +
        `💀 *${loser.name}* loses…\n\n` +
        `💰 *${winner.name}* gains *${duel.amount} soul*!\n\n` +
        `_Nya~ what a battle uwu!_ 🌟`,
        { parse_mode: 'Markdown' },
      );
      await ctx.answerCbQuery('⚔️ Fight!');
    } catch (err) {
      console.error('duel_y error:', err.message);
      try { await ctx.answerCbQuery(); } catch (_) {}
    }
  });

  bot.action(/^duel_n_(\d+)_(\d+)$/, async ctx => {
    try {
      if (String(ctx.from.id) !== ctx.match[2]) return ctx.answerCbQuery('Not for you nya~!', { show_alert: true });
      pendingDuels.delete(`${ctx.match[1]}_${ctx.match[2]}`);
      await ctx.editMessageText('🏃 *Duel declined!* Nya~ maybe next time uwu~ 😅', { parse_mode: 'Markdown' });
      await ctx.answerCbQuery();
    } catch (err) { console.error('duel_n error:', err.message); try { await ctx.answerCbQuery(); } catch (_) {} }
  });

  // ── /shop ───────────────────────────────────────────────────────────────────
  bot.command('shop', async ctx => {
    try {
      const user = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const lines = Object.entries(SHOP).map(([name, item]) =>
        `${item.emoji} *${name}* — \`${item.price} soul\`\n   _${item.desc}_`,
      );
      await ctx.reply(
        `🛒 *Yuki's Shop* 🛒\n\n${lines.join('\n\n')}\n\n` +
        `💰 Your soul: \`${user.soul.toLocaleString()}\`\n\n` +
        `_Use /buy <item> to purchase nya~_ uwu`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard(
            Object.entries(SHOP).map(([name, item]) => [
              Markup.button.callback(`${item.emoji} Buy ${name} (${item.price})`, `buy_${name}_${ctx.from.id}`),
            ]),
          ),
        },
      );
    } catch (err) { console.error('/shop error:', err.message); }
  });

  // Buy callbacks
  bot.action(/^buy_(\w+)_(\d+)$/, async ctx => {
    try {
      const itemName = ctx.match[1];
      const uid      = ctx.match[2];
      if (String(ctx.from.id) !== uid) return ctx.answerCbQuery('Not your shop! nya~', { show_alert: true });
      const item = SHOP[itemName];
      if (!item) return ctx.answerCbQuery('Item not found!', { show_alert: true });

      const user = await User.findOne({ userId: uid });
      if (!user) return ctx.answerCbQuery('User not found!');
      if (user.soul < item.price) return ctx.answerCbQuery(`Not enough soul! Need ${item.price} nya~`, { show_alert: true });

      user.soul -= item.price;
      user.inventory.push(itemName);
      await user.save();

      await ctx.answerCbQuery(`${item.emoji} ${itemName} purchased nya~! 🎉`, { show_alert: true });
      await ctx.editMessageText(
        `✅ *Purchased ${item.emoji} ${itemName}!*\n\nCost: *${item.price} soul*\nRemaining: \`${user.soul.toLocaleString()}\`\n\nNya~ enjoy your new item uwu! 💕`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) {
      console.error('buy cb error:', err.message);
      try { await ctx.answerCbQuery(); } catch (_) {}
    }
  });

  // ── /use ────────────────────────────────────────────────────────────────────
  bot.command('use', async ctx => {
    try {
      const user = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const args = (ctx.message?.text || '').split(' ').slice(1);
      const item = args[0];

      if (!item) {
        const inv = user.inventory.length ? user.inventory.join(', ') : 'Empty';
        return ctx.reply(`🎒 *Your Inventory:* ${inv}\n\nUsage: \`/use <itemname>\``, { parse_mode: 'Markdown' });
      }

      const idx = user.inventory.indexOf(item);
      if (idx === -1) return ctx.reply(`❌ You don't have *${item}* nya~!`, { parse_mode: 'Markdown' });

      // Item effects
      if (item === 'StreakFreeze') {
        return ctx.reply(`❄️ *StreakFreeze* is used automatically when you miss a claim day! Keep it safe nya~ uwu`);
      }
      if (item === 'Shield') {
        return ctx.reply(`🛡️ *Shield* is used automatically when someone tries to steal from you! Keep it equipped nya~ uwu`);
      }
      if (item === 'LuckyCharm') {
        return ctx.reply(`🍀 *LuckyCharm* is active during your next /duel! +10% win chance nya~ uwu`);
      }

      await ctx.reply(`❓ That item doesn't have a manual use! It activates automatically nya~`);
    } catch (err) { console.error('/use error:', err.message); }
  });

  // ── /marry ──────────────────────────────────────────────────────────────────
  bot.command('marry', async ctx => {
    try {
      const user   = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      const target = await resolveTarget(ctx);

      if (!target)                                      return ctx.reply('❌ Reply to or @mention someone nya~!');
      if (String(target.userId) === String(ctx.from.id)) return ctx.reply("❌ Can't marry yourself uwu!");
      if (user.partnerId)                               return ctx.reply(`❌ You're already married nya~! Use /divorce first uwu`);
      if (target.partnerId)                             return ctx.reply(`❌ *${target.name}* is already married nya~!`, { parse_mode: 'Markdown' });

      await ctx.reply(
        `💍 *Marriage Proposal!* 💍\n\n*${user.name}* is proposing to *${target.name}*!\n\nNya~ do you accept?! uwu 🥰`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            Markup.button.callback('💍 Accept!',   `marry_y_${ctx.from.id}_${target.userId}`),
            Markup.button.callback('💔 Decline', `marry_n_${ctx.from.id}_${target.userId}`),
          ]),
        },
      );
    } catch (err) { console.error('/marry error:', err.message); }
  });

  bot.action(/^marry_y_(\d+)_(\d+)$/, async ctx => {
    try {
      const [, pid, tid] = ctx.match;
      if (String(ctx.from.id) !== tid) return ctx.answerCbQuery('Not for you nya~!', { show_alert: true });
      const proposer = await User.findOne({ userId: pid });
      const target   = await User.findOne({ userId: tid });
      if (!proposer || !target) return ctx.answerCbQuery('User not found!');
      if (proposer.partnerId || target.partnerId) {
        await ctx.editMessageText('❌ Someone is already married! Proposal cancelled nya~');
        return ctx.answerCbQuery();
      }
      proposer.partnerId = tid;
      target.partnerId   = pid;
      await proposer.save();
      await target.save();
      await ctx.editMessageText(
        `💍 *Married!* 💍\n\n*${proposer.name}* & *${target.name}* are now married! 🥰\nNya~ congratulations uwu! Both get +10% on /claim 💕`,
        { parse_mode: 'Markdown' },
      );
      await ctx.answerCbQuery('💍 Congratulations!');
    } catch (err) {
      console.error('marry_y error:', err.message);
      try { await ctx.answerCbQuery(); } catch (_) {}
    }
  });

  bot.action(/^marry_n_(\d+)_(\d+)$/, async ctx => {
    try {
      if (String(ctx.from.id) !== ctx.match[2]) return ctx.answerCbQuery('Not for you!', { show_alert: true });
      await ctx.editMessageText('💔 *Proposal declined…* Nya~ maybe next time uwu~ 😢', { parse_mode: 'Markdown' });
      await ctx.answerCbQuery();
    } catch (err) { console.error('marry_n error:', err.message); try { await ctx.answerCbQuery(); } catch (_) {} }
  });

  // ── /divorce ────────────────────────────────────────────────────────────────
  bot.command('divorce', async ctx => {
    try {
      const user = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      if (!user.partnerId) return ctx.reply("❌ You're not married nya~! uwu");

      const partner = await User.findOne({ userId: user.partnerId });
      const penalty = 200;

      user.soul      = Math.max(0, user.soul - penalty);
      user.partnerId = null;
      await user.save();

      if (partner) {
        partner.partnerId = null;
        await partner.save();
      }

      await ctx.reply(
        `💔 *Divorced!* 💔\n\nNya~ that's so sad uwu…\nYou lost *${penalty} soul* in the process 😢\n\n_I hope you find happiness again~ 🌸_`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/divorce error:', err.message); }
  });

  // ── /quests ─────────────────────────────────────────────────────────────────
  bot.command('quests', async ctx => {
    try {
      const user = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      resetQuestsIfNeeded(user);
      await user.save();

      const q       = user.questsCompleted;
      const done    = q.claimed && q.worked >= 2 && q.dueled;
      const reward  = 300;

      const tick = v => v ? '✅' : '⬜';
      await ctx.reply(
        `📋 *Daily Quests* 📋\n\n` +
        `${tick(q.claimed)}  Use /claim today\n` +
        `${tick(q.worked >= 1)} /work (1/2) ${tick(q.worked >= 2)} /work (2/2)\n` +
        `${tick(q.dueled)}  Win a /duel\n\n` +
        (done
          ? (q.rewarded
            ? `🎉 *All done!* Reward already claimed uwu~ 💕`
            : `🎉 *All done!* Type /questreward to claim *+${reward} soul*!`)
          : `Complete all 3 for *+${reward} soul* nya~! 🌟`),
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/quests error:', err.message); }
  });

  bot.command('questreward', async ctx => {
    try {
      const user = await getOrCreateUser(ctx.from.id, ctx.from.username, ctx.from.first_name, ctx.chat?.id);
      resetQuestsIfNeeded(user);
      const q = user.questsCompleted;
      if (!(q.claimed && q.worked >= 2 && q.dueled)) return ctx.reply('❌ Not all quests done yet nya~!');
      if (q.rewarded) return ctx.reply('❌ Already claimed the quest reward today uwu~!');
      user.questsCompleted.rewarded = true;
      user.soul += 300;
      await user.save();
      await ctx.reply(`🎉 *Quest Reward!* +300 soul nya~! uwu 🌟\nKeep it up tomorrow too! 💪`, { parse_mode: 'Markdown' });
    } catch (err) { console.error('/questreward error:', err.message); }
  });

  // ── /top ────────────────────────────────────────────────────────────────────
  bot.command('top', async ctx => {
    try {
      const top    = await User.find().sort({ soul: -1 }).limit(10);
      const medals = ['🥇', '🥈', '🥉'];
      const lines  = top.map((u, i) =>
        `${medals[i] ?? `${i + 1}.`} *${u.name}* — \`${u.soul.toLocaleString()}\` soul`,
      );
      await ctx.reply(
        `🏆 *Soul Leaderboard* 🏆\n\n${lines.join('\n')}\n\n_Nya~ these are the mightiest souls! uwu_ 💪`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/top error:', err.message); }
  });
}

// ─── Quest auto-reward helper ─────────────────────────────────────────────────
async function checkQuestReward(ctx, user) {
  try {
    resetQuestsIfNeeded(user);
    const q = user.questsCompleted;
    if (q.claimed && q.worked >= 2 && q.dueled && !q.rewarded) {
      user.questsCompleted.rewarded = true;
      user.soul += 300;
      await user.save();
      await ctx.reply(
        `🎉 *Daily Quests Complete!* +300 soul nya~! uwu 🌟\nAll 3 tasks done — sugoi!! 💪`,
        { parse_mode: 'Markdown' },
      );
    }
  } catch (_) {}
}

module.exports = { register };
