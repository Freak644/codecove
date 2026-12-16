from fastapi import APIRouter;

from modules.practice.routes import router as practice_router

apiroute = APIRouter(
    prefix="/api"
)

apiroute.include_router(practice_router)