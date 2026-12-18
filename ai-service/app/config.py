from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[".env", str(Path(__file__).resolve().parents[2] / ".env")],
        extra="ignore",
    )

    DATABASE_URL: str = (
        "postgresql://clientsphere:CHANGE_ME_LOCAL_DB_PASSWORD@localhost:5432/clientsphere_db"
    )
    REDIS_URL: str = "redis://localhost:6379"
    AI_PROVIDER: str = "mock"
    OPENAI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    AI_MODEL: str = "gpt-4o-mini"
    EMBEDDING_DIMENSION: int = 384
    JWT_ACCESS_SECRET: str = "dev_access_secret_clientsphere_local_only_32chars"
    INTERNAL_SERVICE_SECRET: str = "dev_internal_service_secret_clientsphere_local"
    CORS_ORIGIN: str = "http://localhost:3000,http://127.0.0.1:3000"


settings = Settings()
