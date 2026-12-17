"""Azure Functions entry point. Requirement: the object must be named `app`."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from src.functions.app import app  # noqa: E402,F401
