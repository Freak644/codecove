from modules.chat import devices  # noqa: F401
from modules.chat.live import router as conversations
from fastapi import APIRouter, Depends
from modules.practice.routes import router as practice_router
from src.security.chat_auth import check_auth, router as chat_router

apiroute = APIRouter(prefix="/api")
apiroute.include_router(practice_router, dependencies=[Depends(check_auth)])
apiroute.include_router(chat_router)

apiroute.include_router(conversations, prefix="/chat")
