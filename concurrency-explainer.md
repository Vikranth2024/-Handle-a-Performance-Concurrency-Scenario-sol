# Concurrency Explainer

---

## The Root Cause — Why Check-Then-Insert Fails

The broken endpoint uses a pattern called **check-then-insert** (also known as read-modify-write). It first runs `findFirst()` to check whether a seat is already booked, and if not, runs `create()` to book it. In isolation — with one request at a time — this logic is correct.

The problem is that these are two **separate database operations** with a gap of time between them. Under concurrent load, a second request can slip into that gap. Consider two users, Alice and Bob, both trying to book Seat A1 at the same millisecond:

1. Alice's request runs `findFirst()` — result: `null` (seat is free)
2. Bob's request runs `findFirst()` — result: `null` (seat is still free — Alice hasn't created her booking yet)
3. Alice's request runs `create()` — booking created successfully, `201 Created`
4. Bob's request runs `create()` — booking created successfully, `201 Created`

Both requests passed the check. Both created a booking. The same seat is now double-booked. This is a **race condition** — the correctness of the code depended on the timing of events we cannot control. The check provided a false sense of security: it worked in the window between Alice's check and Alice's insert, both were already "in flight."

---

## Why the Unique Constraint Fixes It

The `@@unique([seatId, showId])` constraint moves the uniqueness guarantee from application code into the **database engine itself**. PostgreSQL enforces this constraint atomically — meaning it serialises concurrent inserts at the storage level. When two inserts for the same `(seatId, showId)` arrive simultaneously, PostgreSQL processes one, commits it, then evaluates the second. The second insert finds the constraint already satisfied and rejects the write immediately with a unique violation error.

Application-level checking cannot achieve this no matter how fast it runs, because there will always be a measurable gap — even if microseconds — between the check query and the insert query. Two threads on two CPU cores can both be "in" that gap at the same time. The database, by contrast, holds a lock during the insert and validates the constraint within a single atomic operation. There is no gap to race into.

---

## Why Rate Limiting Alone Is Not Enough

Consider the simplest possible scenario: Alice and Bob each send exactly one booking request for Seat A1 at the same millisecond. Both requests arrive within the rate limit (each IP has used 1 of their allowed 10 requests per minute). Both pass the limiter. Both reach the `create()` call simultaneously. Without the `@@unique` constraint, both succeed and the seat is double-booked.

Rate limiting controls **volume** — it prevents a single IP from flooding the server with thousands of requests. It does nothing to prevent two separate, legitimate, rate-compliant requests from racing against each other. The race condition is a timing problem, not a volume problem. Only the database constraint solves the timing problem.

---

## What P2002 Means and Why 409

`P2002` is Prisma's error code for a **unique constraint violation** — it fires when an `INSERT` or `UPDATE` attempts to create a row that would violate a `UNIQUE` index in the database. In our case, it fires when the second concurrent insert tries to create a `Booking` row with a `(seatId, showId)` combination that already exists.

The correct HTTP status to return is **409 Conflict**. The HTTP spec defines 409 as meaning "the request conflicts with the current state of the resource." That is exactly what happened — the request was structurally valid (correct fields, correct types, real user, real seat, real show) but it conflicted with an existing booking. Returning 400 Bad Request would be wrong because there was nothing wrong with the request itself. Returning 500 Internal Server Error would be wrong because this is not an unexpected failure — it is a predictable, handled outcome of concurrent access. 409 gives the client accurate information: "try a different seat."
