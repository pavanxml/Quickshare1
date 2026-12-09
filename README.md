# File Share

A temporary file, note, and link sharing application built with Next.js.

## Overview
Shares expire after two days by default, with shorter expiration and optional view limits available. The retention workflow runs every two hours to remove expired records and files. Uploads stream in retryable parts with a 10 GB application limit, subject to hosting limits. Files support HTTP byte ranges. Folder downloads preserve their paths in one ZIP.

Render's default filesystem is temporary. Uploaded files are lost when the service restarts, redeploys, or spins down. Installations that need files to survive those events need persistent storage before offering long-lived links.

The public homepage is deployed to Firebase Hosting. Build it with `npm run build:hosting` and deploy it with `firebase deploy --only hosting`. The homepage sends uploads and note creation requests directly to the Render backend. Share links still open on the backend so existing link formats work.

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Persistence**: Firestore for deployed share records, with SQLite for local development and legacy records.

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
- **Firestore**: Add `file-share-firestore.json` as a Render secret file or set `FIRESTORE_SERVICE_ACCOUNT_PATH` to the local path of the service account JSON file. It stores new shares in the separate File Share database. The previous adapter can look up older share IDs. Render stores the file bytes themselves.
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
