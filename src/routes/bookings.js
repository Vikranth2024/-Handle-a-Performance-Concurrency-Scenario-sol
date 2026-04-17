// src/routes/bookings.js

const express = require('express');
const router  = express.Router();

const { bookingLimiter } = require('../middleware/rateLimiter');
const bookingService     = require('../services/bookingService');

// ✅ FIX — DEFENSE LAYER 1 applied here.
// bookingLimiter runs BEFORE the async handler.
// If the IP has exceeded 10 requests in the last minute,
// express-rate-limit intercepts the request and returns 429.
// The handler below never executes. The database receives zero queries.

// POST /api/bookings/book
router.post('/book', bookingLimiter, async (req, res, next) => {
  try {
    const { userId, seatId, showId } = req.body;

    if (!userId || !seatId || !showId) {
      return res.status(400).json({
        message: 'userId, seatId, and showId are required'
      });
    }

    const result = await bookingService.createBooking({
      userId: Number(userId),
      seatId: Number(seatId),
      showId: Number(showId)
    });

    // Service returns { success: false, status: 409, message } when P2002 fires
    if (!result.success) {
      return res.status(result.status).json({ message: result.message });
    }

    // 201 Created — the winner of the race
    res.status(201).json(result.booking);

  } catch (err) {
    next(err);
  }
});

// GET /api/bookings/show/:showId
// Returns all bookings for a show — use this to verify only one booking
// exists per seat after running concurrent requests
router.get('/show/:showId', async (req, res, next) => {
  try {
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();

    const bookings = await prisma.booking.findMany({
      where: { showId: Number(req.params.showId) },
      include: {
        user: { select: { id: true, name: true } },
        seat: { select: { id: true, number: true } }
      },
      orderBy: { createdAt: 'asc' }
    });

    res.status(200).json({
      total: bookings.length,
      bookings
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
