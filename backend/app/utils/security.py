import json
import logging
import re
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

security_logger = logging.getLogger("stockshield.security")

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_CONTROL_AND_NEWLINE_RE = re.compile(r"[\x00-\x1f\x7f]")

SKU_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$")
BARCODE_RE = re.compile(r"^[A-Za-z0-9._-]{2,64}$")
STORE_CODE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$")
BATCH_NUM_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{1,79}$")
AISLE_BIN_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$")
REASON_CODE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$")
REFERENCE_NO_RE = re.compile(r"^[A-Za-z0-9._/-]{1,80}$")
IDEMPOTENCY_KEY_RE = re.compile(r"^[A-Za-z0-9._:-]{8,80}$")
SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")

_SENSITIVE_LOG_KEYS = {
    "password",
    "new_password",
    "current_password",
    "password_hash",
    "token",
    "access_token",
    "reset_token",
    "authorization",
    "secret",
    "jwt_secret_key",
    "cookie",
}

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def normalize_text(value: str, *, allow_newlines: bool = False) -> str:
    cleaned = value.strip()
    if allow_newlines:
        return _CONTROL_CHAR_RE.sub("", cleaned)
    return _CONTROL_AND_NEWLINE_RE.sub(" ", cleaned).strip()


def validate_password_strength(password: str) -> str:
    if len(password) < 8 or len(password) > 128:
        raise ValueError("Password must be between 8 and 128 characters.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in password):
        raise ValueError("Password contains invalid control characters.")
    if not any(ch.isupper() for ch in password):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not any(ch.islower() for ch in password):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not any(ch.isdigit() for ch in password):
        raise ValueError("Password must contain at least one number.")
    return password


def sanitize_csv_cell(value: Any) -> Any:
    """Neutralizes spreadsheet formula injection (CWE-1236 mitigation) on exported CSV cells."""
    if value is None:
        return ""
    if isinstance(value, (int, float, Decimal)):
        return value
    text = _CONTROL_CHAR_RE.sub("", str(value))
    stripped = text.lstrip(" \t\r\n")
    if text.startswith(_FORMULA_PREFIXES) or stripped.startswith(("=", "+", "-", "@")):
        return f"'{text}"
    return text


def sanitize_filename(name: str, fallback: str = "report.csv") -> str:
    base = name.replace("\\", "/").split("/")[-1].strip()
    if not base or ".." in base or not SAFE_FILENAME_RE.match(base):
        return fallback
    return base


def redact_sensitive_dict(data: dict[str, Any] | None) -> dict[str, Any]:
    if not data:
        return {}
    redacted: dict[str, Any] = {}
    for k, v in data.items():
        lower_k = str(k).lower()
        if any(s in lower_k for s in _SENSITIVE_LOG_KEYS):
            redacted[k] = "[REDACTED]"
        elif isinstance(v, dict):
            redacted[k] = redact_sensitive_dict(v)
        else:
            redacted[k] = v
    return redacted


def log_security_event(
    event: str,
    *,
    severity: str = "INFO",
    request_id: str = "",
    ip_address: str = "",
    user_id: str = "",
    org_id: str = "",
    path: str = "",
    method: str = "",
    status_code: int | None = None,
    detail: str = "",
    metadata: dict[str, Any] | None = None,
) -> None:
    payload: dict[str, Any] = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "service": "stockshield-api",
        "event": event,
        "severity": severity.upper(),
        "request_id": request_id,
        "ip_address": ip_address,
        "user_id": user_id,
        "org_id": org_id,
        "path": path,
        "method": method,
        "status_code": status_code,
        "detail": detail,
        "metadata": redact_sensitive_dict(metadata),
    }
    line = json.dumps(payload, default=str)
    if severity.upper() in ("HIGH", "CRITICAL", "ERROR"):
        security_logger.warning(line)
    else:
        security_logger.info(line)
