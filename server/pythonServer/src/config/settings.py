from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    CHAT_DATABASE: str | None = None
    CHAT_DEFAULT_HOURS: int = 24

    HOST: str = "127.0.0.1"
    PORT: int = 3223

    MONGO_HOST: str
    MONGO_PORT: int
    MONGO_DIRECT_CONNECTION: bool = False
    MONGO_USERNAME: str
    MONGO_PASSWORD: str
    MONGO_DATABASE: str
    MONGO_AUTH_DATABASE: str = "admin"

    MONGO_MAX_POOL_SIZE: int = 50
    MONGO_MIN_POOL_SIZE: int = 0
    MONGO_MAX_IDLE_TIME_MS: int = 60000
    MONGO_WAIT_QUEUE_TIMEOUT_MS: int = 5000
    MONGO_MAX_CONNECTING: int = 2
    MONGO_SERVER_SELECTION_TIMEOUT_MS: int = 5000
    MONGO_CONNECT_TIMEOUT_MS: int = 5000
    MONGO_REPLICA_SET: str | None = None

    @property
    def chat_database(self) -> str:
        # Dedicated chat deployment. Never implicitly initialize a practice database.
        if self.CHAT_DATABASE is not None:
            return self.CHAT_DATABASE
        if self.MONGO_DATABASE == self.MONGO_AUTH_DATABASE == "echonexy_chat":
            return self.MONGO_DATABASE
        return ""

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )


settings = Settings()
