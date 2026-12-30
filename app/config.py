"""Runtime settings, read from environment variables (12-factor). Prefix: GOVERNANCE_."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="GOVERNANCE_", extra="ignore")

    database_url: str | None = None           # None: in-memory audit store (tests, local demo)
    export_bucket: str | None = None          # None: in-memory export sink; set for S3 Object Lock
    export_kms_key_id: str | None = None      # KMS key for S3 export encryption (AWS only)
    aws_region: str = "us-east-1"
    export_retention_days: int = 365          # write-once retention for stored exports
    max_export_rows: int = 100_000            # larger exports are refused with 413
    write_attempts: int = 3                   # bounded retries for the audit write
    write_retry_delay_seconds: float = 0.2    # doubled after each failed attempt
    db_connect_timeout_seconds: int = 5
    db_statement_timeout_ms: int = 5000
    seed_demo: bool = True                    # load synthetic demo records at startup
    mcp_tenant_id: str | None = None          # set by the MCP host for each MCP process, never by the model
    mcp_role: str | None = None               # writer, auditor or compliance


@lru_cache
def get_settings() -> Settings:
    return Settings()
