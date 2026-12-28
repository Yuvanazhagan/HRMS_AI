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
    """Singleton local validation agent used by the backend."""
    return LocalDocumentValidationAgent()
