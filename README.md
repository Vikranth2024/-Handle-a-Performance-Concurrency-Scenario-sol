# QuickSeat — Concurrency Challenge (Fixed Solution)

**QuickSeat** is a flash sale seat booking API protected against concurrent double-bookings and request flooding using a two-layer defence strategy.

---

## What Was Fixed

| Flaw | Fix applied | File changed |
|---|---|---|
| No rate limiter | `express-rate-limit` middleware, 10 req/min per IP | `src/middleware/rateLimiter.js` (new) |
| No unique constraint | `@@unique([seatId, showId])` on `Booking` model | `prisma/schema.prisma` |
| No P2002 handling | `try/catch` catches P2002, returns `409 Conflict` | `src/services/bookingService.js` |
| `findFirst()` false check | Removed entirely — the constraint handles it atomically | `src/services/bookingService.js` |

---

## How the Two-Layer Defence Works

### Layer 1 — The Rate Limiter (`src/middleware/rateLimiter.js`)

```
Any IP → max 10 requests per minute → 429 Too Many Requests if exceeded
```

Stops request flooding before it reaches the service or database. Configured with `express-rate-limit`:

- `windowMs: 60 * 1000` — 1-minute sliding window
- `max: 10` — 10 booking attempts per IP per minute

Applied directly to the `POST /book` route as middleware.

### Layer 2 — The Database Constraint (`prisma/schema.prisma`)

```prisma
@@unique([seatId, showId])
```

Makes it physically impossible for two bookings for the same seat and show to coexist in the database. When two concurrent inserts race for the same `(seatId, showId)`, PostgreSQL serialises them — one wins, one gets a unique constraint violation. Prisma surfaces this as `P2002`. The service catches it and returns `409 Conflict`.

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your PostgreSQL connection string
```

### 3. Run migrations

```bash
npx prisma migrate dev --name init
```

### 4. Seed sample data

```bash
node prisma/seed.js
```

### 5. Start the server

```bash
npm run dev
```

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/bookings/book` | Book a seat for a show |
| `GET` | `/api/bookings/show/:showId` | List all bookings for a show |
| `GET` | `/health` | Health check |

### Book a seat — request body

```json
{
  "userId": 1,
  "seatId": 1,
  "showId": 1
}
```

---

## Verifying the Fix

### Test 1 — Normal booking (should return 201)

```bash
curl -X POST http://localhost:3000/api/bookings/book \
  -H "Content-Type: application/json" \
  -d '{"userId": 1, "seatId": 1, "showId": 1}'
```

Expected: `201 Created`

---

### Test 2 — Same seat booked again sequentially (should return 409)

```bash
curl -X POST http://localhost:3000/api/bookings/book \
  -H "Content-Type: application/json" \
  -d '{"userId": 2, "seatId": 1, "showId": 1}'
```

Expected: `409 Conflict` — `"This seat has already been booked. Please choose another seat."`

---

### Test 3 — Two simultaneous requests for the same seat (one 201, one 409)

Run both commands at the exact same time in two separate terminals:

```bash
# Terminal 1
curl -X POST http://localhost:3000/api/bookings/book \
  -H "Content-Type: application/json" \
  -d '{"userId": 1, "seatId": 2, "showId": 1}'

# Terminal 2 — at the same time
curl -X POST http://localhost:3000/api/bookings/book \
  -H "Content-Type: application/json" \
  -d '{"userId": 2, "seatId": 2, "showId": 1}'
```

Expected: one `201 Created`, one `409 Conflict`. Verify with:

```bash
curl http://localhost:3000/api/bookings/show/1
```

`total` must be `1` for Seat A2 — not `2`.

---

### Test 4 — Rate limiter (should return 429 after 10 requests)

```bash
for i in $(seq 1 12); do
  curl -s -o /dev/null -w "Request $i: %{http_code}\n" \
    -X POST http://localhost:3000/api/bookings/book \
    -H "Content-Type: application/json" \
    -d "{\"userId\": 1, \"seatId\": $i, \"showId\": 1}"
done
```

Expected: requests 1–10 return `201` or `409`, requests 11–12 return `429 Too Many Requests`.

---

## Sample Data Reference

After seeding:

| Resource | Details |
|---|---|
| Users | Alice (id: 1), Bob (id: 2) |
| Show | Coldplay Live 2025 (id: 1) |
| Seats | A1–A5 (id: 1–5) |
