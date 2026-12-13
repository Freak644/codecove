from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator

import logging 
from fastapi import FastAPI
from src.database.mongodb import mongodb

logger = logging.getLogger(__name__);

@asynccontextmanager

async def lifespan(myApp: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("Starting EchoNexy Python Server")
    await mongodb.connect();
    
    try:
        
        logger.info("Application resources initialized")
        
        yield
    finally:
        logger.info("Shutting down the EchoNexy Python Server")
        
        await mongodb.disconnect()
        
        logger.info("Application resources released")