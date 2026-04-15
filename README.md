# webhook-pr-tracker

A Node.js webhook receiver that listens for GitHub Pull Request events and maintains a structured audit log.

Built to understand event-driven architecture hands-on — specifically the push-based model that webhooks use, as an alternative to polling.

## What it does

- Receives `pull_request` events from GitHub in real time
- Correctly distinguishes between a PR being **closed** vs **merged** (a common payload gotcha)
- Appends each event to a local `events.json` audit log
- Verifies every incoming request using **HMAC-SHA256 signature verification** — rejects anything not signed by GitHub
- Exposes a `/events` endpoint to read the log back

## Concepts demonstrated

**Webhooks vs polling** — instead of asking GitHub "any updates?" on an interval, GitHub calls your server the moment something happens. Zero wasted requests.

**Acknowledge before processing** — the endpoint responds `200 OK` immediately, before any logic runs. This is intentional: webhook senders retry on timeout, so you decouple receipt from processing.

**Signature verification** — GitHub signs every payload with a shared secret using HMAC-SHA256. The server independently computes the same signature and compares using `crypto.timingSafeEqual` to prevent timing attacks. Requests with missing or invalid signatures are rejected with `401`.

**Raw body verification** — the signature is verified against the raw request buffer (`req.rawBody`), not the parsed JSON object. Re-serialising the parsed body can change byte ordering and break the signature check.

## Running locally

**Prerequisites:** Node.js 18+, a GitHub account, [ngrok](https://ngrok.com)

```bash
# Install dependencies
npm install

# Create your .env file
echo "WEBHOOK_SECRET=your_secret_here" > .env

# Start the server
node server.js
```

In a separate terminal, expose your local server:

```bash
ngrok http 3000
```

Copy the ngrok HTTPS URL, then go to your GitHub repo:

**Settings → Webhooks → Add webhook**

| Field | Value |
|---|---|
| Payload URL | `https://your-ngrok-url/webhook` |
| Content type | `application/json` |
| Secret | the value from your `.env` |
| Events | Pull requests only |

Open a PR on the repo and watch your terminal.

## Endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/webhook` | Receives GitHub webhook events |
| `GET` | `/events` | Returns the full event log as JSON |
| `GET` | `/` | Health check |

## Event log format

Each entry written to `events.json`:

```json
{
  "timestamp": "2026-04-14T20:55:18.997Z",
  "action": "merged",
  "pr_number": 2,
  "title": "Add a random test section to README",
  "author": "rupalishahi",
  "branch": "feature-branch",
  "target": "main",
  "url": "https://github.com/owner/repo/pull/2"
}
```

Possible `action` values: `opened`, `closed`, `merged`, `reopened`, `edited`

## How signature verification works

```
GitHub secret + raw request body → HMAC-SHA256 → signature header
Your secret   + raw request body → HMAC-SHA256 → your computed digest

if signature header === your digest → request is authentic
if not → 401 Unauthorized
```

The secret never travels over the wire — only the resulting signature does.

## Webhook vs Kafka

This project uses webhooks — the right tool for receiving events from third-party services. For internal high-throughput pipelines, Kafka solves different problems:

| | Webhooks | Kafka |
|---|---|---|
| Delivery model | Server pushes to your URL | Consumers pull from a topic |
| Durability | Fire and forget | Messages stored on disk, replayable |
| Consumers | One endpoint | Many independent consumers |
| Best for | Third-party integrations | Internal event pipelines |