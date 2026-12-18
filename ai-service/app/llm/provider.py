from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx

from app.config import settings


@dataclass
class LLMResult:
    text: str
    provider: str
    model: str
    degraded: bool = False
    degraded_reason: str | None = None


class LLMProvider(ABC):
    @abstractmethod
    async def generate(self, system_prompt: str, user_prompt: str, context_snippets: list[str]) -> LLMResult:
        raise NotImplementedError


class MockDeterministicProvider(LLMProvider):
    """Deterministic offline provider for local demos, tests, and graceful degradation."""

    async def generate(
        self, system_prompt: str, user_prompt: str, context_snippets: list[str]
    ) -> LLMResult:
        if not context_snippets:
            summary = (
                "No matching CRM records were found within your organization and role scope. "
                "Try running CRM RAG ingestion or broadening your query."
            )
        else:
            joined = " ".join(s.strip() for s in context_snippets[:3])
            summary = (
                f"Based on your tenant-isolated CRM records: {joined} "
                f"(Query addressed: '{user_prompt.strip()}')"
            )
        return LLMResult(
            text=summary,
            provider="mock-deterministic",
            model="clientsphere-local-v1",
            degraded=False,
        )


class OpenAIProvider(LLMProvider):
    async def generate(
        self, system_prompt: str, user_prompt: str, context_snippets: list[str]
    ) -> LLMResult:
        context_block = "\n".join(f"- {s}" for s in context_snippets)
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={
                    "model": settings.AI_MODEL,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {
                            "role": "user",
                            "content": f"Context:\n{context_block}\n\nQuestion: {user_prompt}",
                        },
                    ],
                    "temperature": 0.2,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"]
            return LLMResult(text=text, provider="openai", model=settings.AI_MODEL)


class AnthropicProvider(LLMProvider):
    async def generate(
        self, system_prompt: str, user_prompt: str, context_snippets: list[str]
    ) -> LLMResult:
        context_block = "\n".join(f"- {s}" for s in context_snippets)
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.ANTHROPIC_API_KEY,
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": settings.AI_MODEL,
                    "max_tokens": 600,
                    "system": system_prompt,
                    "messages": [
                        {
                            "role": "user",
                            "content": f"Context:\n{context_block}\n\nQuestion: {user_prompt}",
                        }
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["content"][0]["text"]
            return LLMResult(text=text, provider="anthropic", model=settings.AI_MODEL)


class GeminiProvider(LLMProvider):
    async def generate(
        self, system_prompt: str, user_prompt: str, context_snippets: list[str]
    ) -> LLMResult:
        context_block = "\n".join(f"- {s}" for s in context_snippets)
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.AI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
        )
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                json={
                    "contents": [
                        {
                            "parts": [
                                {
                                    "text": f"{system_prompt}\n\nContext:\n{context_block}\n\nQuestion: {user_prompt}"
                                }
                            ]
                        }
                    ]
                },
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return LLMResult(text=text, provider="gemini", model=settings.AI_MODEL)


class ResilientLLMClient:
    """Provider-independent LLM gateway with automatic graceful degradation."""

    def __init__(self, provider_override: str | None = None):
        self.provider_name = (provider_override or settings.AI_PROVIDER or "mock").lower()
        self.fallback = MockDeterministicProvider()

    def _resolve_primary(self) -> LLMProvider | None:
        if self.provider_name == "openai" and settings.OPENAI_API_KEY:
            return OpenAIProvider()
        if self.provider_name == "anthropic" and settings.ANTHROPIC_API_KEY:
            return AnthropicProvider()
        if self.provider_name == "gemini" and settings.GEMINI_API_KEY:
            return GeminiProvider()
        if self.provider_name in {"openai", "anthropic", "gemini"}:
            return None
        return self.fallback

    async def generate(
        self, system_prompt: str, user_prompt: str, context_snippets: list[str]
    ) -> LLMResult:
        primary = self._resolve_primary()
        if primary is None:
            res = await self.fallback.generate(system_prompt, user_prompt, context_snippets)
            res.degraded = True
            res.degraded_reason = (
                f"External provider '{self.provider_name}' API key not configured; "
                "using deterministic local fallback."
            )
            return res

        if primary is self.fallback:
            return await self.fallback.generate(system_prompt, user_prompt, context_snippets)

        try:
            return await primary.generate(system_prompt, user_prompt, context_snippets)
        except Exception as exc:
            res = await self.fallback.generate(system_prompt, user_prompt, context_snippets)
            res.degraded = True
            res.degraded_reason = f"Primary LLM provider unavailable ({exc}); degraded safely."
            return res
