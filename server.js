require('dotenv').config();
const express = require('express');
const fs = require('fs');
const crypto = require('crypto'); // built into Node — no install needed
const app = express();
const PORT = 3000;
const LOG_FILE = 'events.json';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

// IMPORTANT: raw body needed for signature verification
// express.json() parses and discards the raw buffer — we need it intact
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf; // stash the raw buffer on the request before parsing
  }
}));

function verifySignature(req) {
  const signature = req.headers['x-hub-signature-256'];

  if (!signature) return false;

  // Compute HMAC-SHA256 of the raw body using our secret
  const hmac = crypto.createHmac('sha256', WEBHOOK_SECRET);
  hmac.update(req.rawBody);
  const digest = 'sha256=' + hmac.digest('hex');

  // timingSafeEqual prevents timing attacks —
  // a normal string compare leaks info based on how long it takes
  const a = Buffer.from(signature);
  const b = Buffer.from(digest);

  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

function readLog() {
  if (!fs.existsSync(LOG_FILE)) return [];
  return JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
}

function writeLog(entry) {
  const log = readLog();
  log.push(entry);
  fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2));
}

function resolveAction(payload) {
  if (payload.action === 'closed' && payload.pull_request.merged) {
    return 'merged';
  }
  return payload.action;
}

app.post('/webhook', (req, res) => {
  // Verify before doing anything else
  if (!verifySignature(req)) {
    console.log('Rejected: invalid signature');
    return res.status(401).send('Unauthorized');
  }

  // Acknowledge immediately
  res.status(200).send('OK');

  const event = req.headers['x-github-event'];

  if (event !== 'pull_request') {
    console.log(`Ignored event: ${event}`);
    return;
  }

  const payload = req.body;
  const pr = payload.pull_request;
  const action = resolveAction(payload);

  const entry = {
    timestamp: new Date().toISOString(),
    action,
    pr_number: payload.number,
    title: pr.title,
    author: pr.user.login,
    branch: pr.head.ref,
    target: pr.base.ref,
    url: pr.html_url,
  };

  writeLog(entry);

  console.log('------------------------------------------');
  console.log(`[${entry.timestamp}] PR #${entry.pr_number} — ${action.toUpperCase()}`);
  console.log(`  Title:  ${entry.title}`);
  console.log(`  Author: ${entry.author}`);
  console.log(`  Branch: ${entry.branch} → ${entry.target}`);
  console.log('------------------------------------------');
});

app.get('/events', (req, res) => {
  res.json(readLog());
});

app.get('/', (req, res) => {
  res.send('Webhook server is running');
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});