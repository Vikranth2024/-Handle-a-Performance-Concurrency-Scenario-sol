// src/services/bookingService.js

const { PrismaClient, Prisma } = require('@prisma/client');
const prisma = new PrismaClient();

// ✅ FIX — Two changes from the broken version:
//
// 1. findFirst() check REMOVED.
//    The check-then-insert pattern creates a race condition — two requests
//    can both pass the check before either one creates the booking.
//    The @@unique constraint on Booking handles this atomically at the
//    database level, making the application-layer check both redundant
//    and misleading.
//
// 2. P2002 caught in try/catch.
//    When two concurrent inserts race for the same (seatId, showId),
//    the database rejects the second one with a unique constraint error.
//    Prisma surfaces this as PrismaClientKnownRequestError with code P2002.
//    We catch it and return 409 Conflict — not 500, not a crash.

const createBooking = async ({ userId, seatId, showId }) => {
  try {
    // No findFirst() — the @@unique constraint handles uniqueness atomically.
    // Only one concurrent insert can win. The other gets P2002.
    const booking = await prisma.booking.create({
      data: { userId, seatId, showId },
      include: {
        seat: { select: { number: true } },
        show: { select: { name: true } }
      }
    });

    return { success: true, booking };

  } catch (err) {
    // P2002 = Unique constraint failed on the (seatId, showId) combination.
    // This fires when two concurrent inserts race for the same seat.
    // The loser of the race reaches this catch block.
    // We return 409 Conflict — not 500 — because the request itself was
    // valid; it simply lost the race to another valid request.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      return {
        success: false,
        status: 409,
        message: 'This seat has already been booked. Please choose another seat.'
      };
    }

    // Any other error (DB connection, missing FK, etc.) is unexpected.
    // Re-throw it so the global error handler catches it as a 500.
    throw err;
  }
};

module.exports = { createBooking };
