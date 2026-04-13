from __future__ import annotations

import logging
import os

import structlog


def configure_logging() -> None:
    env = os.getenv("ENV", "development").lower().strip()
    renderer = structlog.processors.JSONRenderer() if env == "production" else structlog.dev.ConsoleRenderer()

    logging.basicConfig(level=logging.INFO, format="%(message)s")

    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.add_log_level,
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            renderer,
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )