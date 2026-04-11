import io
import logging

import fitz
import pytesseract
from PIL import Image

logger = logging.getLogger(__name__)


class OCRService:
    @staticmethod
    def extract_text(file_bytes: bytes, content_type: str) -> str:
        try:
            if content_type == "application/pdf":
                return OCRService._extract_from_pdf(file_bytes)
            elif content_type.startswith("image/"):
                return OCRService._extract_from_image(file_bytes)
            else:
                raise ValueError("Unsupported file type")
        except Exception as e:
            logger.error(f"Failed to extract text: {e}")
            raise

    @staticmethod
    def _extract_from_pdf(file_bytes: bytes) -> str:
        text = ""
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        for page in doc:
            text += page.get_text() + "\n"
        doc.close()
        return text.strip()

    @staticmethod
    def _extract_from_image(file_bytes: bytes) -> str:
        image = Image.open(io.BytesIO(file_bytes))
        text = pytesseract.image_to_string(image)
        return text.strip()
