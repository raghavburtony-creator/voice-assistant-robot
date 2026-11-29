"""Shared SQLite memory service instance, below both tools and the live Bridge."""
from app.config import settings
from app.voice.memory_service import SQLiteMemoryService

memory_service = SQLiteMemoryService(settings.memory_store_path)
