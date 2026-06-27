'use strict';

// ─── Media & Tools ────────────────────────────────────────────────────────────
// Add image commands, sticker tools, utility commands here as Yuki grows~

function register(bot) {

  // /about — Bot info card
  bot.command('about', async ctx => {
    try {
      await ctx.reply(
        `🌸 *About Yuki v2.0* 🌸\n\n` +
        `Nya~ I'm *Yuki*, your playful AI companion uwu! 💕\n\n` +
        `✨ Soul economy & realm progression\n` +
        `🔥 7-day streak system\n` +
        `📋 Daily quests (+300 soul reward)\n` +
        `🛒 Item shop (Shield, LuckyCharm, StreakFreeze)\n` +
        `💍 Marriage system (+10% claim bonus)\n` +
        `🎲 /work, /steal, /duel risk games\n` +
        `🛡️ Group moderation tools\n` +
        `🤖 Groq AI-powered chat\n\n` +
        `_Made with love and lots of nya~'s! 🌺_\n` +
        `_Use /start to open the main menu uwu~_`,
        { parse_mode: 'Markdown' },
      );
    } catch (err) { console.error('/about error:', err.message); }
  });
}

module.exports = { register };
