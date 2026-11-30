"""AI config lock — models/keys/base come from env only when enabled."""

from __future__ import annotations

from typing import Any, Mapping

from config import Config

# Request / DB fields that must not override env when LOCK_AI_CONFIG is on.
AI_LOCKED_FIELDS = frozenset(
    {
        "ai_provider_format",
        "api_base_url",
        "api_key",
        "text_model",
        "image_model",
        "image_caption_model",
        "text_model_source",
        "image_model_source",
        "image_caption_model_source",
        "text_api_key",
        "text_api_base_url",
        "image_api_key",
        "image_api_base_url",
        "image_caption_api_key",
        "image_caption_api_base_url",
        "lazyllm_api_keys",
        "openai_image_api_protocol",
    }
)


def is_ai_config_locked() -> bool:
    return bool(getattr(Config, "LOCK_AI_CONFIG", True))


def strip_locked_ai_fields(data: Mapping[str, Any] | None) -> dict[str, Any]:
    """Return a shallow copy of the request body without locked AI fields."""
    if not data:
        return {}
    if not is_ai_config_locked():
        return dict(data)
    return {k: v for k, v in data.items() if k not in AI_LOCKED_FIELDS}
