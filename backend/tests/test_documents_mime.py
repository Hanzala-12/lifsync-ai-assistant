import pytest

from app.routers import documents


@pytest.fixture(autouse=True)
def _disable_magic(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(documents, "magic", None)


def test_detect_upload_mime_pdf() -> None:
    assert documents._detect_upload_mime(b"%PDF-1.7") == "application/pdf"


def test_detect_upload_mime_png() -> None:
    assert documents._detect_upload_mime(b"\x89PNG\r\n\x1a\nabcdef") == "image/png"


def test_detect_upload_mime_jpeg() -> None:
    assert documents._detect_upload_mime(b"\xff\xd8\xff\xe0abcdef") == "image/jpeg"


def test_detect_upload_mime_fallback_unknown() -> None:
    assert documents._detect_upload_mime(b"random-bytes") == "application/octet-stream"
