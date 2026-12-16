import logging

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
            datail="MongoDB is unavailable"
        ) from None;

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:myApp",
        host= settings.HOST,
        port = settings.PORT,
        reload = True
    )