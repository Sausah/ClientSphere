import json
import uuid
from typing import Any, Literal, TypedDict

from langgraph.graph import END, StateGraph
from pydantic import BaseModel, Field

from app.db import get_db_conn
from app.rag.retriever import retrieve_context
from app.security import detect_prompt_injection


class CreateTaskToolInput(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    priority: Literal["low", "medium", "high", "urgent"] = "high"
    entity_type: Literal["lead", "contact", "company", "opportunity"] | None = None
    entity_id: str | None = None
    rationale: str = Field(..., min_length=5, max_length=1000)


class ProposeStageUpdateInput(BaseModel):
    opportunity_id: str
    target_stage_name: str
    rationale: str = Field(..., min_length=5, max_length=1000)


TOOL_JSON_SCHEMAS = [
    {
        "name": "search_crm_rag",
        "description": "Search tenant- and role-scoped CRM knowledge using pgvector.",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string"}, "top_k": {"type": "integer", "default": 4}},
            "required": ["query"],
        },
        "consequential": False,
    },
    {
        "name": "get_lead_recommendations",
        "description": "Rank top CRM leads and recommend next actions.",
        "parameters": {
            "type": "object",
            "properties": {"limit": {"type": "integer", "default": 5}},
        },
        "consequential": False,
    },
    {
        "name": "propose_create_task",
        "description": "Propose creating a CRM follow-up task (requires human approval).",
        "parameters": CreateTaskToolInput.model_json_schema(),
        "consequential": True,
    },
    {
        "name": "propose_opportunity_stage_update",
        "description": "Propose moving an opportunity to a new pipeline stage (requires human approval).",
        "parameters": ProposeStageUpdateInput.model_json_schema(),
        "consequential": True,
    },
]


class AgentState(TypedDict):
    thread_id: str
    organization_id: str
    user_id: str
    user_role: str
    message: str
    injection_blocked: bool
    selected_tool: str
    tool_args: dict[str, Any]
    sources: list[dict[str, Any]]
    requires_approval: bool
    approval_id: str | None
    answer: str


def _save_checkpoint(state: AgentState) -> None:
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """INSERT INTO agent_checkpoints (thread_id, checkpoint_ns, organization_id, user_id, state_json, updated_at)
                   VALUES (%s, 'default', %s::uuid, %s::uuid, %s::jsonb, NOW())
                   ON CONFLICT (thread_id, checkpoint_ns) DO UPDATE
                   SET state_json = EXCLUDED.state_json, updated_at = NOW()""",
                (
                    state["thread_id"],
                    state["organization_id"],
                    state["user_id"],
                    json.dumps(
                        {
                            "message": state["message"],
                            "selected_tool": state["selected_tool"],
                            "requires_approval": state["requires_approval"],
                            "approval_id": state["approval_id"],
                            "answer": state["answer"],
                        }
                    ),
                ),
            )
        conn.commit()


def guard_and_plan_node(state: AgentState) -> AgentState:
    hit = detect_prompt_injection(state["message"])
    if hit:
        state["injection_blocked"] = True
        state["selected_tool"] = "blocked"
        state["requires_approval"] = False
        state["answer"] = (
            f"Request blocked by ClientSphere prompt-injection firewall (matched policy: '{hit}')."
        )
        return state

    state["injection_blocked"] = False
    lower = state["message"].lower()

    if any(k in lower for k in ["create task", "follow up", "follow-up", "remind", "schedule task"]):
        state["selected_tool"] = "propose_create_task"
        state["tool_args"] = {
            "title": f"AI Follow-up: {state['message'][:90]}",
            "priority": "high",
            "rationale": f"Agent proposed follow-up task from user request: {state['message']}",
        }
    elif any(k in lower for k in ["move deal", "advance stage", "update stage", "close won"]):
        state["selected_tool"] = "propose_opportunity_stage_update"
        state["tool_args"] = {
            "opportunity_id": state.get("tool_args", {}).get("opportunity_id", ""),
            "target_stage_name": "Negotiation",
            "rationale": f"Agent proposed stage transition from request: {state['message']}",
        }
    elif any(k in lower for k in ["recommend", "top lead", "prioritize lead", "best lead"]):
        state["selected_tool"] = "get_lead_recommendations"
        state["tool_args"] = {"limit": 5}
    else:
        state["selected_tool"] = "search_crm_rag"
        state["tool_args"] = {"query": state["message"], "top_k": 4}

    return state


def execute_or_gate_node(state: AgentState) -> AgentState:
    if state["injection_blocked"]:
        _save_checkpoint(state)
        return state

    tool = state["selected_tool"]

    if tool in {"propose_create_task", "propose_opportunity_stage_update"}:
        # Validate JSON schema & persist HITL approval request
        if tool == "propose_create_task":
            validated = CreateTaskToolInput(**state["tool_args"]).model_dump()
        else:
            # Resolve first open opportunity if none supplied
            opp_id = state["tool_args"].get("opportunity_id")
            if not opp_id:
                with get_db_conn() as conn, conn.cursor() as cur:
                    cur.execute(
                        "SELECT id::text FROM opportunities WHERE organization_id = %s AND status = 'open' ORDER BY amount DESC LIMIT 1",
                        (state["organization_id"],),
                    )
                    row = cur.fetchone()
                    opp_id = row["id"] if row else str(uuid.uuid4())
            validated = ProposeStageUpdateInput(
                opportunity_id=opp_id,
                target_stage_name=state["tool_args"].get("target_stage_name", "Negotiation"),
                rationale=state["tool_args"].get("rationale", "Advance deal stage"),
            ).model_dump()

        approval_id = str(uuid.uuid4())
        with get_db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """INSERT INTO agent_approvals (
                         id, organization_id, requested_by, thread_id, tool_name, tool_args, rationale, status
                       )
                       VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s, %s::jsonb, %s, 'pending')""",
                    (
                        approval_id,
                        state["organization_id"],
                        state["user_id"],
                        state["thread_id"],
                        tool,
                        json.dumps(validated),
                        validated["rationale"],
                    ),
                )
            conn.commit()

        state["requires_approval"] = True
        state["approval_id"] = approval_id
        state["tool_args"] = validated
        state["answer"] = (
            f"Action '{tool}' requires human approval before modifying CRM data. "
            f"Approval request {approval_id} is now pending in the Approval Queue."
        )
        _save_checkpoint(state)
        return state

    if tool == "get_lead_recommendations":
        recs = recommend_leads(state["organization_id"], limit=5)
        state["requires_approval"] = False
        if not recs:
            state["answer"] = "No active leads available for recommendation in this workspace."
        else:
            top = recs[0]
            state["answer"] = (
                f"Top recommended lead: {top['name']} ({top['company_name'] or 'Independent'}) "
                f"with score {top['score']}/100 and est. value ${top['estimated_value']}. "
                f"Recommended action: {top['recommended_action']}"
            )
            state["sources"] = [
                {
                    "source_type": "lead",
                    "source_id": r["id"],
                    "title": f"{r['name']} (Score {r['score']})",
                    "similarity": 1.0,
                }
                for r in recs
            ]
        _save_checkpoint(state)
        return state

    # Default: search_crm_rag
    refs = retrieve_context(
        organization_id=state["organization_id"],
        user_role=state["user_role"],
        query_text=state["message"],
        top_k=4,
    )
    state["requires_approval"] = False
    state["sources"] = [r.model_dump() for r in refs]
    if refs:
        snippets = " | ".join(f"{r.title}: {r.snippet}" for r in refs[:2])
        state["answer"] = f"Retrieved {len(refs)} tenant-scoped CRM sources: {snippets}"
    else:
        state["answer"] = "No matching CRM records found for your role and organization."
    _save_checkpoint(state)
    return state


def build_crm_graph():
    graph = StateGraph(AgentState)
    graph.add_node("guard_and_plan", guard_and_plan_node)
    graph.add_node("execute_or_gate", execute_or_gate_node)
    graph.set_entry_point("guard_and_plan")
    graph.add_edge("guard_and_plan", "execute_or_gate")
    graph.add_edge("execute_or_gate", END)
    return graph.compile()


CRM_AGENT_GRAPH = build_crm_graph()


def recommend_leads(organization_id: str, limit: int = 5) -> list[dict[str, Any]]:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT id::text, first_name, last_name, company_name, job_title,
                          status, score, estimated_value
                   FROM leads
                   WHERE organization_id = %s AND status <> 'converted'
                   ORDER BY score DESC, estimated_value DESC
                   LIMIT %s""",
            (organization_id, limit),
        )
        rows = cur.fetchall()

    results = []
    for r in rows:
        score = int(r["score"] or 0)
        val = float(r["estimated_value"] or 0)
        if score >= 80:
            action = "Schedule executive discovery call and prepare conversion proposal"
        elif score >= 60:
            action = "Send tailored case study and qualify timeline"
        else:
            action = "Enroll in nurture sequence and verify decision-maker"
        results.append(
            {
                "id": r["id"],
                "name": f"{r['first_name']} {r['last_name']}",
                "company_name": r["company_name"],
                "job_title": r["job_title"],
                "status": r["status"],
                "score": score,
                "estimated_value": val,
                "priority_rank": round(score * 0.7 + min(30.0, val / 5000.0), 1),
                "recommended_action": action,
            }
        )
    return results


def decide_agent_approval(
    *,
    organization_id: str,
    decider_id: str,
    approval_id: str,
    decision: Literal["approved", "rejected"],
    notes: str | None = None,
) -> dict[str, Any]:
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """SELECT * FROM agent_approvals
                   WHERE id = %s::uuid AND organization_id = %s::uuid
                   FOR UPDATE""",
                (approval_id, organization_id),
            )
            row = cur.fetchone()
            if not row:
                raise ValueError("Approval request not found")
            if row["status"] != "pending":
                raise ValueError(f"Approval already processed with status '{row['status']}'")

            execution_result: dict[str, Any] = {}
            final_status = "rejected"

            if decision == "approved":
                args = row["tool_args"]
                if row["tool_name"] == "propose_create_task":
                    cur.execute(
                        """INSERT INTO tasks (organization_id, title, description, priority, status, assigned_to, created_by)
                           VALUES (%s::uuid, %s, %s, %s, 'pending', %s::uuid, %s::uuid)
                           RETURNING id::text, title, priority, status""",
                        (
                            organization_id,
                            args.get("title", "AI Approved Task"),
                            args.get("rationale", "Approved via LangGraph HITL queue"),
                            args.get("priority", "high"),
                            decider_id,
                            decider_id,
                        ),
                    )
                    task = cur.fetchone()
                    execution_result = {"created_task": dict(task)}
                    final_status = "executed"
                elif row["tool_name"] == "propose_opportunity_stage_update":
                    opp_id = args.get("opportunity_id")
                    stage_name = args.get("target_stage_name", "Negotiation")
                    cur.execute(
                        """SELECT ps.id, ps.probability
                           FROM opportunities o
                           JOIN pipeline_stages ps ON ps.pipeline_id = o.pipeline_id
                           WHERE o.id = %s::uuid AND o.organization_id = %s::uuid
                             AND LOWER(ps.name) = LOWER(%s)
                           LIMIT 1""",
                        (opp_id, organization_id, stage_name),
                    )
                    st = cur.fetchone()
                    if st:
                        cur.execute(
                            """UPDATE opportunities
                               SET stage_id = %s, probability = %s, updated_at = NOW()
                               WHERE id = %s::uuid AND organization_id = %s::uuid
                               RETURNING id::text, name, probability""",
                            (st["id"], st["probability"], opp_id, organization_id),
                        )
                        opp = cur.fetchone()
                        execution_result = {"updated_opportunity": dict(opp) if opp else None}
                    else:
                        execution_result = {"note": "Target stage not found; no update applied"}
                    final_status = "executed"

            cur.execute(
                """UPDATE agent_approvals
                   SET status = %s,
                       decided_by = %s::uuid,
                       decision_notes = %s,
                       execution_result = %s::jsonb,
                       decided_at = NOW()
                   WHERE id = %s::uuid AND organization_id = %s::uuid
                   RETURNING id::text, tool_name, status, execution_result, decided_at""",
                (
                    final_status,
                    decider_id,
                    notes,
                    json.dumps(execution_result),
                    approval_id,
                    organization_id,
                ),
            )
            updated = cur.fetchone()
        conn.commit()
    return dict(updated)
