
from app.db import get_db_conn
from app.rag.embeddings import embed_text, format_pgvector

ALL_ROLES = ["admin", "sales_manager", "sales_rep", "marketing", "support"]
REVENUE_ROLES = ["admin", "sales_manager", "sales_rep"]


def ingest_organization_crm(organization_id: str) -> dict[str, int]:
    """Ingest leads, contacts, companies, opportunities, and activities into pgvector rag_documents."""
    counts = {"leads": 0, "contacts": 0, "companies": 0, "opportunities": 0, "activities": 0}

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            # 1. Leads
            cur.execute(
                """SELECT id, first_name, last_name, email, company_name, job_title,
                          source, status, score, estimated_value, notes
                   FROM leads WHERE organization_id = %s""",
                (organization_id,),
            )
            for row in cur.fetchall():
                title = f"Lead: {row['first_name']} {row['last_name']} ({row['company_name'] or 'Independent'})"
                content = (
                    f"Lead {row['first_name']} {row['last_name']}, {row['job_title'] or 'Prospect'} "
                    f"at {row['company_name'] or 'N/A'}. Status: {row['status']}, Score: {row['score']}, "
                    f"Source: {row['source']}, Est. Value: ${row['estimated_value']}. "
                    f"Notes: {row['notes'] or 'None'}."
                )
                _upsert_rag_doc(
                    cur,
                    organization_id=organization_id,
                    source_type="lead",
                    source_id=str(row["id"]),
                    title=title,
                    content=content,
                    visibility_roles=ALL_ROLES,
                    metadata={"status": row["status"], "score": row["score"]},
                )
                counts["leads"] += 1

            # 2. Companies
            cur.execute(
                """SELECT id, name, domain, industry, employee_count, annual_revenue
                   FROM companies WHERE organization_id = %s""",
                (organization_id,),
            )
            for row in cur.fetchall():
                title = f"Company: {row['name']}"
                content = (
                    f"Company {row['name']} (domain: {row['domain'] or 'N/A'}), "
                    f"Industry: {row['industry'] or 'N/A'}, Employees: {row['employee_count'] or 'N/A'}, "
                    f"Annual Revenue: ${row['annual_revenue'] or 0}."
                )
                _upsert_rag_doc(
                    cur,
                    organization_id=organization_id,
                    source_type="company",
                    source_id=str(row["id"]),
                    title=title,
                    content=content,
                    visibility_roles=ALL_ROLES,
                    metadata={"industry": row["industry"]},
                )
                counts["companies"] += 1

            # 3. Contacts
            cur.execute(
                """SELECT id, first_name, last_name, email, job_title, status
                   FROM contacts WHERE organization_id = %s""",
                (organization_id,),
            )
            for row in cur.fetchall():
                title = f"Contact: {row['first_name']} {row['last_name']}"
                content = (
                    f"Contact {row['first_name']} {row['last_name']}, Title: {row['job_title'] or 'N/A'}, "
                    f"Email: {row['email'] or 'N/A'}, Status: {row['status']}."
                )
                _upsert_rag_doc(
                    cur,
                    organization_id=organization_id,
                    source_type="contact",
                    source_id=str(row["id"]),
                    title=title,
                    content=content,
                    visibility_roles=ALL_ROLES,
                    metadata={"status": row["status"]},
                )
                counts["contacts"] += 1

            # 4. Opportunities (restricted to revenue roles: admin, sales_manager, sales_rep)
            cur.execute(
                """SELECT o.id, o.name, o.amount, o.probability, o.status, o.description,
                          c.name AS company_name, ps.name AS stage_name
                   FROM opportunities o
                   LEFT JOIN companies c ON c.id = o.company_id
                   JOIN pipeline_stages ps ON ps.id = o.stage_id
                   WHERE o.organization_id = %s""",
                (organization_id,),
            )
            for row in cur.fetchall():
                title = f"Opportunity: {row['name']}"
                content = (
                    f"Deal {row['name']} for {row['company_name'] or 'Direct Account'}. "
                    f"Stage: {row['stage_name']}, Status: {row['status']}, "
                    f"Amount: ${row['amount']}, Probability: {row['probability']}%. "
                    f"Details: {row['description'] or 'None'}."
                )
                _upsert_rag_doc(
                    cur,
                    organization_id=organization_id,
                    source_type="opportunity",
                    source_id=str(row["id"]),
                    title=title,
                    content=content,
                    visibility_roles=REVENUE_ROLES,
                    metadata={"status": row["status"], "amount": float(row["amount"])},
                )
                counts["opportunities"] += 1

            # 5. Activities
            cur.execute(
                """SELECT id, entity_type, activity_type, subject, body
                   FROM activities WHERE organization_id = %s""",
                (organization_id,),
            )
            for row in cur.fetchall():
                title = f"Activity ({row['activity_type']}): {row['subject']}"
                content = f"{row['activity_type']} on {row['entity_type']}: {row['subject']}. {row['body'] or ''}"
                _upsert_rag_doc(
                    cur,
                    organization_id=organization_id,
                    source_type="activity",
                    source_id=str(row["id"]),
                    title=title,
                    content=content,
                    visibility_roles=ALL_ROLES,
                    metadata={"entity_type": row["entity_type"]},
                )
                counts["activities"] += 1

        conn.commit()
    return counts


def _upsert_rag_doc(
    cur,
    *,
    organization_id: str,
    source_type: str,
    source_id: str,
    title: str,
    content: str,
    visibility_roles: list[str],
    metadata: dict,
) -> None:
    import json

    vec_str = format_pgvector(embed_text(f"{title}. {content}"))
    cur.execute(
        """INSERT INTO rag_documents (
             organization_id, source_type, source_id, title, content, visibility_roles, embedding, metadata
           )
           VALUES (%s, %s, %s::uuid, %s, %s, %s::text[], %s::vector, %s::jsonb)
           ON CONFLICT (organization_id, source_type, source_id) DO UPDATE
           SET title = EXCLUDED.title,
               content = EXCLUDED.content,
               visibility_roles = EXCLUDED.visibility_roles,
               embedding = EXCLUDED.embedding,
               metadata = EXCLUDED.metadata,
               updated_at = NOW()""",
        (
            organization_id,
            source_type,
            source_id,
            title,
            content,
            visibility_roles,
            vec_str,
            json.dumps(metadata),
        ),
    )
