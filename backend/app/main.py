import os

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.api.routes import router

app = FastAPI(
    title="Cloud Cost Optimization API",
    version="0.1.0",
    description="Read-only cloud cost analysis and optimization recommendations.",
)

# Allowed browser origins come only from CORS_ORIGINS (comma-separated). Entries are trimmed,
# empty entries are dropped and a wildcard "*" is never accepted. When the variable is unset
# (or yields no usable origin) the local development defaults are used.
DEFAULT_CORS_ORIGINS = ["http://localhost:3417", "http://127.0.0.1:3417"]


def parse_cors_origins(raw: str | None) -> list[str]:
    origins = [
        origin.strip()
        for origin in (raw or "").split(",")
        if origin.strip() and origin.strip() != "*"
    ]
    return origins or list(DEFAULT_CORS_ORIGINS)


app.add_middleware(
    CORSMiddleware,
    allow_origins=parse_cors_origins(os.getenv("CORS_ORIGINS")),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(router, prefix="/api")


@app.exception_handler(RequestValidationError)
async def safe_validation_error_handler(request: Request, exc: RequestValidationError):
    """Return 422 without echoing request data.

    FastAPI's default handler returns each error's `input` (the submitted value) and `ctx`.
    For the cloud endpoints that can include AWS secret keys or GCP private keys, so only the
    field location, a generic message and the Pydantic error type code are returned.
    The shape stays compatible with FastAPI's default: `detail` is a list of {loc, msg, type}.
    """
    errors = []
    for error in exc.errors():
        error_type = str(error.get("type", "value_error"))
        errors.append(
            {
                "loc": [part if isinstance(part, (str, int)) else str(part) for part in error.get("loc", ())],
                "msg": "Field required." if error_type == "missing" else "Invalid value.",
                "type": error_type,
            }
        )
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/")
def root():
    return {"name": "cloud-cost-optimization-api", "version": "0.1.0"}
