"""Root entrypoint shim so cloud hosts configured at repo root load backend/app.py."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys
from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parent / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

load_dotenv(_BACKEND_DIR / ".env")

_SPEC = spec_from_file_location("timetrace_backend_app", _BACKEND_DIR / "app.py")
_MODULE = module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MODULE)
app = _MODULE.app
