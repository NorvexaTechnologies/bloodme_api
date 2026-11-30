import express from "express";
import userRoutes from "./routes/userRoutes.js";
import requestRoutes from "./routes/requestRoutes.js";
import organizationRoutes from "./routes/organizationRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import bannerRoutes from './routes/bannerRoutes.js'
import ratingRoutes from './routes/ratingRoutes.js'
import homeRoutes from './routes/homeRoutes.js'
import cors from 'cors';

const app = express();

// ✅ UPDATED: Allow all origins for development (mobile devices can access)
app.use(
  cors({
    origin: [
      "http://localhost:5173", // React (Vite)
      "http://localhost:3000", // If using React CRA
      "http://YOUR_IP:5173",   // React from other devices
      "http://YOUR_IP:8080",   // Flutter Web (if used)
      "*",                     // Allow all (mobile devices)
    ],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    credentials: true,
  })
);

// For production, you can restrict it:
// app.use(
//   cors({
//     origin: ["http://localhost:8080", "http://192.168.1.100:3000"],
//     methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
//     credentials: true,
//   })
// );

// Middleware
app.use(express.json());

// Routes
app.get("/", (req, res) => {
  res.send("Hello from app.js 👋");
});

// ✅ NEW: Add a test route for Flutter to verify connection
app.get("/api/test", (req, res) => {
  res.json({
    message: "Backend is working!",
    timestamp: new Date(),
    status: "success"
  });
});

// Android App Links verification
app.get("/.well-known/assetlinks.json", (req, res) => {
  const fingerprints = [
    process.env.PLAY_APP_SIGNING_SHA256,
    "FF:0F:09:17:5A:31:71:FE:17:B4:A9:B0:8C:61:E7:28:56:22:94:FE:67:53:61:CD:0E:CA:FC:A0:A8:6F:C2:32",
  ].filter(Boolean);

  res.type("application/json").json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.bloodme.app",
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]);
});

// Fallback landing page for shared organization join links
app.get("/join-org", (req, res) => {
  const rawOrgId = String(req.query.org_id || req.query.orgId || "").trim();
  const safeOrgId = encodeURIComponent(rawOrgId);
  const appUrl = rawOrgId
    ? `bloodme://register?org_id=${safeOrgId}`
    : "bloodme://register";
  const playUrl = "https://play.google.com/store/apps/details?id=com.bloodme.app";

  res.type("html").send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Join BloodMe Organization</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f6f7f9; color: #212121;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh; padding: 20px;
    }
    .card {
      background: #fff; border-radius: 20px; padding: 36px 28px;
      max-width: 420px; width: 100%; text-align: center;
      box-shadow: 0 8px 28px rgba(0,0,0,0.08);
    }
    .badge {
      display: inline-block; background: #ffebee; color: #b71c1c;
      font-weight: 700; font-size: 13px; padding: 6px 14px;
      border-radius: 999px; margin-bottom: 18px;
    }
    h1 { font-size: 24px; color: #7f0000; margin-bottom: 10px; }
    p { font-size: 15px; color: #555; line-height: 1.5; margin-bottom: 26px; }
    .btn {
      display: block; width: 100%; padding: 14px 20px; border-radius: 12px;
      font-size: 16px; font-weight: 600; text-decoration: none; margin-bottom: 12px;
    }
    .btn-primary { background: #b71c1c; color: #fff; }
    .btn-secondary { background: #f1f3f5; color: #212121; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">BloodMe</div>
    <h1>Join Our Donor Network</h1>
    <p>Open this invite in the BloodMe app to register under this organization, or install BloodMe from Google Play first.</p>
    <a class="btn btn-primary" href="${appUrl}">Open in BloodMe App</a>
    <a class="btn btn-secondary" href="${playUrl}">Download on Google Play</a>
  </div>
  <script>window.location.href = ${JSON.stringify(appUrl)};</script>
</body>
</html>`);
});

app.use("/user", userRoutes);
app.use("/request", requestRoutes);
app.use("/organization", organizationRoutes);
app.use("/admin", adminRoutes);
app.use('/banner', bannerRoutes);
app.use('/ratings', ratingRoutes);
app.use('/home', homeRoutes);

// 404 Handler for undefined routes
app.use((req, res) => {
  res.status(404).json({
    msg: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    status: "fail",
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("Unhandled Error:", err);
  const statusCode = res.statusCode && res.statusCode !== 200 ? res.statusCode : 500;
  res.status(statusCode).json({
    msg: err.message || "Internal Server Error",
    status: "error",
    stack: process.env.NODE_ENV === "production" ? undefined : err.stack,
  });
});

export default app;
