# DG Alerting Monitor

A Node.js service that monitors electricity supply status and sends email alerts when the supply changes (EB to DG or vice versa).

## Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and update the values:

```bash
cp .env.example .env
```

### 3. Gmail App Password Setup

Since Gmail requires app-specific passwords for third-party apps:

1. Go to [Google Account Security](https://myaccount.google.com/security)
2. Enable 2-Step Verification (if not already enabled)
3. Go to "App passwords" (under 2-Step Verification)
4. Generate a new app password for "Mail"
5. Use this 16-character password as `GMAIL_APP_PASSWORD` in your `.env`

### 4. Run Locally
```bash
npm start
```

## Deploy to Render

### Option 1: Using Render Dashboard

1. Push your code to a GitHub repository
2. Go to [Render Dashboard](https://dashboard.render.com)
3. Click "New" → "Background Worker"
4. Connect your GitHub repo
5. Configure:
   - **Name**: `dg-alerting-monitor`
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
6. Add Environment Variables in the "Environment" tab:
   - `API_URL`
   - `API_TOKEN`
   - `INPUT_TYPE`
   - `GMAIL_USER`
   - `GMAIL_APP_PASSWORD`
   - `ALERT_RECIPIENTS`
   - `POLLING_INTERVAL`

### Option 2: Using render.yaml (Infrastructure as Code)

The `render.yaml` file is already configured. Just:
1. Push to GitHub
2. Connect repo to Render
3. Render will auto-detect the `render.yaml` and configure the service
4. Add your environment variables in the Render dashboard

## Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `API_URL` | The API endpoint URL | `http://183.83.217.219:8091/api/Dashboard/GetLiveUpdates` |
| `API_TOKEN` | Bearer token for API auth | `eyJ0eXAi...` |
| `INPUT_TYPE` | Encoded input parameter | `oXLjqdCNoKGT4...` |
| `GMAIL_USER` | Your Gmail address | `your_email@gmail.com` |
| `GMAIL_APP_PASSWORD` | Gmail app password | `xxxx xxxx xxxx xxxx` |
| `ALERT_RECIPIENTS` | Comma-separated email list | `user1@gmail.com,user2@gmail.com` |
| `POLLING_INTERVAL` | Poll interval in ms | `600000` (10 minutes) |

## How It Works

1. The service polls the electricity API every 10 minutes
2. It tracks the `Supply` value (0 = DG/Off, 1 = EB/On)
3. When a change is detected, an email alert is sent to all recipients
4. The email includes current readings (load, balance, units, etc.)
