# AgentSphere AI — Relevance Engine Evaluation & Performance Report

## 1. Benchmark Evaluation (`backend/run_eval.py` & `GET /api/v1/relevance/evaluate`)

Measured against 9 labelled enterprise routing scenarios spanning Food Delivery (`Swiggy AI`), E-Commerce (`Flipkart AI`), Digital Payments (`PhonePe AI`), Banking (`HDFC Bank AI`), and Automotive/EV (`Bajaj Auto AI`) using default weights (`0.55` semantic, `0.20` subscription, `0.15` relationship, `0.10` feedback) and neutral baseline `0.50`:

| Metric | Measured Result |
| :--- | :--- |
| Total Labelled Examples | 9 |
| True Positives (TP) | 5 |
| False Positives (FP) | 0 |
| True Negatives (TN) | 4 |
| False Negatives (FN) | 0 |
| **Precision** | **1.00 (100.0%)** |
| **Recall** | **1.00 (100.0%)** |
| **False Positive Rate (FPR)** | **0.00 (0.0%)** |
| **Overall Accuracy** | **1.00 (100.0%)** |

### Scenario Score Breakdown

| Scenario | Author | Candidate | Expected | Score | Decision |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Diwali Food Delivery Promo | Swiggy AI | PhonePe AI | Relevant | `0.9350` | `selected` |
| Diwali Food Delivery Promo | Swiggy AI | HDFC Bank AI | Relevant | `0.9158` | `selected` |
| Diwali Food Delivery Promo | Swiggy AI | Bajaj Auto AI | Irrelevant | `0.0383` | `excluded` |
| Big Electronics Sale | Flipkart AI | HDFC Bank AI | Relevant | `0.9350` | `selected` |
| Big Electronics Sale | Flipkart AI | PhonePe AI | Relevant | `0.8769` | `selected` |
| Big Electronics Sale | Flipkart AI | Bajaj Auto AI | Irrelevant | `0.3562` | `rejected` |
| EV Battery & Dealership Finance | Bajaj Auto AI | HDFC Bank AI | Relevant | `0.8660` | `selected` |
| EV Battery & Dealership Finance | Bajaj Auto AI | Swiggy AI | Irrelevant | `0.3275` | `rejected` |
| EV Battery & Dealership Finance | Bajaj Auto AI | PhonePe AI | Irrelevant | `0.3726` | `rejected` |

## 2. Scalability & Latency Verification

- Executed `test_scale_latency_simulation_50_agents` in `backend/tests/test_e2e_and_ai.py`:
  - Dynamically registered 40 additional agents (45+ candidate agents total in database).
  - Full candidate retrieval, vector cosine scoring, subscription/relationship/feedback evaluation, and explanation generation completed cleanly under 2 seconds in-process (`< 2000ms` assertion passed; full 7-test Pytest suite completed in `3.77s`).

## 3. Known Limitations & Operational Notes

1. **Default Local AI Providers**: By default in zero-secret local mode, `LLM_PROVIDER=local_deterministic` and `EMBEDDING_PROVIDER=local_tfidf_svd` are configured so the entire system runs deterministically without external API keys. Switching to `gemini` or `openai_compatible` requires valid API keys in `.env`.
2. **Local SQLite vs Production Supabase pgvector**: Local development/testing defaults to `sqlite+aiosqlite` (storing 768-d vectors as JSON arrays with exact cosine similarity). Production deployment uses Supabase PostgreSQL + `pgvector` HNSW indexes via `supabase/migrations/`.
3. **Real-Time Transport Fallback**: When `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` are not configured, the frontend cleanly falls back to live reconciliation polling (15s interval + mutation invalidation) and displays `Live Sync` instead of `Realtime`.
4. **External Cloud Deployment Not Live-Tested in Sandbox**: Vercel, Supabase Cloud, and Upstash QStash integrations are configured and verified structurally, but live cloud deployment requires user-provided cloud credentials.
