from dotenv import load_dotenv
from pathlib import Path
load_dotenv(Path(__file__).with_name(".env"))
import logging
import os
from fastapi.responses import JSONResponse
from fastapi.exception_handlers import http_exception_handler
from src.security.enforcement import UNAVAILABLE

from fastapi import FastAPI, HTTPException

from pymongo.errors import PyMongoError
from src.config.settings import settings
from src.lifespan import lifespan

from src.database.mongodb import mongodb

from src.routes.router import apiroute

logging.basicConfig(
    level=logging.INFO,
    format = "%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    datefmt="%d-%m-%Y %H:%M:%S"
)

logger = logging.getLogger(__name__)

myApp = FastAPI(
    title = "EchoNexy Python Server",
    description = "EchoNexy asynchronous python backend",
    
    version="1.0.0",
    
    lifespan=lifespan
)

@myApp.exception_handler(HTTPException)
async def api_error(request, exc):
    headers = {"Cache-Control": "private, no-store", **(exc.headers or {})}
    if exc.status_code == 429:
        return JSONResponse(exc.detail, status_code=429, headers=headers)
    if exc.status_code == 503:
        headers["Retry-After"] = "2"
        return JSONResponse({"success": False, "code": "AUTH_SERVICE_UNAVAILABLE",
                             "message": UNAVAILABLE}, status_code=503, headers=headers)
    return await http_exception_handler(request, exc)


@myApp.middleware("http")
async def private_api(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


myApp.include_router(apiroute)

@myApp.get("/")

async def root():
    return{
        "Success":True,
        "message":"EchoNexy Python server is running"
    }
    
@myApp.get("/health/database")

async def database_health():
    
    try:
        db = mongodb.get_database()
        result = await db.command("ping")
        
        if result.get("ok") != 1:
            raise HTTPException(
                status_code=503,
                detail="MongoDB is unavailable"
            );
        
        return {
            "success":True,
            "database":db.name,
            "status":"Connected"
        }
    
    except (PyMongoError, RuntimeError):
        logger.exception("MongoDB health check Failed")
        
        raise HTTPException(
            status_code=503,
            detail="MongoDB is unavailable"
        ) from None;

if __name__ == "__main__":
    import uvicorn
    if os.getenv("NODE_ENV") == "production" and settings.HOST not in ("127.0.0.1", "::1"):
        raise ValueError("Bind FastAPI to loopback behind the production proxy")
    uvicorn.run(
        "main:myApp",
        host= settings.HOST,
        port = settings.PORT,
        reload=False, proxy_headers=False, access_log=False
    )