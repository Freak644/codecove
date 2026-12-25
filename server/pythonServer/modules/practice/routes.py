from fastapi import APIRouter

router = APIRouter(
    prefix="/Practice",
    tags=["Practice"]
)

@router.get("/")
async def practice_def():
    return {
        "success":True,
        "msg":"Practice api is working"
    }