import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import telemetry
from app.config import settings
from app.voice.route import router as voice_router

telemetry.configure_logging(settings.log_format)
if settings.otel_enabled:
    telemetry.setup_exporters(settings.app_name)

if settings.origin_required and not settings.owner_cookie_secret.get_secret_value():
    logging.getLogger(__name__).warning("OWNER_COOKIE_SECRET is not set: browsers get no anonymous owner, so memory stays off")

@asynccontextmanager
async def lifespan(_: FastAPI):
    # Lazy, like route.py: the bridge opens the durable stores when it is imported. Recover first, then serve.
    task_engine = None
    try:
        from app.voice.bridge import approvals, task_engine

        approvals.start()
        await task_engine.start()
    except Exception as exc:  # noqa: BLE001 - an unreadable durable store must not stop the live voice guide from serving
        logging.getLogger(__name__).error("Durable task recovery failed: %s", type(exc).__name__)
    try:
        yield
    finally:
        if task_engine is not None:
            await task_engine.close()


app = FastAPI(title=settings.app_name, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origin_list, allow_credentials=True,
                   allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
                   allow_headers=["Content-Type"])


@app.get("/api/v1/health")
def health() -> dict:
    return {"status": "ok", "voice": bool(settings.gemini_api_key.get_secret_value())}


app.include_router(voice_router)
