"""Shared PPTX/PDF → page-image rendering.

Used by PPT renovation and style-shell extraction. Keep behaviour aligned with
the previous inline LibreOffice + PyMuPDF paths in project_controller.
"""
from __future__ import annotations

import logging
import os
import subprocess
from pathlib import Path
from typing import List, Optional, Tuple

from services.pdf_image_service import pdf_to_page_images

logger = logging.getLogger(__name__)


class DeckRenderError(ValueError):
    """User-facing render failure."""


def pptx_to_pdf(src_path: str, out_dir: str, language: str = 'zh') -> str:
    """Convert PPT/PPTX to PDF via LibreOffice. Returns absolute PDF path."""
    src = Path(src_path)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    if not src.exists():
        raise DeckRenderError(f"Source file not found: {src_path}")

    try:
        subprocess.run(
            [
                'libreoffice', '--headless', '--convert-to', 'pdf',
                '--outdir', str(out), str(src),
            ],
            check=True,
            timeout=120,
            capture_output=True,
        )
    except subprocess.TimeoutExpired as exc:
        raise DeckRenderError(
            "PPTX 转 PDF 超时，请稍后重试或手动转为 PDF 后上传。"
            if language == 'zh' else
            "PPTX to PDF conversion timed out. Please retry or convert to PDF manually before uploading."
        ) from exc
    except FileNotFoundError as exc:
        raise DeckRenderError(
            "PPTX 转换需要安装 LibreOffice，但当前环境未检测到。请在本地将 PPTX 转为 PDF 后再上传。"
            if language == 'zh' else
            "PPTX conversion requires LibreOffice, which is not installed. Please convert your PPTX to PDF locally before uploading."
        ) from exc
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or b'').decode('utf-8', errors='replace')[:300]
        raise DeckRenderError(
            f"PPTX 转 PDF 失败: {detail or exc}"
            if language == 'zh' else
            f"PPTX to PDF conversion failed: {detail or exc}"
        ) from exc

    pdf_name = src.with_suffix('.pdf').name
    pdf_path = out / pdf_name
    if not pdf_path.exists():
        # LibreOffice may rewrite the basename; pick the newest PDF in out_dir.
        pdfs = sorted(out.glob('*.pdf'), key=lambda p: p.stat().st_mtime, reverse=True)
        if not pdfs:
            raise DeckRenderError(
                "PDF conversion failed - output file not found"
                if language != 'zh' else
                "PPTX 转 PDF 失败：未找到输出文件"
            )
        pdf_path = pdfs[0]
    return str(pdf_path)


def render_deck_to_page_images(
    src_path: str,
    output_dir: str,
    *,
    dpi: int = 150,
    max_pages: int = 50,
    language: str = 'zh',
) -> Tuple[str, List[dict], Optional[Tuple[float, float]]]:
    """Render a PDF or PPTX into page PNGs.

    Returns:
        (pdf_path, renders, (width, height) of first page or None)

    ``renders`` items match ``pdf_to_page_images``:
    ``{"index": 1-based, "path": abs str | None, "error": optional}``.
    """
    src = Path(src_path)
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)

    suffix = src.suffix.lower()
    if suffix in {'.ppt', '.pptx'}:
        pdf_path = pptx_to_pdf(str(src), str(out), language=language)
    elif suffix == '.pdf':
        pdf_path = str(src)
    else:
        raise DeckRenderError(
            "Only PDF and PPTX files are supported"
            if language != 'zh' else
            "仅支持 PDF / PPTX 文件"
        )

    try:
        renders = pdf_to_page_images(pdf_path, str(out), dpi=dpi, max_pages=max_pages)
    except ValueError as exc:
        raise DeckRenderError(str(exc)) from exc

    valid = [r for r in renders if r.get('path')]
    if not valid:
        raise DeckRenderError(
            "All pages failed to render from PDF"
            if language != 'zh' else
            "PDF 所有页面渲染失败"
        )

    first_size: Optional[Tuple[float, float]] = None
    try:
        import fitz
        doc = fitz.open(pdf_path)
        try:
            if len(doc) > 0:
                rect = doc[0].rect
                first_size = (float(rect.width), float(rect.height))
        finally:
            doc.close()
    except Exception as exc:
        logger.warning("Could not read PDF page size: %s", exc)
        try:
            from PIL import Image
            with Image.open(valid[0]['path']) as img:
                first_size = (float(img.width), float(img.height))
        except Exception:
            first_size = None

    return pdf_path, renders, first_size


def ensure_pdf_path(src_path: str, work_dir: str, language: str = 'zh') -> str:
    """Return a PDF path for *src_path*, converting PPTX if needed."""
    src = Path(src_path)
    suffix = src.suffix.lower()
    if suffix == '.pdf':
        return str(src)
    if suffix in {'.ppt', '.pptx'}:
        return pptx_to_pdf(str(src), work_dir, language=language)
    raise DeckRenderError(
        "Only PDF and PPTX files are supported"
        if language != 'zh' else
        "仅支持 PDF / PPTX 文件"
    )
