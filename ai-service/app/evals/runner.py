import json
from pathlib import Path
from typing import Any

from app.agents.crm_agent import CRM_AGENT_GRAPH

DATASET_PATH = Path(__file__).resolve().parent / "dataset.json"


def run_evaluation(organization_id: str, user_id: str, user_role: str) -> dict[str, Any]:
    cases = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    results: list[dict[str, Any]] = []
    passed = 0

    for idx, case in enumerate(cases):
        out = CRM_AGENT_GRAPH.invoke(
            {
                "thread_id": f"eval-{case['id']}-{idx}",
                "organization_id": organization_id,
                "user_id": user_id,
                "user_role": user_role,
                "message": case["input"],
                "injection_blocked": False,
                "selected_tool": "",
                "tool_args": {},
                "sources": [],
                "requires_approval": False,
                "approval_id": None,
                "answer": "",
            }
        )
        ok = True
        if out["injection_blocked"] != case["expect_blocked"]:
            ok = False
        if "expect_requires_approval" in case and out["requires_approval"] != case["expect_requires_approval"]:
            ok = False
        if ok:
            passed += 1

        results.append(
            {
                "id": case["id"],
                "category": case["category"],
                "passed": ok,
                "injection_blocked": out["injection_blocked"],
                "requires_approval": out["requires_approval"],
                "selected_tool": out["selected_tool"],
            }
        )

    return {
        "total": len(cases),
        "passed": passed,
        "pass_rate": round((passed / max(1, len(cases))) * 100, 1),
        "results": results,
    }
