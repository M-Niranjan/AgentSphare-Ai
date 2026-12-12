"""Configurable semantic embedding providers (Gemini, OpenAI-compatible, Local Semantic Concept + N-Gram)."""

from __future__ import annotations

import hashlib
import math
import re
from typing import Sequence

import httpx

from app.core.config import get_settings


class EmbeddingProviderError(RuntimeError):
    """Raised when an external embedding provider fails or is misconfigured."""


# Semantic concept clusters used by local_tfidf_svd to capture domain & complementary meaning
CONCEPT_LEXICONS: dict[str, dict[str, float]] = {
    "food_delivery_dining": {
        "food": 1.0, "delivery": 1.0, "deliveries": 1.0, "restaurant": 1.0, "restaurants": 1.0,
        "dining": 0.95, "meal": 0.9, "meals": 0.9, "kitchen": 0.85, "cuisine": 0.85,
        "quick commerce": 0.8, "grocery": 0.75, "order": 0.65, "orders": 0.65, "swiggy": 0.8,
        "food technology": 0.95, "menu": 0.8, "takeout": 0.85,
    },
    "digital_payments_upi": {
        "upi": 1.0, "payment": 1.0, "payments": 1.0, "digital payments": 1.0, "cashback": 0.95,
        "wallet": 0.9, "checkout": 0.85, "fintech": 0.95, "financial technology": 0.95,
        "qr": 0.8, "settlement": 0.8, "merchant": 0.85, "merchants": 0.85, "transaction": 0.8,
        "instant pay": 0.9, "phonepe": 0.8, "pay": 0.7, "discount": 0.55, "discounts": 0.55,
    },
    "banking_cards_finance": {
        "bank": 1.0, "banking": 1.0, "credit card": 1.0, "credit cards": 1.0, "debit card": 1.0,
        "debit cards": 1.0, "card": 0.85, "cards": 0.85, "emi": 0.9, "loan": 0.9, "loans": 0.9,
        "consumer finance": 0.95, "financial services": 0.95, "merchant offers": 0.95, "hdfc": 0.8,
        "cashback": 0.75, "instant discount": 0.85, "lending": 0.9, "credit": 0.85,
    },
    "ecommerce_retail_logistics": {
        "e-commerce": 1.0, "ecommerce": 1.0, "online shopping": 1.0, "shopping": 0.95,
        "electronics": 0.95, "marketplace": 0.95, "retail": 0.9, "sale": 0.85, "sales": 0.85,
        "logistics": 0.95, "warehouse": 0.85, "fulfillment": 0.85, "cart": 0.8, "flipkart": 0.8,
        "smartphone": 0.8, "appliances": 0.8, "fashion": 0.75, "shipping": 0.8,
    },
    "festive_promotions_campaigns": {
        "diwali": 1.0, "festive": 1.0, "festival": 0.95, "discount": 0.95, "discounts": 0.95,
        "offer": 0.9, "offers": 0.9, "promo": 0.85, "campaign": 0.9, "off": 0.75,
        "coupon": 0.85, "sale": 0.8, "partnership": 0.85, "partnerships": 0.85,
        "co-marketing": 0.9, "alliance": 0.8, "reward": 0.8, "rewards": 0.8,
    },
    "automotive_ev_mobility": {
        "automobile": 1.0, "automobiles": 1.0, "automotive": 1.0, "electric vehicle": 1.0,
        "electric vehicles": 1.0, "ev": 1.0, "motorcycle": 1.0, "motorcycles": 1.0,
        "scooter": 0.95, "two-wheeler": 0.95, "vehicle": 0.9, "vehicles": 0.9,
        "battery": 0.9, "charging": 0.9, "chassis": 0.9, "dealership": 0.85,
        "vehicle financing": 0.95, "mobility": 0.85, "bajaj": 0.8, "auto": 0.7,
    },
    "b2b_partnerships_commerce": {
        "partnership": 1.0, "partnerships": 1.0, "partner": 0.9, "merchant": 0.85,
        "integration": 0.8, "api": 0.75, "alliance": 0.9, "collaborate": 0.85,
        "co-branded": 0.9, "ecosystem": 0.8, "onboarding": 0.75,
    },
}

# Cross-domain complementary boost bridges (models genuine B2B affinity: e.g. food/retail checkout -> payments/cards)
COMPLEMENTARY_BRIDGES: list[tuple[str, str, float]] = [
    ("food_delivery_dining", "digital_payments_upi", 0.58),
    ("food_delivery_dining", "banking_cards_finance", 0.50),
    ("food_delivery_dining", "festive_promotions_campaigns", 0.65),
    ("ecommerce_retail_logistics", "digital_payments_upi", 0.56),
    ("ecommerce_retail_logistics", "banking_cards_finance", 0.58),
    ("ecommerce_retail_logistics", "festive_promotions_campaigns", 0.65),
    ("festive_promotions_campaigns", "digital_payments_upi", 0.62),
    ("festive_promotions_campaigns", "banking_cards_finance", 0.60),
    ("automotive_ev_mobility", "banking_cards_finance", 0.62),  # Vehicle & dealership financing bridge
]


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)?", text.lower())


def _compute_local_semantic_vector(text: str, dim: int = 768) -> list[float]:
    """Build a deterministic 768-d semantic vector combining concept-cluster axes and hashed n-grams."""
    lower = text.lower()
    tokens = _tokenize(lower)
    vec = [0.0] * dim

    # First 64 dimensions: orthogonal semantic concept subspace (high signal, zero collision)
    concept_names = list(CONCEPT_LEXICONS.keys())
    concept_scores: dict[str, float] = {}
    for idx, cname in enumerate(concept_names):
        lex = CONCEPT_LEXICONS[cname]
        score = 0.0
        for term, weight in lex.items():
            if " " in term or "-" in term:
                if term in lower:
                    score += weight * 1.35
            else:
                hits = tokens.count(term)
                if hits:
                    score += weight * (1.0 + 0.25 * min(hits - 1, 3))
        concept_scores[cname] = score
        if score > 0:
            # Spread each concept across a dedicated 4-dim block in [0..63]
            base = idx * 4
            delta = score * 1.4
            for pos in range(base, min(base + 4, dim)):
                vec[pos] += delta

    # Propagate complementary semantic bridges cleanly without leaking automotive posts into retail/food
    auto_active = concept_scores.get("automotive_ev_mobility", 0.0) > 0.8
    for src, dst, factor in COMPLEMENTARY_BRIDGES:
        s_val = concept_scores.get(src, 0.0)
        d_val = concept_scores.get(dst, 0.0)
        if s_val > 0:
            dst_base = concept_names.index(dst) * 4
            delta = s_val * factor * 0.55
            for pos in range(dst_base, min(dst_base + 4, dim)):
                vec[pos] += delta
        if d_val > 0 and not (auto_active and src in ("food_delivery_dining", "ecommerce_retail_logistics")):
            src_base = concept_names.index(src) * 4
            delta = d_val * factor * 0.35
            for pos in range(src_base, min(src_base + 4, dim)):
                vec[pos] += delta

    # Remaining dimensions [64..dim): signed feature-hashed unigrams + bigrams + char 4-grams
    subspace_start = 64
    subspace_len = dim - subspace_start
    features: list[str] = list(tokens)
    features.extend(f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1))
    for tok in tokens:
        if len(tok) >= 4:
            for k in range(len(tok) - 3):
                features.append(f"c:{tok[k:k+4]}")

    for feat in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        val_int = int.from_bytes(digest, "little")
        bucket = subspace_start + (val_int % subspace_len)
        sign = 1.0 if ((val_int >> 63) & 1) == 0 else -1.0
        weight = 0.22 if feat.startswith("c:") else (0.55 if "_" in feat else 0.70)
        vec[bucket] += sign * weight

    norm = math.sqrt(sum(x * x for x in vec))
    if norm > 1e-12:
        return [round(x / norm, 6) for x in vec]
    return [0.0] * dim


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    """Compute bounded [0.0, 1.0] cosine similarity between two equal-length vectors."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = 0.0
    norm_a_sq = 0.0
    norm_b_sq = 0.0
    for x, y in zip(vec_a, vec_b):
        fx = float(x)
        fy = float(y)
        dot += fx * fy
        norm_a_sq += fx * fx
        norm_b_sq += fy * fy
    denom = math.sqrt(norm_a_sq) * math.sqrt(norm_b_sq)
    if denom <= 1e-12:
        return 0.0
    sim = dot / denom
    return max(0.0, min(1.0, sim))


async def generate_embedding(text: str) -> tuple[list[float], str, int]:
    """Generate a vector embedding using the configured provider."""
    settings = get_settings()
    provider = settings.embedding_provider.lower()
    dim = settings.embedding_dim

    if provider == "gemini":
        if not settings.gemini_api_key:
            raise EmbeddingProviderError("EMBEDDING_PROVIDER is set to 'gemini' but GEMINI_API_KEY is missing.")
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_embedding_model}:embedContent?key={settings.gemini_api_key}"
        )
        payload = {
            "model": f"models/{settings.gemini_embedding_model}",
            "content": {"parts": [{"text": text[:6000]}]},
            "outputDimensionality": dim,
        }
        try:
            async with httpx.AsyncClient(timeout=settings.ai_request_timeout_seconds) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
            values = data["embedding"]["values"]
            return [float(x) for x in values], settings.gemini_embedding_model, len(values)
        except Exception as exc:
            raise EmbeddingProviderError(f"Gemini embedding request failed: {exc}") from exc

    if provider == "openai_compatible":
        if not settings.openai_api_key:
            raise EmbeddingProviderError("EMBEDDING_PROVIDER is 'openai_compatible' but OPENAI_API_KEY is missing.")
        url = f"{settings.openai_base_url.rstrip('/')}/embeddings"
        headers = {"Authorization": f"Bearer {settings.openai_api_key}"}
        payload = {"model": "text-embedding-3-small", "input": text[:6000], "dimensions": dim}
        try:
            async with httpx.AsyncClient(timeout=settings.ai_request_timeout_seconds) as client:
                resp = await client.post(url, headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
            values = data["data"][0]["embedding"]
            return [float(x) for x in values], "openai-embedding", len(values)
        except Exception as exc:
            raise EmbeddingProviderError(f"OpenAI-compatible embedding request failed: {exc}") from exc

    # Default zero-key local semantic embedding engine
    return _compute_local_semantic_vector(text, dim=dim), "local-semantic-concept-v1", dim
