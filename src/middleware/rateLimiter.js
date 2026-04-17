// src/middleware/rateLimiter.js

const rateLimit = require('express-rate-limit');

// ✅ FIX — DEFENSE LAYER 1: The Bouncer
//
// Caps how many booking attempts a single IP can make per minute.
// Stops request flooding before it reaches the service or database.
// A bot sending thousands of requests per second gets blocked after
// the first 10. The server stays alive. The database stays idle.
//
// Note: this stops the flood, but does NOT stop the race condition.
// Two legitimate users can both send one request each at the same
// millisecond — both pass this limiter. The @@unique constraint
// (Defense Layer 2) is what closes that gap.

const bookingLimiter = rateLimit({
  windowMs: 60 * 1000,  // 1-minute sliding window
  max: 10,              // 10 booking attempts per IP per window
  standardHeaders: true,  // return RateLimit-* headers to the client
  legacyHeaders: false,
  message: {
    error: 'Too many booking attempts from this IP. Please wait before trying again.',
    retryAfter: '60 seconds'
  }
});

module.exports = { bookingLimiter };
