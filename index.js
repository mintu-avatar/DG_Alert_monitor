require('dotenv').config();
const axios = require('axios');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

// Configuration from environment variables
const config = {
  apiUrl: process.env.API_URL,
  apiToken: process.env.API_TOKEN,
  inputType: process.env.INPUT_TYPE,
  gmailUser: process.env.GMAIL_USER,
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
  alertRecipients: process.env.ALERT_RECIPIENTS?.split(',').map(e => e.trim()) || [],
  pollingInterval: parseInt(process.env.POLLING_INTERVAL) || 600000, // 10 minutes default
};

// State file path
const STATE_FILE = path.join(__dirname, 'state.json');

// Load state from file
function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = fs.readFileSync(STATE_FILE, 'utf8');
      const state = JSON.parse(data);
      return state;
    }
  } catch (error) {
    console.error('✗ Error loading state file:', error.message);
  }
  return { previousSupply: null, lastChecked: null };
}

// Save state to file
function saveState(state) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (error) {
    console.error('✗ Error saving state file:', error.message);
  }
}

// Create email transporter
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: config.gmailUser,
    pass: config.gmailAppPassword,
  },
});

// Verify email configuration on startup
async function verifyEmailConfig() {
  try {
    await transporter.verify();
    console.log('✓ Email configuration verified successfully');
    return true;
  } catch (error) {
    console.error('✗ Email configuration error:', error.message);
    return false;
  }
}

// Send email alert
async function sendAlert(currentSupply, previousSupply, data) {
  const supplyStatus = currentSupply === 1 ? 'DG (Generator)' : 'EB (Grid Supply)';
  const previousStatus = previousSupply === 1 ? 'DG (Generator)' : 'EB (Grid Supply)';

  const subject = `⚡ Power Supply Alert: Changed to ${supplyStatus}`;

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: ${currentSupply === 0 ? '#28a745' : '#dc3545'};">
        ⚡ Power Supply Status Changed
      </h2>

      <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0; font-size: 18px;">
          <strong>Status:</strong>
          <span style="color: ${currentSupply === 0 ? '#28a745' : '#dc3545'};">
            ${supplyStatus}
          </span>
        </p>
        <p style="margin: 10px 0 0 0; color: #6c757d;">
          Previous: ${previousStatus}
        </p>
      </div>

      <h3>Current Readings:</h3>
      <table style="width: 100%; border-collapse: collapse;">
        <tr style="background-color: #f8f9fa;">
          <td style="padding: 10px; border: 1px solid #dee2e6;"><strong>Present Load</strong></td>
          <td style="padding: 10px; border: 1px solid #dee2e6;">${data.PresentLoad} kW</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #dee2e6;"><strong>Balance</strong></td>
          <td style="padding: 10px; border: 1px solid #dee2e6;">₹${data.Balance}</td>
        </tr>
        <tr style="background-color: #f8f9fa;">
          <td style="padding: 10px; border: 1px solid #dee2e6;"><strong>EB Units</strong></td>
          <td style="padding: 10px; border: 1px solid #dee2e6;">${data.EB} kWh</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #dee2e6;"><strong>DG Units</strong></td>
          <td style="padding: 10px; border: 1px solid #dee2e6;">${data.DG} kWh</td>
        </tr>
        <tr style="background-color: #f8f9fa;">
          <td style="padding: 10px; border: 1px solid #dee2e6;"><strong>Updated On</strong></td>
          <td style="padding: 10px; border: 1px solid #dee2e6;">${data.UpdatedOn}</td>
        </tr>
      </table>

      <p style="color: #6c757d; font-size: 12px; margin-top: 20px;">
        This is an automated alert from DG Alerting Monitor.
      </p>
    </div>
  `;

  const textContent = `
Power Supply Status Changed!

Current Status: ${supplyStatus}
Previous Status: ${previousStatus}

Current Readings:
- Present Load: ${data.PresentLoad} kW
- Balance: ₹${data.Balance}
- EB Units: ${data.EB} kWh
- DG Units: ${data.DG} kWh
- Updated On: ${data.UpdatedOn}

This is an automated alert from DG Alerting Monitor.
  `;

  try {
    const info = await transporter.sendMail({
      from: `"DG Alert Monitor" <${config.gmailUser}>`,
      to: config.alertRecipients.join(', '),
      subject: subject,
      text: textContent,
      html: htmlContent,
    });
    console.log(`✓ Alert email sent: ${info.messageId}`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send alert email:', error.message);
    return false;
  }
}

// Fetch data from API
async function fetchSupplyData() {
  try {
    const response = await axios({
      method: 'POST',
      url: config.apiUrl,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': '*/*',
        'Accept-Charset': 'UTF-8',
        'Authorization': `Bearer ${config.apiToken}`,
        'User-Agent': 'DG-Alert-Monitor/1.0',
      },
      data: `InputType=${encodeURIComponent(config.inputType)}`,
      timeout: 30000,
    });

    if (response.data.Status === 'Success' && response.data.Data) {
      return response.data.Data;
    } else {
      console.error('✗ API returned unexpected response:', response.data);
      return null;
    }
  } catch (error) {
    if (error.code === 'ECONNREFUSED') {
      console.error('✗ API connection refused - server may be down');
    } else if (error.code === 'ETIMEDOUT') {
      console.error('✗ API request timed out');
    } else {
      console.error('✗ API request failed:', error.message);
    }
    return null;
  }
}

// Main polling function
async function checkSupplyStatus() {
  const timestamp = new Date().toISOString();
  console.log(`\n[${timestamp}] Checking supply status...`);

  // Read previous state from file (fresh on every call)
  const prevState = loadState();
  const previousSupply = prevState.previousSupply;

  if (previousSupply !== null) {
    console.log(`  Previous Supply (from file): ${previousSupply === 1 ? 'DG' : 'EB'}`);
  }

  const data = await fetchSupplyData();

  if (!data) {
    console.log('  Unable to fetch data, will retry next interval');
    return;
  }

  const currentSupply = data.Supply;

  console.log(`  Current Supply (from API): ${currentSupply === 1 ? 'DG' : 'EB'}`);
  console.log(`  Present Load: ${data.PresentLoad} kW`);
  console.log(`  Last Updated: ${data.UpdatedOn}`);

  // Check for supply change
  if (previousSupply !== null && previousSupply !== currentSupply) {
    console.log(`\n  ⚠️  SUPPLY CHANGED: ${previousSupply} → ${currentSupply}`);
    await sendAlert(currentSupply, previousSupply, data);
  } else if (previousSupply === null) {
    console.log(`  Initial status recorded (no alert for first check)`);
  } else {
    console.log(`  No change detected`);
  }

  // Save current state to file for next check
  const newState = {
    previousSupply: currentSupply,
    lastChecked: timestamp,
    lastData: data
  };
  saveState(newState);
  console.log(`  State saved to file`);
}

// Start the monitoring service
async function startMonitoring() {
  console.log('═══════════════════════════════════════════════════');
  console.log('        DG ALERTING MONITOR SERVICE');
  console.log('═══════════════════════════════════════════════════');
  console.log(`Polling Interval: ${config.pollingInterval / 1000} seconds`);
  console.log(`Alert Recipients: ${config.alertRecipients.join(', ')}`);
  console.log('═══════════════════════════════════════════════════\n');

  // Verify email configuration
  await verifyEmailConfig();

  // Initial check
  await checkSupplyStatus();

  // Set up polling interval
  setInterval(checkSupplyStatus, config.pollingInterval);

  console.log('\n✓ Monitoring service started. Press Ctrl+C to stop.');
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\nShutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n\nReceived SIGTERM, shutting down...');
  process.exit(0);
});

// Start the service
startMonitoring();
