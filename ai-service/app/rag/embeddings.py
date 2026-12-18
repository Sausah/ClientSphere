import hashlib
import math
import re

from app.config import settings


def embed_text(text: str, dim: int | None = None) -> list[float]:
    """Generate a deterministic, L2-normalized semantic feature-hash embedding.

    Preserves lexical and bi-gram similarity for cosine retrieval in pgvector without
    requiring external network downloads.
    """
    dimension = dim or settings.EMBEDDING_DIMENSION
    vec = [0.0] * dimension
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not tokens:
        vec[0] = 1.0
        return vec

    features = list(tokens)
    for i in range(len(tokens) - 1):
        features.append(f"{tokens[i]}_{tokens[i + 1]}")

    for feat in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dimension
        sign = 1.0 if (digest[4] % 2 == 0) else -1.0
        vec[idx] += sign

    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0:
        vec[0] = 1.0
        return vec
    return [round(v / norm, 6) for v in vec]


def format_pgvector(vec: list[float]) -> str:
    return "[" + ",".join(str(x) for x in vec) + "]"
