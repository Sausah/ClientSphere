
from pydantic import BaseModel

from app.db import get_db_conn
from app.rag.embeddings import embed_text, format_pgvector


class SourceReference(BaseModel):
    source_type: str
    source_id: str
    title: str
    similarity: float
    snippet: str


def retrieve_context(
    *,
    organization_id: str,
    user_role: str,
    query_text: str,
    top_k: int = 5,
) -> list[SourceReference]:
    """Perform tenant- and role-aware pgvector cosine similarity retrieval."""
    vec_str = format_pgvector(embed_text(query_text))

    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT source_type, source_id::text, title, content,
                          ROUND((1 - (embedding <=> %s::vector))::numeric, 4) AS similarity
                   FROM rag_documents
                   WHERE organization_id = %s
                     AND %s = ANY(visibility_roles)
                   ORDER BY embedding <=> %s::vector ASC
                   LIMIT %s""",
            (vec_str, organization_id, user_role, vec_str, top_k),
        )
        rows = cur.fetchall()

    return [
        SourceReference(
            source_type=r["source_type"],
            source_id=r["source_id"],
            title=r["title"],
            similarity=float(r["similarity"] or 0.0),
            snippet=r["content"],
        )
        for r in rows
    ]
