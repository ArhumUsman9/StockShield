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
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "") or secrets.token_urlsafe(48)
    jwt_algorithm: str = "HS256"
    jwt_access_expire_minutes: int = 480
    password_reset_expire_minutes: int = 30
    cors_origins_raw: str = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    )

    auth_rate_limit_per_minute: int = 40
    api_rate_limit_per_minute: int = 300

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
