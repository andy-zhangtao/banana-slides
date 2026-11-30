"""Thin wrapper: run text_only image editability and keep only the clean background."""
from __future__ import annotations

import logging
import shutil
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

DEFAULT_MAX_ATTEMPTS = 3


class StyleShellDetextError(RuntimeError):
    """De-text failed for a style-shell page."""


def detext_page_image(
    image_path: str,
    output_clean_path: str,
    *,
    upload_folder: str,
    max_attempts: int = DEFAULT_MAX_ATTEMPTS,
) -> str:
    """Remove text from *image_path* and write a clean PNG to *output_clean_path*.

    Returns the absolute path of the clean image.
    Raises StyleShellDetextError on failure.
    """
    from services.image_editability.factories import ServiceConfig
    from services.image_editability.service import ImageEditabilityService

    src = Path(image_path)
    if not src.exists():
        raise StyleShellDetextError(f"Source image missing: {image_path}")

    out = Path(output_clean_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    last_error: Optional[Exception] = None
    for attempt in range(1, max_attempts + 1):
        try:
            config = ServiceConfig.from_defaults(
                upload_folder=upload_folder,
                text_only=True,
                inpaint_method='generative',
            )
            service = ImageEditabilityService(config)
            result = service.make_image_editable(str(src))
            clean = getattr(result, 'clean_background', None) if result else None
            if not clean or not Path(clean).exists():
                raise StyleShellDetextError('去字未产出干净背景图')
            shutil.copyfile(clean, str(out))
            logger.info(
                "Style-shell detext ok attempt=%s src=%s -> %s",
                attempt, src.name, out.name,
            )
            return str(out)
        except Exception as exc:
            last_error = exc
            logger.warning(
                "Style-shell detext attempt %s/%s failed for %s: %s",
                attempt, max_attempts, src, exc,
            )

    raise StyleShellDetextError(
        f"去字失败（已重试 {max_attempts} 次）: {last_error}"
    )
