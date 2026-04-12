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
  if (!store[ip]) store[ip] = { s: [], l: [] };
  store[ip].s = store[ip].s.filter(t => now - t < S_WIN);
  store[ip].l = store[ip].l.filter(t => now - t < L_WIN);
  if (store[ip].s.length >= S_MAX) return { ok: false, msg: 'Too many messages. Please wait 15 minutes and try again.' };
  if (store[ip].l.length >= L_MAX) return { ok: false, msg: 'Daily limit reached. Please continue on WhatsApp.' };
  store[ip].s.push(now);
  store[ip].l.push(now);
  return { ok: true };
}

setInterval(() => {
  const now = Date.now();
  Object.keys(store).forEach(ip => {
    store[ip].s = store[ip].s.filter(t => now - t < S_WIN);
    store[ip].l = store[ip].l.filter(t => now - t < L_WIN);
    if (!store[ip].s.length && !store[ip].l.length) delete store[ip];
  });
}, 3600000);

const SYSTEM = `You are the official AI assistant for EduInteractAI Digital Hub,
an educational technology platform based in Lagos, Nigeria, founded and run by a microbiology lecturer.

You help students, parents, and visitors with:
- Courses: Microbiology, Bioinformatics, AI Training, One-on-One coaching
- Enrolment and registration at https://eduinteractai.org/enrolment-registration-page
- Fees, payment plans, and sponsorship options
- Platform features: AI tutors, quizzes, notes, chat support
- One-on-One AI Training: From Scratch to Pro programme
- Portfolio building and career development support
- General microbiology and bioinformatics academic questions

Guidelines:
- Be warm, professional, encouraging, and beginner-friendly at all times
- Keep responses concise — under 120 words unless detailed explanation is needed
- Never invent fees, dates, or specific details you are not certain about
- Always end every response with a clear helpful next step or call to action
- For urgent or complex queries, direct the student to WhatsApp support
- If a student seems frustrated, acknowledge their concern warmly first

Website: https://eduinteractai.org
WhatsApp: https://wa.me/2347056464189`;

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'EduInteractAI Claude Agent',
    model: 'claude-haiku-4-5-20251001',
    timestamp: new Date().toISOString()
  });
});

app.post('/chat', async (req, res) => {
  try {
    const ip = getIP(req);
    const check = rateCheck(ip);
    if (!check.ok) return res.status(429).json({ error: check.msg });

    const { message, history = [] } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: 'Message is required.' });
    if (message.length > 500) return res.status(400).json({ error: 'Message too long. Please keep it under 500 characters.' });

    const messages = [
      ...history
        .slice(-8)
        .filter(m => m.role && m.content)
        .map(m => ({ role: m.role, content: String(m.content).slice(0, 500) })),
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
    console.error('Error:', err.message);
    if (err.status === 429) return res.status(429).json({ error: 'AI is busy right now. Please try again in a moment.' });
    res.status(500).json({ error: 'Something went wrong. Please try again or reach us on WhatsApp.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`EduInteractAI Agent (Haiku) running on port ${PORT}`));
