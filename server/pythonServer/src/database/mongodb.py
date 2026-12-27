import logging;
from typing import Any;

from pymongo import AsyncMongoClient;
from pymongo.asynchronous.database import AsyncDatabase;
from src.config.settings import settings;

logger = logging.getLogger(__name__);

class MongoDB:
    def __init__(self)-> None:
        self.client: AsyncMongoClient[dict[str, Any]] | None = None
        self.database: AsyncDatabase[dict[str, Any]] | None = None
    
    async def connect(self) -> None:
        if self.client is not None:
            return
        
        client: AsyncMongoClient[dict[str,Any]] = AsyncMongoClient(
            host = settings.MONGO_HOST,
            port = settings.MONGO_PORT,
            directConnection=settings.MONGO_DIRECT_CONNECTION,
            username = settings.MONGO_USERNAME,
            password = settings.MONGO_PASSWORD,
            authSource = settings.MONGO_AUTH_DATABASE,
            maxPoolSize = settings.MONGO_MAX_POOL_SIZE,
            minPoolSize = settings.MONGO_MIN_POOL_SIZE,
            maxIdleTimeMS = settings.MONGO_MAX_IDLE_TIME_MS,
            waitQueueTimeoutMS = settings.MONGO_WAIT_QUEUE_TIMEOUT_MS,
            maxConnecting = settings.MONGO_MAX_CONNECTING,
            replicaSet=settings.MONGO_REPLICA_SET,
            
            serverSelectionTimeoutMS = (
                settings.MONGO_SERVER_SELECTION_TIMEOUT_MS
            ),
            connectTimeoutMS = settings.MONGO_CONNECT_TIMEOUT_MS,
            tz_aware = True,
            appname="EchoNexy-Python"
        )
        
        try:
            await client.admin.command("ping");
            self.client = client
            self.database = client[settings.MONGO_DATABASE]
            logger.info(
                "Successfully connected to mongoDB: %s",
                settings.MONGO_DATABASE
            )
        except Exception :
            await client.close()
            
            self.client = None
            self.database = None
            
            logger.exception("MongoDB connection failed")
            
            raise;
    
    async def disconnect(self) -> None:
        
        if self.client is not None:
            await self.client.close()
            self.client = None
            self.database = None
            logger.info("MongoDB connection closed");

    def get_database(self) -> AsyncDatabase[dict[str,Any]]:
        if self.database is None:
            raise RuntimeError(
                "MongoDB has not been initialized"
            )        
        
        return self.database

mongodb = MongoDB()