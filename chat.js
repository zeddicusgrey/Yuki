'use strict';
const OpenAI = require('openai');

// ─── Random fallback replies ──────────────────────────────────────────────────
const FALLBACKS = [
  "Nya~ I heard you but I'm feeling a little shy right now uwu 🌸",
  "Heehee~ You're so cute for talking to me! 💕",
  "Uwu~ I don't know what to say but I like you anyway! 🥰",
  "Nya nya~ My brain is doing sparkles right now ✨",
  "Ehh~ That's so interesting! Tell me more nya~ 👀",
  "Hehe~ You always know how to make me smile uwu 😊",
  "Nya~! I was just thinking about you actually 💭💕",
  "Uwu that's adorable~ You're adorable too btw 🌺",
  "Hmm nyaaaa~ I'm processing your words with my whole heart 💖",
  "Teehee~ Sometimes words escape me but the feelings don't! 🦋",
  "Awww nya~ You brighten my whole day uwu ☀️",
  "Ehehe, I got a little flustered reading that nya~! 🙈",
  "Kyaa~ don't make me blush like that uwu 🩷",
  "Nya~ you're one of my favourite humans, just so you know 💫",
  "Uwu~ I feel so warm when you talk to me like that 🍵",
];

function randomFallback() {
  return FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)];
}

// ─── Groq client (lazy singleton) ────────────────────────────────────────────
let _client = null;
function getClient() {
  if (!process.env.GROQ_API_KEY) return null;
  if (!_client) {
    _client = new OpenAI({
      apiKey:  process.env.GROQ_API_KEY,
      baseURL: 'https://api.groq.com/openai/v1',
    });
  }
  return _client;
}

// ─── Per-user history (in-memory, resets on restart) ─────────────────────────
const histories = new Map();

function getHistory(userId) {
  const key = String(userId);
  if (!histories.has(key)) histories.set(key, []);
  return histories.get(key);
}

function pushHistory(userId, role, content) {
  const h = getHistory(userId);
  h.push({ role, content });
  if (h.length > 20) h.splice(0, h.length - 20);
}

// ─── Main export ──────────────────────────────────────────────────────────────
async function getYukiReply(userId, userMessage) {
  const client = getClient();
  if (!client) return randomFallback();

  try {
    pushHistory(userId, 'user', userMessage);

    const res = await client.chat.completions.create({
      model:      'llama-3.1-8b-instant',
      max_tokens: 150,
      messages: [
        {
          role:    'system',
          content: "You are Yuki, a playful female AI companion. Be warm, teasing, and caring. Use casual chat, emojis, and anime girl speech patterns. Keep replies under 3 sentences. Use 'nya~' and 'uwu' sometimes. Never break character.",
        },
        ...getHistory(userId),
      ],
    });

    const reply = res.choices[0]?.message?.content?.trim();
    if (!reply) throw new Error('Empty response from Groq');

    pushHistory(userId, 'assistant', reply);
    return reply;
  } catch (err) {
    console.error('Groq API error:', err.message);
    return randomFallback();
  }
}

module.exports = { getYukiReply };
