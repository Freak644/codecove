import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from modules.chat.store import indexes
from src.config.settings import settings
from src.database.mongodb import mongodb
from src.security.chat_auth import auth_lifespan

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(myApp: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("Starting EchoNexy Python Server")
    await mongodb.connect()

    try:
        chat_name = settings.chat_database
        if chat_name:
            if (
                chat_name in {"admin", "config", "local"}
                or (
                    chat_name == settings.MONGO_DATABASE
                    and chat_name != "echonexy_chat"
                )
                or not 0 <= settings.CHAT_DEFAULT_HOURS <= 168
            ):
                raise ValueError("Check dedicated chat database and timer")
            if not (await mongodb.client.admin.command("hello")).get("setName"):
                raise RuntimeError("Chat requires a MongoDB replica set")
            status = await mongodb.client.admin.command("connectionStatus")
            roles = status["authInfo"]["authenticatedUserRoles"]
            if {"role": "readWrite", "db": chat_name} not in roles or any(
                r["role"] not in {"read", "readWrite"}
                or r["db"] not in {chat_name, settings.MONGO_DATABASE}
                for r in roles
            ):
                raise RuntimeError("Use a restricted MongoDB application account")
            chat_db = mongodb.client[chat_name]
            await indexes(chat_db)
            myApp.state.chat_db = chat_db
        logger.info("Application resources initialized")

        async with auth_lifespan(myApp):
            yield
    finally:
        logger.info("Shutting down the EchoNexy Python Server")

        if hasattr(myApp.state, "chat_db"):
            del myApp.state.chat_db
        await mongodb.disconnect()

        logger.info("Application resources released")
