import express from "express";
import userRoutes from "./routes/userRoutes.js";
import requestRoutes from "./routes/requestRoutes.js";
import organizationRoutes from "./routes/organizationRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import bannerRoutes from './routes/bannerRoutes.js'
import ratingRoutes from './routes/ratingRoutes.js'
import homeRoutes from './routes/homeRoutes.js'
import cors from 'cors';
import { friendlyError } from "./utils/friendlyError.js";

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
  return res.status(200).json({
    success: true,
    message: "BloodMe API is running.",
  });
});

// ✅ NEW: Add a test route for Flutter to verify connection
app.get("/api/test", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Backend is working!",
    timestamp: new Date(),
    status: "success",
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

// Fallback JSON response for shared organization join links
app.get("/join-org", (req, res) => {
  const rawOrgId = String(req.query.org_id || req.query.orgId || "").trim();
  const safeOrgId = encodeURIComponent(rawOrgId);
  const appUrl = rawOrgId
    ? `bloodme://register?org_id=${safeOrgId}`
    : "bloodme://register";
  const playUrl = "https://play.google.com/store/apps/details?id=com.bloodme.app";

  return res.status(200).json({
    success: true,
    message: "Open this link in the BloodMe app.",
    deepLink: appUrl,
    playStoreUrl: playUrl,
  });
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
  return res.status(404).json({
    success: false,
    message: "Page not found.",
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  if (
    err?.type === "entity.parse.failed" ||
    (err instanceof SyntaxError && err.status === 400)
  ) {
    return res.status(400).json({
      success: false,
      message: "Some of the information sent is invalid. Please try again.",
    });
  }
  const { status, message } = friendlyError(err);
  return res.status(status).json({
    success: false,
    message,
  });
});

export default app;
