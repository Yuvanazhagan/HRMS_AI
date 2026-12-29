"""Local Foundry-style document validation agent."""

from __future__ import annotations

from functools import lru_cache

from src.agents.document_validation.agent import (
    AGENT_DISPLAY_NAME,
    AGENT_INSTRUCTIONS,
    AGENT_MODE,
    AGENT_NAME,
    AGENT_RESPONSE_SCHEMA,
    AGENT_SPEC,
    AGENT_TOOLS,
    AGENT_VERSION,
    CHECK_LABELS,
    CHECK_WEIGHTS,
    LocalDocumentValidationAgent,
    ValidationInput,
)

__all__ = [
    "AGENT_DISPLAY_NAME",
    "AGENT_INSTRUCTIONS",
    "AGENT_MODE",
    "AGENT_NAME",
    "AGENT_RESPONSE_SCHEMA",
    "AGENT_SPEC",
    "AGENT_TOOLS",
    "AGENT_VERSION",
    "CHECK_LABELS",
    "CHECK_WEIGHTS",
    "LocalDocumentValidationAgent",
    "ValidationInput",
    "get_validation_agent",
]


@lru_cache(maxsize=1)
def get_validation_agent() -> LocalDocumentValidationAgent:
    """Singleton validation agent used by the backend.

    ``VALIDATION_MODE=hybrid`` with ``OPENCODE_API_KEY`` set plugs in the
    OpenCode hybrid analyzer (Mistral Large 4 vision -> DeepSeek V4.1 Flash
    validation). Otherwise the deterministic local rules run alone.
    """
    from src.config import get_settings

    settings = get_settings()
    if settings.hybrid_validation_enabled:
        from src.adapters.ai.opencode import OpenCodeClient
        from src.agents.document_validation.hybrid import OpenCodeHybridAnalyzer

        client = OpenCodeClient(
            api_key=settings.opencode_api_key,
            base_url=settings.opencode_base_url,
            vision_model=settings.opencode_vision_model,
            validation_model=settings.opencode_validation_model,
            timeout=settings.opencode_timeout,
        )
        return LocalDocumentValidationAgent(analyzer=OpenCodeHybridAnalyzer(client))
    return LocalDocumentValidationAgent()
