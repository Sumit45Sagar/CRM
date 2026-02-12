const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const crypto = require("crypto");

const entityRoutes = require("./routes/entities.routes");
const metadataRoutes = require("./routes/metadata.routes");

const { poolPromise } = require("./db/db");

const app = express();

app.use(express.json({ limit: "1mb" }));
app.use(helmet());

app.use((req, res, next) => {
  const requestId = crypto.randomUUID();
  req.id = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
});

app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH"].includes(req.method)) {
    if (!req.is("application/json")) {
      return res.status(415).json({ message: "Unsupported Media Type", requestId: req.id });
    }
  }
  return next();
});

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - start;
    console.log(
      JSON.stringify({
        requestId: req.id,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs,
      })
    );
  });
  next();
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 300,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(apiLimiter);

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
  })
);

app.get("/", (req, res) => {
  res.json({ message: "CRM API is running" });
});

app.get("/health", async (req, res) => {
  try {
    const pool = await poolPromise;
    await pool.request().query("SELECT 1 AS ok");
    res.status(200).json({ status: "ok", requestId: req.id });
  } catch (err) {
    console.error(err);
    res.status(503).json({ status: "degraded", requestId: req.id });
  }
});

app.use("/api/entities", entityRoutes);

app.use("/api/metadata", metadataRoutes);

app.use((err, req, res, next) => {
  if (err && err.name === "UnauthorizedError") {
    return res.status(401).json({ message: "Unauthorized", requestId: req.id });
  }

  if (err && err.message === "Not allowed by CORS") {
    return res.status(403).json({ message: "CORS not allowed", requestId: req.id });
  }

  if (err) {
    console.error(err);
    return res.status(500).json({ message: "Internal server error", requestId: req.id });
  }

  return next();
});

module.exports = app; 
