import os
import secrets
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


_DEFAULT_SQLITE_PATH = Path(__file__).resolve().parents[2] / "stockshield_dev.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "StockShield API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"

    database_url: str = os.getenv(
        "DATABASE_URL",
        f"sqlite+pysqlite:///{_DEFAULT_SQLITE_PATH}",
    )

    auth_mode: str = "hybrid"  # "local" | "cognito" | "hybrid"
    enable_guest_preview: bool = True
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "") or secrets.token_urlsafe(48)
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "stockshield-api"
    jwt_audience: str = "stockshield-web"
    jwt_access_expire_minutes: int = 480
    password_reset_expire_minutes: int = 30
    cors_origins_raw: str = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    )

    # HTTP & Input Safety Bounds
    max_request_body_bytes: int = 1_048_576  # 1 MiB
    trusted_proxy_count: int = 0

    # Account Brute-Force Protection
    login_lockout_threshold: int = 5
    login_lockout_minutes: int = 15

    # Multi-tier Rate Limits
    rate_limit_enabled: bool = True
    login_rate_limit_per_minute: int = 5
    reset_rate_limit_per_15m: int = 3
    register_rate_limit_per_hour: int = 5
    read_rate_limit_per_minute: int = 60
    mutation_rate_limit_per_minute: int = 20
    report_rate_limit_per_10m: int = 5
    search_rate_limit_per_minute: int = 30

    cognito_region: str = "us-east-1"
    cognito_user_pool_id: str = ""
    cognito_app_client_id: str = ""

    aws_region: str = "us-east-1"
    s3_reports_bucket: str = ""
    sns_alerts_topic_arn: str = ""
    sqs_jobs_queue_url: str = ""
    db_secret_arn: str = ""

    local_reports_dir: str = str(Path(__file__).resolve().parents[2] / "generated_reports")

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


@lru_cache
def get_settings() -> Settings:
    return Settings()
