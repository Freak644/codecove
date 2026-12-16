from fastapi import APIRouter;

router = APIRouter(prefix="/practice",tags=["practice"]);

@router.get("/")
async def practice_home():
    return {
        "success": True,
        "message": "Practice APi is working "
    }


