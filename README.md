# Parcel Lantern

A temporary file, note, and link sharing application built with Next.js.

## Overview
Text notes and shared URLs support optional expiration and view limits. Files and folders support up to 10 GB per transfer, subject to available server storage. Uploads stream in retryable parts, and links for files and folders expire within one day. Files support HTTP byte ranges. Folders preserve their paths in one ZIP download generated from the stored files on demand.

Render's default filesystem is temporary. Uploaded files are lost when the service restarts, redeploys, or spins down. Installations that need files to survive those events need persistent storage before offering long-lived links.

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Persistence**: Hybrid (Redis, SQLite, or Memory). Defaults to SQLite if Redis not configured.

## Setup & Running

1. **Install Dependencies**

   ```bash
   npm install
   ```

2. **Configure Environment**
   - Create a `.env.local` file (optional, defaults to Memory if not present).
   - Set `REDIS_URL` to your Redis connection string for persistence.
   - Example: `REDIS_URL=redis://localhost:6379`

3. **Run Locally**

   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Testing**
   The application supports `TEST_MODE=1` environment variable and `x-test-now-ms` header for deterministic expiry testing.

## Design Decisions

### Persistence Layer
- **Redis**: Primary choice for production (set `REDIS_URL`).
- **SQLite**: Automatic default for local development (creates `database.sqlite`).
- **In-Memory**: Fallback if others fail.

### View Limits logic
To strictly enforce "Max Views" and prevent negative counts or over-serving:
- I use atomic operations (LUA script in Redis) to check and decrement the view counter in a single step.
- The view count is checked *before* returning the content.

### API & Validation
- **GET /p/:id** returns HTML for user consumption.
- **GET /api/pastes/:id** returns JSON for programmatic access.
- Both endpoints count as a "view".

## Repository Structure
- `src/app/api`: API Routes
- `src/lib/storage.ts`: Storage Interface
- `src/lib/redis.ts`: Redis Implementation
- `src/lib/memory.ts`: In-Memory Implementation
