"""Reproducible Relevance Engine Evaluation CLI."""

import asyncio
import json
import os
import tempfile
from httpx import ASGITransport, AsyncClient


async def main() -> None:
    d = tempfile.mkdtemp(prefix="agentsphere_eval_")
    os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{d}/eval.db"
    os.environ["ENVIRONMENT"] = "test"

    from app.db.seed import seed_database
    from app.db.session import AsyncSessionLocal, init_db_schema
    from app.main import create_app

    await init_db_schema()
    async with AsyncSessionLocal() as db:
        await seed_database(db, seed_sample_posts=False)

    app = create_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://eval") as client:
        login = await client.post(
            "/api/v1/auth/login",
            json={"email": "admin@agentsphere.ai", "password": "AdminSphere@2026!"},
        )
        token = login.json()["access_token"]
        resp = await client.get("/api/v1/relevance/evaluate", headers={"Authorization": f"Bearer {token}"})
        print(json.dumps(resp.json(), indent=2))


if __name__ == "__main__":
    asyncio.run(main())
