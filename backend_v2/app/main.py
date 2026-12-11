"""FastAPI application entry point for Medicine-Check backend_v2."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import APP_ENV, get_cors_origins, get_db_path, is_turso_configured
from app.database import get_cached_medicine_count, init_database
from app.routes import admin, alternatives, assistant, auth_user, detection, health, medicines, prescription, user_profile


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db_path = get_db_path()
    if APP_ENV == "production" and not is_turso_configured() and (not db_path.exists() or db_path.stat().st_size == 0):
        raise RuntimeError(
            f"Production SQLite database not found at '{db_path}' and LIBSQL_URL is not configured. "
            "Refusing to start with an empty database."
        )
    init_database(db_path)
    if APP_ENV == "production" and get_cached_medicine_count(db_path) == 0:
        raise RuntimeError(
            "Production database contains 0 medicine records. "
            "Refusing to start with an empty dataset."
        )
    yield


app = FastAPI(
    title="Medicine-Check API v2",
    version="2.0.0",
    description="Modular FastAPI backend backed by the unified 252,795-record SQLite medicine database.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def standardized_http_exception(_request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail, "error": str(exc.detail)})


@app.exception_handler(RequestValidationError)
async def standardized_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": "Validation error", "errors": exc.errors()})


app.include_router(health.router)
app.include_router(auth_user.router)
app.include_router(user_profile.router)
app.include_router(alternatives.router)
app.include_router(medicines.router)
app.include_router(detection.router)
app.include_router(prescription.router)
app.include_router(assistant.router)
app.include_router(admin.router)
