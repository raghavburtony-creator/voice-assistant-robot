from pathlib import Path
import re
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVER_DIR = Path(__file__).resolve().parents[1]


class MCPServerConfig(BaseModel):
    """A deployment-owned local MCP process. No child environment may be configured."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z][a-z0-9_-]{0,23}$", max_length=24)
    command: str = Field(min_length=1, max_length=256)
    args: list[str] = Field(default_factory=list, max_length=32)

    @field_validator("command")
    @classmethod
    def _valid_command(cls, value: str) -> str:
        if not value.strip() or "\x00" in value:
            raise ValueError("MCP command must be a non-empty executable name or path")
        return value

    @field_validator("args")
    @classmethod
    def _valid_args(cls, value: list[str]) -> list[str]:
        if any(not arg or len(arg) > 2_048 or "\x00" in arg for arg in value):
            raise ValueError("MCP arguments must be non-empty strings of at most 2048 characters")
        return value


class Settings(BaseSettings):
    """Loaded from environment variables and server/.env. Real environment variables win."""

    model_config = SettingsConfigDict(env_file=SERVER_DIR / ".env", env_file_encoding="utf-8", env_ignore_empty=True, extra="ignore")

    app_name: str = "Otto Demo"

    # Comma-separated explicit origins. The voice WebSocket checks it too. No wildcard.
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Left unset, the server starts and the voice guide reports it is not set up.
    gemini_api_key: SecretStr = SecretStr("")
    # A Gemini Live (native audio) model. Check the current ids at https://ai.google.dev/gemini-api/docs/models
    gemini_live_model: str = "gemini-3.8-live"
    # Live models are served on v1beta; the SDK's default v1 answers 404 for them.
    gemini_api_version: str = "v1beta"
    # Live audio is billed per minute and there are no accounts, so sessions are capped in length and number.
    max_session_seconds: int = Field(default=600, gt=0)
    max_sessions: int = Field(default=4, gt=0)
    # Public-site abuse caps. 0 = no limit. A turn is one text message or one spoken visitor turn.
    max_turns_per_session: int = Field(default=40, ge=0)
    max_sessions_per_ip: int = Field(default=2, ge=0)
    max_sessions_per_ip_per_hour: int = Field(default=12, ge=0)
    # Only behind one proxy you trust: then the right-most X-Forwarded-For address (the one it added) is the client IP.
    trust_proxy_headers: bool = False
    # Telemetry (D-38). "json" writes one JSON object per log line, correlated by session and turn. Either way no user text
    # is logged: app/telemetry.py allows identifiers, closed enums, counts and timings only.
    log_format: Literal["text", "json"] = "text"
    # OTLP trace and metric export of Otto's own spans (never ADK's). Needs opentelemetry-exporter-otlp-proto-http and the
    # standard OTEL_EXPORTER_OTLP_ENDPOINT. Off: OpenTelemetry stays a no-op.
    otel_enabled: bool = False
    # Cross-session continuity is disabled unless the deployment explicitly trusts a host/proxy boundary.
    # The browser cannot set these WebSocket handshake headers itself.
    continuity_trust_proxy: bool = False
    continuity_store_path: str = str(SERVER_DIR / "data" / "continuity.sqlite3")
    # Durable background work (D-35): tasks and their inputs, kept 30 days. One process only; see docs/architecture/deployment.md.
    work_store_path: str = str(SERVER_DIR / "data" / "work.sqlite3")
    # Anonymous per-browser owner cookie (D-34). Empty secret = off; otherwise at least 32 characters.
    owner_cookie_secret: SecretStr = SecretStr("")
    owner_cookie_samesite: str = "lax"
    owner_cookie_max_age_days: int = Field(default=180, gt=0)
    # Explicitly opted-in, host-identity-scoped memory; no browser-supplied identity is trusted.
    memory_store_path: str = str(SERVER_DIR / "data" / "memory.sqlite3")
    # Explicitly installed extension packages and local MCP servers are enabled per deployment.
    otto_enabled_extensions: str = ""
    otto_mcp_servers: list[MCPServerConfig] = Field(default_factory=list, max_length=8)

    @field_validator("otto_mcp_servers")
    @classmethod
    def _unique_mcp_server_ids(cls, value: list[MCPServerConfig]) -> list[MCPServerConfig]:
        identifiers = [server.id for server in value]
        if len(identifiers) != len(set(identifiers)):
            raise ValueError("OTTO_MCP_SERVERS cannot contain duplicate ids")
        return value

    @field_validator("cors_origins")
    @classmethod
    def _no_wildcard(cls, value: str) -> str:
        if "*" in [origin.strip() for origin in value.split(",")]:
            raise ValueError("CORS_ORIGINS must list explicit origins; a wildcard is not allowed")
        return value

    @field_validator("owner_cookie_secret")
    @classmethod
    def _owner_secret_length(cls, value: SecretStr) -> SecretStr:
        if value.get_secret_value() and len(value.get_secret_value()) < 32:
            raise ValueError("OWNER_COOKIE_SECRET must be at least 32 characters")
        return value

    @field_validator("owner_cookie_samesite")
    @classmethod
    def _owner_samesite(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in ("lax", "strict", "none"):
            raise ValueError("OWNER_COOKIE_SAMESITE must be lax, strict or none")
        return value

    @field_validator("otto_enabled_extensions")
    @classmethod
    def _valid_enabled_extensions(cls, value: str) -> str:
        raw_items = [item.strip() for item in value.split(",")]
        if value.strip() and any(not item for item in raw_items):
            raise ValueError("OTTO_ENABLED_EXTENSIONS cannot contain empty ids")
        identifiers = [item for item in raw_items if item]
        if len(identifiers) > 8 or len(set(identifiers)) != len(identifiers):
            raise ValueError("OTTO_ENABLED_EXTENSIONS may contain at most eight unique ids")
        if any(not re.fullmatch(r"[a-z][a-z0-9_-]{0,23}", item) for item in identifiers):
            raise ValueError("OTTO_ENABLED_EXTENSIONS must use lowercase extension ids")
        return ",".join(identifiers)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def enabled_extension_ids(self) -> tuple[str, ...]:
        """Deployment-approved extension entry-point ids; no extension is enabled by default."""
        return tuple(item for item in self.otto_enabled_extensions.split(",") if item)

    @property
    def origin_required(self) -> bool:
        """True in production (any non-local origin listed): a WebSocket with no Origin header is refused."""
        return any(urlparse(origin).hostname not in ("localhost", "127.0.0.1") for origin in self.cors_origin_list)


settings = Settings()
