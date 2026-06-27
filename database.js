'use strict';
const mongoose = require('mongoose');

// ─── Connect ──────────────────────────────────────────────────────────────────
async function connectDB() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ MongoDB connected nya~');
  } catch (err) {
    console.error('❌ MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

// ─── User Schema ──────────────────────────────────────────────────────────────
const userSchema = new mongoose.Schema({
  userId:        { type: String, required: true, unique: true },
  username:      { type: String, default: null },
  name:          { type: String, default: 'Unknown' },
  soul:          { type: Number, default: 500 },
  realm:         { type: String, default: 'Mortal' },
  warnings:      { type: Number, default: 0 },
  lastClaim:     { type: Date,   default: null },   // last /claim timestamp
  lastClaimDate: { type: String, default: null },   // 'YYYY-MM-DD' for streak logic
  lastWork:      { type: Date,   default: null },
  streak:        { type: Number, default: 0 },
  inventory:     { type: [String], default: [] },   // ['Shield','LuckyCharm','StreakFreeze']
  partnerId:     { type: String, default: null },
  cooldowns: {
    steal: { type: Date, default: null },
    duel:  { type: Date, default: null },
  },
  questsCompleted: {
    date:     { type: String, default: null },   // 'YYYY-MM-DD'
    claimed:  { type: Boolean, default: false },
    worked:   { type: Number,  default: 0 },
    dueled:   { type: Boolean, default: false },
    rewarded: { type: Boolean, default: false },
  },
  groupId:   { type: String, default: null },
  createdAt: { type: Date,   default: Date.now },
});

// ─── Moderation Schema ────────────────────────────────────────────────────────
const moderationSchema = new mongoose.Schema({
  userId:    { type: String, required: true },
  username:  { type: String, default: null },
  warnedBy:  { type: String, required: true },
  reason:    { type: String, default: 'No reason provided' },
  timestamp: { type: Date,   default: Date.now },
  type:      { type: String, enum: ['warn', 'mute', 'ban'], required: true },
  groupId:   { type: String, required: true },
});

const User       = mongoose.model('User', userSchema);
const Moderation = mongoose.model('Moderation', moderationSchema);

// ─── Realm helpers ────────────────────────────────────────────────────────────
function getRealm(soul) {
  if (soul <= 1000)   return { name: 'Mortal',   emoji: '💀' };
  if (soul <= 5000)   return { name: 'Astral',   emoji: '👻' };
  if (soul <= 15000)  return { name: 'Luminous', emoji: '✨' };
  if (soul <= 50000)  return { name: 'Nexus',    emoji: '🌟' };
  if (soul <= 150000) return { name: 'Zenith',   emoji: '⚡' };
  return                     { name: 'Divine',   emoji: '👑' };
}

function getRealmComment(realmName) {
  const map = {
    Mortal:   'Just starting out — but I believe in you uwu! 💪',
    Astral:   'Getting stronger every day nya~ 👻',
    Luminous: 'Waaah you\'re glowing so bright uwu! ✨',
    Nexus:    'Sugoi! A true nexus warrior nya~ 🌟',
    Zenith:   'Oh my~ Almost at the very top! uwu ⚡',
    Divine:   'Divine realm?! Sugoi!! You\'re so strong nya~ 👑',
  };
  return map[realmName] || 'Keep going nya~!';
}

// ─── User helpers ─────────────────────────────────────────────────────────────
async function getOrCreateUser(userId, username, name, groupId) {
  try {
    let user = await User.findOne({ userId: String(userId) });
    if (!user) {
      user = await User.create({
        userId:   String(userId),
        username: username || null,
        name:     name || 'Unknown',
        soul:     500,
        realm:    'Mortal',
        groupId:  groupId ? String(groupId) : null,
      });
    } else {
      let dirty = false;
      if (username && user.username !== username) { user.username = username; dirty = true; }
      if (name     && user.name     !== name)     { user.name     = name;     dirty = true; }
      const realm = getRealm(user.soul).name;
      if (user.realm !== realm)                   { user.realm    = realm;    dirty = true; }
      if (dirty) await user.save();
    }
    return user;
  } catch (err) {
    console.error('getOrCreateUser error:', err.message);
    throw err;
  }
}

async function updateSoul(userId, delta) {
  try {
    const user = await User.findOne({ userId: String(userId) });
    if (!user) return null;
    user.soul  = Math.max(0, user.soul + delta);
    user.realm = getRealm(user.soul).name;
    await user.save();
    return user;
  } catch (err) {
    console.error('updateSoul error:', err.message);
    throw err;
  }
}

async function setSoulAmount(userId, amount) {
  try {
    const user = await User.findOne({ userId: String(userId) });
    if (!user) return null;
    user.soul  = Math.max(0, amount);
    user.realm = getRealm(user.soul).name;
    await user.save();
    return user;
  } catch (err) {
    console.error('setSoulAmount error:', err.message);
    throw err;
  }
}

// ─── Date helpers ─────────────────────────────────────────────────────────────
function todayStr() {
  return new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

function yesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ─── Quest helpers ────────────────────────────────────────────────────────────
function resetQuestsIfNeeded(user) {
  const today = todayStr();
  if (user.questsCompleted.date !== today) {
    user.questsCompleted = {
      date:     today,
      claimed:  false,
      worked:   0,
      dueled:   false,
      rewarded: false,
    };
  }
}

module.exports = {
  connectDB,
  User,
  Moderation,
  getRealm,
  getRealmComment,
  getOrCreateUser,
  updateSoul,
  setSoulAmount,
  todayStr,
  yesterdayStr,
  resetQuestsIfNeeded,
};
