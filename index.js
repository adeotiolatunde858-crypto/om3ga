const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const cors = require('cors');

const app = express();
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

app.use(express.json());
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*', methods: ['POST','GET'] }));

const store = {};
const S_WIN = 15*60*1000, S_MAX = 20;
const L_WIN = 24*60*60*1000, L_MAX = 100;

function getIP(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
}

function rateCheck(ip) {
  const now = Date.now();
  if (!store[ip]) store[ip] = {s:[],l:[]};
  store[ip].s = store[ip].s.filter(t => now-t < S_WIN);
  store[ip].l = store[ip].l.filter(t => now-t < L_WIN);
  if (store[ip].s.length >= S_MAX) return {ok:false, msg:'Too many messages. Please wait 15 minutes.'};
  if (store[ip].l.length >= L_MAX) return {ok:false, msg:'Daily limit reached. Please continue on WhatsApp.'};
  store[ip].s.push(now);
  store[ip].l.push(now);
  return {ok:true};
}

setInterval(() => {
  const now = Date.now();
  Object.keys(store).forEach(ip => {
    store[ip].s = store[ip].s.filter(t => now-t < S_WIN);
    store[ip].l = store[ip].l.filter(t => now-t < L_WIN);
    if (!store[ip].s.length && !store[ip].l.length) delete store[ip];
  });
}, 3600000);

const SYSTEM = `You are the official AI assistant for EduInteractAI Digital Hub,
an educational platform in Lagos, Nigeria run by a microbiology lecturer.
Help students with: courses (Microbiology, Bioinformatics, AI Training, One-on-One coaching),
enrolment, fees, payment plans, platform features, portfolio building, and career support.
Be warm, professional, and beginner-friendly. Keep replies under 120 words.
Never invent fees or dates. End every reply with a helpful next step.
Website: https://eduinteractai.org`;

app.get('/health', (req, res) => res.json({
  status: 'ok',
  service: 'EduInteractAI Agent',
  model: 'claude-haiku-4-5-20251001',
  time: new Date().toISOString()
}));

app.post('/chat', async (req, res) => {
  try {
    const ip = getIP(req);
    const check = rateCheck(ip);
    if (!check.ok) return res.status(429).json({ error: check.msg });

    const { message, history = [] } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: 'Message required.' });
    if (message.length > 500) return res.status(400).json({ error: 'Message too long.' });

    const messages = [
      ...history.slice(-8).filter(m => m.role && m.content).map(m => ({
        role: m.role, content: String(m.content).slice(0,500)
      })),
      { role: 'user', content: message.trim() }
    ];

    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      system: SYSTEM,
      messages
    });

    res.json({ reply: response.content[0].text });

  } catch (err) {
    console.error(err.message);
    if (err.status === 429) return res.status(429).json({ error: 'AI is busy. Try again shortly.' });
    res.status(500).json({ error: 'Something went wrong. Please try WhatsApp.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`EduInteractAI Agent running on port ${PORT}`));
