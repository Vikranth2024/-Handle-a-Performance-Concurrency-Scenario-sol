// src/app.js
// QuickSeat — Flash Sale Seat Booking API (Fixed)

require('dotenv').config();
const express = require('express');

const bookingRoutes = require('./routes/bookings');

const app = express();

app.use(express.json());

// Routes
app.use('/api/bookings', bookingRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'QuickSeat API (fixed)' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message);
  res.status(500).json({ message: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`QuickSeat API running on http://localhost:${PORT}`);
  console.log('');
  console.log('Available endpoints:');
  console.log('  POST /api/bookings/book          — Book a seat');
  console.log('  GET  /api/bookings/show/:showId  — List bookings for a show');
  console.log('  GET  /health                     — Health check');
  console.log('');
  console.log('✅ This is the FIXED version. Both defences active:');
  console.log('   Layer 1 — express-rate-limit: 10 requests/min per IP');
  console.log('   Layer 2 — @@unique([seatId, showId]) on Booking model');
});

module.exports = app;
