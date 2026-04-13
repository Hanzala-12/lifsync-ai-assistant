import logging
import os
import re
from collections import Counter

from dotenv import load_dotenv

logger = logging.getLogger(__name__)

WHATSAPP_LINE_PATTERN = re.compile(r"\[(\d{2}/\d{2}/\d{4}), (\d{2}:\d{2}:\d{2})\] ([^:]+): (.+)")


class WhatsAppService:
    @staticmethod
    def parse_whatsapp_export(file_text: str) -> list[dict[str, str]]:
        messages: list[dict[str, str]] = []
        for line in file_text.splitlines():
            match = WHATSAPP_LINE_PATTERN.match(line.strip())
            if not match:
                continue

            date_str, time_str, sender, message = match.groups()
            normalized_msg = message.strip()
            lowered = normalized_msg.lower()
            if not normalized_msg:
                continue
            if "<media omitted>" in lowered or "media omitted" in lowered:
                continue

            messages.append(
                {
                    "timestamp": f"{date_str} {time_str}",
                    "sender": sender.strip(),
                    "message": normalized_msg,
                    "date": date_str,
                }
            )

        return messages

    @staticmethod
    def most_frequent_contact(messages: list[dict[str, str]]) -> str:
        if not messages:
            return "Chat"

        non_user_labels = {"you", "me"}
        sender_counts = Counter(
            msg["sender"]
            for msg in messages
            if msg["sender"].strip().lower() not in non_user_labels
        )

        if sender_counts:
            return sender_counts.most_common(1)[0][0]

        fallback_counts = Counter(msg["sender"] for msg in messages)
        return fallback_counts.most_common(1)[0][0] if fallback_counts else "Chat"

    @staticmethod
    def build_combined_text(messages: list[dict[str, str]]) -> str:
        return "\n".join(f"From {msg['sender']} on {msg['date']}: {msg['message']}" for msg in messages)

    @staticmethod
    async def send_whatsapp(phone_number: str, message: str) -> bool:
        """Stub for future WhatsApp delivery integration."""
        load_dotenv()
        token = os.getenv("WHATSAPP_TOKEN", "").strip()
        phone_id = os.getenv("WHATSAPP_PHONE_ID", "").strip()

        if not token or not phone_id:
            logger.warning("WhatsApp delivery skipped because WHATSAPP_TOKEN/WHATSAPP_PHONE_ID are not configured")
            return False

        logger.info(
            "WhatsApp stub called for phone=%s using phone_id=%s; integration endpoint is not wired yet",
            phone_number,
            phone_id,
        )
        return True
