"""Unit tests for shared deck render helpers."""
from pathlib import Path

import pytest

from services.deck_render_service import DeckRenderError, pptx_to_pdf, ensure_pdf_path


def test_ensure_pdf_path_passthrough(tmp_path):
    pdf = tmp_path / 'a.pdf'
    pdf.write_bytes(b'%PDF')
    assert ensure_pdf_path(str(pdf), str(tmp_path)) == str(pdf)


def test_ensure_pdf_path_rejects_unknown(tmp_path):
    src = tmp_path / 'x.txt'
    src.write_text('nope')
    with pytest.raises(DeckRenderError):
        ensure_pdf_path(str(src), str(tmp_path))


def test_pptx_to_pdf_missing_libreoffice(tmp_path, monkeypatch):
    src = tmp_path / 'deck.pptx'
    src.write_bytes(b'PK')

    def _boom(*args, **kwargs):
        raise FileNotFoundError('libreoffice')

    monkeypatch.setattr('services.deck_render_service.subprocess.run', _boom)
    with pytest.raises(DeckRenderError) as exc:
        pptx_to_pdf(str(src), str(tmp_path), language='zh')
    assert 'LibreOffice' in str(exc.value)
