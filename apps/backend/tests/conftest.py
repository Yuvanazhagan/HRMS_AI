"""Shared pytest fixtures for the backend test suite."""

from __future__ import annotations

import pytest

from src.agents.document_validation import get_validation_agent
from src.config import get_settings


@pytest.fixture(autouse=True)
def _local_validation_mode_for_tests(monkeypatch):
    """Tests stay deterministic and offline: local rules unless a test opts into hybrid."""
    monkeypatch.setenv("VALIDATION_MODE", "local")
    get_settings.cache_clear()
    get_validation_agent.cache_clear()
    yield
    get_settings.cache_clear()
    get_validation_agent.cache_clear()
