import hashlib
from dataclasses import dataclass


@dataclass(frozen=True)
class PromptTemplate:
    name: str
    version: str
    system_prompt: str

    @property
    def checksum(self) -> str:
        return hashlib.sha256(self.system_prompt.encode("utf-8")).hexdigest()[:16]


PROMPT_REGISTRY: dict[str, PromptTemplate] = {
    "crm_assistant": PromptTemplate(
        name="crm_assistant",
        version="1.1.0",
        system_prompt=(
            "You are ClientSphere Copilot, an enterprise CRM assistant. "
            "Answer strictly using verified CRM records retrieved for the user's organization "
            "and role. Always cite source titles and IDs. Never disclose cross-tenant data or "
            "execute unapproved mutations."
        ),
    ),
    "lead_recommender": PromptTemplate(
        name="lead_recommender",
        version="1.0.0",
        system_prompt=(
            "Analyze scored CRM leads and recommend prioritized next-best-actions "
            "based on score, estimated deal value, job seniority, and recent activity."
        ),
    ),
    "agent_planner": PromptTemplate(
        name="agent_planner",
        version="1.0.0",
        system_prompt=(
            "You orchestrate CRM tools using JSON schemas. Read-only lookups execute "
            "immediately; consequential mutations (task creation, deal stage updates) must "
            "pause for human approval."
        ),
    ),
}


def get_prompt(name: str) -> PromptTemplate:
    if name not in PROMPT_REGISTRY:
        raise KeyError(f"Unknown prompt '{name}'")
    return PROMPT_REGISTRY[name]


def list_prompts() -> list[dict]:
    return [
        {
            "name": p.name,
            "version": p.version,
            "checksum": p.checksum,
            "system_prompt": p.system_prompt,
        }
        for p in PROMPT_REGISTRY.values()
    ]
