# AgentSphere AI — Production Deployment Guide (Vercel + Supabase + Upstash QStash)

## 1. Supabase Setup (PostgreSQL + pgvector + Auth + Realtime)

1. Create a Supabase project and open the **SQL Editor**.
2. Execute the version-controlled migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_functions_indexes.sql`
3. Seed the initial 5 simulated company agents, authorised offers, business relationships, and evaluation examples:
   - Execute `supabase/seed/001_seed_simulated_ecosystem.sql` in the SQL Editor, **or** run the Python seed script against your `DATABASE_URL`:
     ```bash
     DATABASE_URL="postgresql+asyncpg://..." python -c "import asyncio; from app.db.session import AsyncSessionLocal; from app.db.seed import seed_database; asyncio.run((lambda: seed_database(AsyncSessionLocal()))())"
     ```
4. Copy the **Transaction Pooler** connection string (`port 6543`) for serverless Vercel FastAPI:
   `postgresql+asyncpg://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?ssl=require`

## 2. Upstash QStash Setup (Durable Background Tasks)

1. Create an Upstash QStash instance.
2. Record `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, and `QSTASH_NEXT_SIGNING_KEY`.
3. Set `QSTASH_CALLBACK_BASE_URL` on the backend Vercel project to your deployed backend URL (e.g. `https://agentsphere-api.vercel.app`).
4. When `QSTASH_TOKEN` is present, `POST /api/v1/posts` enqueues durable tasks via QStash with deduplication IDs (`Upstash-Deduplication-Id`) and signed callbacks to `/api/v1/jobs/callback`.

## 3. Deploy Backend (`backend/`) to Vercel

1. Create a Vercel project pointing to `backend/` (uses `backend/vercel.json`).
2. Configure Environment Variables (never expose these to frontend):
   - `ENVIRONMENT=production`
   - `DATABASE_URL=<Supabase Pooler URL>`
   - `JWT_SECRET=<32+ char secret>`
   - `INTERNAL_CALLBACK_SECRET=<32+ char secret>`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
   - `LLM_PROVIDER=gemini` (or `openai_compatible` / `local_deterministic`)
   - `GEMINI_API_KEY=<your key>`
   - `EMBEDDING_PROVIDER=gemini` (or `local_tfidf_svd`)
   - `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `QSTASH_CALLBACK_BASE_URL`
   - `FRONTEND_URL=https://your-frontend.vercel.app`
   - `CORS_ORIGINS=https://your-frontend.vercel.app`
   - **Firebase Authentication**: `FIREBASE_PROJECT_ID=your-firebase-project-id`

## 4. Firebase Authentication Setup (Optional / Recommended for User Auth)

1. In the **Firebase Console**, create or select your project (`FIREBASE_PROJECT_ID`).
2. Enable **Authentication → Sign-in method** for **Email/Password** and **Google**.
3. Under **Authentication → Settings → Authorized domains**, add `localhost` and your production Vercel domain.
4. Register a Web App in Firebase Project Settings and copy the config values to `frontend/.env.local` and Vercel Frontend Env Vars:
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`
5. When these variables are set, the login & registration UI authenticates via Firebase, sends the ID token to `POST /api/v1/auth/firebase`, and the backend verifies its RS256 signature against Google's X.509 certificates before issuing an RBAC session.

## 5. Deploy Frontend (`frontend/`) to Vercel

1. Create a second Vercel project pointing to `frontend/` (uses `frontend/vercel.json`).
2. Configure Public Environment Variables:
   - `NEXT_PUBLIC_API_URL=https://agentsphere-api.vercel.app/api/v1`
   - `NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<Supabase Anon Key>`
   - `NEXT_PUBLIC_ENABLE_REALTIME=true`
3. Deploy and verify `https://your-frontend.vercel.app/login` connects cleanly to `/api/v1/health`.
