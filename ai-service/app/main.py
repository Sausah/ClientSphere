import asyncio
import json
import uuid
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agents.crm_agent import (
    CRM_AGENT_GRAPH,
    TOOL_JSON_SCHEMAS,
    decide_agent_approval,
    recommend_leads,
)
from app.config import settings
from app.db import get_db_conn
from app.evals.runner import run_evaluation
from app.llm.provider import ResilientLLMClient
from app.prompts.registry import get_prompt, list_prompts
from app.rag.ingestion import ingest_organization_crm
from app.rag.retriever import retrieve_context
from app.security import AIUserContext, detect_prompt_injection, get_current_user

app = FastAPI(
    title="ClientSphere AI & LangGraph Service",
    version="1.0.0",
    description="Tenant- and Role-Aware pgvector RAG, Streaming Copilot, and LangGraph HITL Agent Service",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGIN.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RagSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)
    top_k: int = Field(default=5, ge=1, le=20)


class ChatStreamRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    provider_override: str | None = None


class AgentRunRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    thread_id: str | None = None


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    notes: str | None = Field(default=None, max_length=500)


@app.get("/api/v1/ai/health")
def ai_health():
    db_status = "disconnected"
    try:
        with get_db_conn() as conn, conn.cursor() as cur:
            cur.execute("SELECT 1")
            db_status = "connected"
    except Exception:
        db_status = "disconnected"

    return {
        "status": "ok",
        "service": "clientsphere-ai-service",
        "database": db_status,
        "provider": settings.AI_PROVIDER,
    }


@app.get("/api/v1/ai/prompts")
def get_prompts(user: AIUserContext = Depends(get_current_user)):
    return {"prompts": list_prompts(), "tools": TOOL_JSON_SCHEMAS, "role": user.role}


@app.post("/api/v1/ai/ingest")
def ingest_crm(user: AIUserContext = Depends(get_current_user)):
    if user.role not in {"admin", "sales_manager", "marketing"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient role to run RAG ingestion")
    counts = ingest_organization_crm(user.organization_id)
    return {"organization_id": user.organization_id, "ingested": counts}


@app.post("/api/v1/ai/rag/search")
def rag_search(body: RagSearchRequest, user: AIUserContext = Depends(get_current_user)):
    hit = detect_prompt_injection(body.query)
    if hit:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Prompt injection detected and blocked ({hit})",
        )
    refs = retrieve_context(
        organization_id=user.organization_id,
        user_role=user.role,
        query_text=body.query,
        top_k=body.top_k,
    )
    return {"query": body.query, "role": user.role, "sources": [r.model_dump() for r in refs]}


@app.post("/api/v1/ai/chat/stream")
async def chat_stream(body: ChatStreamRequest, user: AIUserContext = Depends(get_current_user)):
    hit = detect_prompt_injection(body.message)
    if hit:
        async def blocked_stream():
            payload = {
                "type": "error",
                "blocked": True,
                "content": f"Blocked by prompt-injection protection: matched '{hit}'.",
            }
            yield f"data: {json.dumps(payload)}\n\n"
            yield "data: {\"type\":\"done\"}\n\n"

        return StreamingResponse(blocked_stream(), media_type="text/event-stream")

    refs = retrieve_context(
        organization_id=user.organization_id,
        user_role=user.role,
        query_text=body.message,
        top_k=4,
    )
    prompt = get_prompt("crm_assistant")
    llm = ResilientLLMClient(provider_override=body.provider_override)
    result = await llm.generate(
        system_prompt=prompt.system_prompt,
        user_prompt=body.message,
        context_snippets=[f"[{r.title}] {r.snippet}" for r in refs],
    )

    async def event_generator():
        yield f"data: {json.dumps({'type': 'meta', 'prompt_version': prompt.version, 'provider': result.provider, 'degraded': result.degraded, 'degraded_reason': result.degraded_reason, 'sources': [r.model_dump() for r in refs]})}\n\n"
        words = result.text.split(" ")
        for i in range(0, len(words), 6):
            chunk = " ".join(words[i : i + 6]) + " "
            yield f"data: {json.dumps({'type': 'token', 'content': chunk})}\n\n"
            await asyncio.sleep(0.01)
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@app.get("/api/v1/ai/recommendations/leads")
def get_lead_recommendations(user: AIUserContext = Depends(get_current_user)):
    recs = recommend_leads(user.organization_id, limit=5)
    return {"recommendations": recs}


@app.post("/api/v1/ai/agent/run")
def run_agent(body: AgentRunRequest, user: AIUserContext = Depends(get_current_user)):
    thread_id = body.thread_id or f"thread-{uuid.uuid4()}"
    result = CRM_AGENT_GRAPH.invoke(
        {
            "thread_id": thread_id,
            "organization_id": user.organization_id,
            "user_id": user.user_id,
            "user_role": user.role,
            "message": body.message,
            "injection_blocked": False,
            "selected_tool": "",
            "tool_args": {},
            "sources": [],
            "requires_approval": False,
            "approval_id": None,
            "answer": "",
        }
    )
    return {
        "thread_id": thread_id,
        "selected_tool": result["selected_tool"],
        "injection_blocked": result["injection_blocked"],
        "requires_approval": result["requires_approval"],
        "approval_id": result["approval_id"],
        "answer": result["answer"],
        "sources": result["sources"],
    }


@app.get("/api/v1/ai/agent/approvals")
def list_approvals(user: AIUserContext = Depends(get_current_user)):
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT id::text, thread_id, tool_name, tool_args, rationale, status,
                          execution_result, created_at, decided_at
                   FROM agent_approvals
                   WHERE organization_id = %s::uuid
                   ORDER BY created_at DESC
                   LIMIT 50""",
            (user.organization_id,),
        )
        rows = cur.fetchall()
    return {"approvals": [dict(r) for r in rows]}


@app.post("/api/v1/ai/agent/approvals/{approval_id}/decide")
def decide_approval(
    approval_id: str,
    body: ApprovalDecisionRequest,
    user: AIUserContext = Depends(get_current_user),
):
    if user.role not in {"admin", "sales_manager"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin or Sales Manager can approve or reject consequential agent actions",
        )
    try:
        updated = decide_agent_approval(
            organization_id=user.organization_id,
            decider_id=user.user_id,
            approval_id=approval_id,
            decision=body.decision,
            notes=body.notes,
        )
        return {"approval": updated}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@app.post("/api/v1/ai/evals/run")
def run_ai_evals(user: AIUserContext = Depends(get_current_user)):
    if user.role not in {"admin", "sales_manager"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin or Sales Manager required")
    return run_evaluation(user.organization_id, user.user_id, user.role)
