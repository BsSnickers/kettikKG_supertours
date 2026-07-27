import "dotenv/config";
import express from "express";
import axios from "axios";
import http from "http";
import https from "https";

const axiosInstance = axios.create();

const app = express();

// Increase limits just in case
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// API health check
app.get("/api/health", (req, res) => {
  const now = new Date();
  res.json({ 
    status: "ok", 
    serverTime: now.toLocaleTimeString('en-GB', { 
      timeZone: 'Etc/GMT-6', 
      hour12: false 
    }),
    serverTimestamp: now.getTime()
  });
});

// High-precision sniper endpoint
app.post("/api/arm-sniper", async (req, res) => {
  const { targetTimestamp, leadTime = 0, responses } = req.body;
  const FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdPbaNLH9tRS8586yDsyZYTD2k9Hrt3fNzxITXVqkBsF-NRdA/formResponse";

  if (!targetTimestamp || !responses) {
    return res.status(400).json({ error: "Target timestamp and responses required" });
  }

  // Pre-connect to Google Forms to warm up DNS and TCP/TLS
  try {
    const preConnectUrl = FORM_URL.replace('/formResponse', '/viewform');
    axiosInstance.get(preConnectUrl).catch(() => {}); // Fire and forget
    console.log(`[Sniper] Pre-connecting to ${preConnectUrl} to warm up connection pool...`);
  } catch (e) {}

  const targetDate = new Date(targetTimestamp);
  const adjustedTarget = targetTimestamp - leadTime;
  
  console.log(`[Sniper] Armed for ${targetDate.toISOString()} (Lead: ${leadTime}ms, Fire at: ${new Date(adjustedTarget).toISOString()})`);

  // PRE-PREPARE all requests to minimize overhead after trigger
  const preparedRequests = responses.map((resp: any) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(resp.data)) {
      params.append(key, value as string);
    }

    params.append('fvv', '1');
    params.append('draftResponse', '[]');
    params.append('pageHistory', '0');
    params.append('fbzx', Math.floor(Math.random() * 1000000000000000000).toString());

    return {
      id: resp.id,
      url: FORM_URL,
      body: params.toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Origin": "https://docs.google.com",
        "Referer": FORM_URL.replace('/formResponse', '/viewform'),
      }
    };
  });

  // Wait loop with high precision using Lead Time
  const waitForTarget = () => {
    return new Promise<void>((resolve) => {
      const check = () => {
        const now = Date.now();
        const diff = adjustedTarget - now;
        
        if (diff <= 0) {
          resolve();
        } else if (diff > 10) {
          setTimeout(check, 5);
        } else {
          // Final busy-wait loop for maximum precision
          while (Date.now() < adjustedTarget) {
            // Busy wait
          }
          resolve();
        }
      };
      check();
    });
  };

  await waitForTarget();
  
  // FIRE ALL AT ONCE using native fetch for speed
  const startTime = Date.now();
  const results = await Promise.all(preparedRequests.map(async (config: any) => {
    try {
      const response = await fetch(config.url, {
        method: 'POST',
        headers: config.headers,
        body: config.body
      });
      console.log(`[Sniper] Response for ${config.id}: Status ${response.status} (Dispatch delay: ${Date.now() - startTime}ms)`);
      return { 
        id: config.id, 
        success: response.status >= 200 && response.status < 400, 
        status: response.status 
      };
    } catch (err: any) {
      console.error(`[Sniper] Error for ${config.id}:`, err.message);
      return { id: config.id, success: false, error: err.message };
    }
  }));

  res.json({ success: true, results });
});

export default app;
