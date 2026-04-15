import io
import logging
from statistics import mean

import fitz
import pytesseract
from PIL import Image
from pytesseract import Output

logger = logging.getLogger(__name__)


class OCRService:
    @staticmethod
    def _quality_label(mean_confidence: float | None) -> str | None:
        if mean_confidence is None:
            return None
        if mean_confidence >= 85:
            return "high"
        if mean_confidence >= 70:
            return "medium"
        return "low"

    @staticmethod
    def _quality_label_for_image(mean_confidence: float | None, text: str) -> str | None:
        if mean_confidence is None:
            return None

        # Sparse OCR output is a strong signal of scan quality issues even when
        # the few recognized tokens are individually high-confidence.
        token_count = sum(1 for token in text.split() if token.strip())
        if token_count <= 16 and mean_confidence < 98:
            return "low"

        return OCRService._quality_label(mean_confidence)

    @staticmethod
    def _extract_text_and_confidence_from_image(image: Image.Image) -> tuple[str, float | None]:
        data = pytesseract.image_to_data(image, output_type=Output.DICT)
        words: list[str] = []
        confidences: list[float] = []

        for raw_word, raw_conf in zip(data.get("text", []), data.get("conf", []), strict=False):
            word = str(raw_word).strip()
            if not word:
                continue

            try:
                confidence = float(raw_conf)
            except (TypeError, ValueError):
                continue

            if confidence < 0:
                continue

            words.append(word)
            confidences.append(confidence)

        text = " ".join(words).strip()
        return text, (mean(confidences) if confidences else None)

    @staticmethod
    def extract_text_with_quality(file_bytes: bytes, content_type: str) -> dict[str, int | float | str | None]:
        try:
            if content_type == "application/pdf":
                text, confidence, page_count = OCRService._extract_from_pdf(file_bytes)
                quality_label = OCRService._quality_label(confidence)
            elif content_type.startswith("image/"):
                text, confidence = OCRService._extract_from_image(file_bytes)
                page_count = 1
                quality_label = OCRService._quality_label_for_image(confidence, text)
            else:
                raise ValueError("Unsupported file type")

            return {
                "text": text,
                "mean_confidence": confidence,
                "quality_label": quality_label,
                "page_count": page_count,
            }
        except Exception as e:
            logger.error(f"Failed to extract text with OCR quality: {e}")
            raise

    @staticmethod
    def extract_text(file_bytes: bytes, content_type: str) -> str:
        result = OCRService.extract_text_with_quality(file_bytes, content_type)
        return str(result["text"] or "").strip()

    @staticmethod
    def _extract_from_pdf(file_bytes: bytes) -> tuple[str, float | None, int]:
        text_segments: list[str] = []
        confidences: list[float] = []

        doc = fitz.open(stream=file_bytes, filetype="pdf")
        for page in doc:
            page_text = page.get_text().strip()
            if page_text:
                text_segments.append(page_text)
                # Native PDF text extraction is generally high-quality.
                confidences.append(95.0)
                continue

            pix = page.get_pixmap(dpi=180)
            image = Image.open(io.BytesIO(pix.tobytes("png")))
            ocr_text, ocr_confidence = OCRService._extract_text_and_confidence_from_image(image)
            if ocr_text:
                text_segments.append(ocr_text)
            if ocr_confidence is not None:
                confidences.append(ocr_confidence)

        page_count = len(doc)
        doc.close()
        return "\n".join(segment for segment in text_segments if segment).strip(), (mean(confidences) if confidences else None), page_count

    @staticmethod
    def _extract_from_image(file_bytes: bytes) -> tuple[str, float | None]:
        image = Image.open(io.BytesIO(file_bytes))
        text, confidence = OCRService._extract_text_and_confidence_from_image(image)
        return text.strip(), confidence
