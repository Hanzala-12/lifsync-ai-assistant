from __future__ import annotations

import re
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user_known_sender import UserKnownSender

KNOWN_SENDER_RULES: dict[str, str] = {
    "pitc.com.pk": "utility_bill",
    "lesco.gov.pk": "utility_bill",
    "iesco.com.pk": "utility_bill",
    "fesco.com.pk": "utility_bill",
    "gepco.com.pk": "utility_bill",
    "mepco.com.pk": "utility_bill",
    "hesco.gov.pk": "utility_bill",
    "pescobill.pk": "utility_bill",
    "k-electric.com": "utility_bill",
    "suigas.com.pk": "utility_bill",
    "ptcl.net.pk": "utility_bill",
    "nayatel.com": "utility_bill",
    "stormfiber.com": "utility_bill",
    "transworld-home.com": "utility_bill",
    "hbl.com": "legal_notice",
    "ubl.com.pk": "legal_notice",
    "mcb.com.pk": "legal_notice",
    "bankalfalah.com": "legal_notice",
    "meezanbank.com": "legal_notice",
    "shaukatkhanum.org.pk": "medical_report",
    "chughtailab.com": "medical_report",
    "agakhanhospital.org": "medical_report",
}


def extract_sender_domain(sender_value: str | None) -> str | None:
    if not sender_value:
        return None

    text = sender_value.strip().lower()
    if not text:
        return None

    match = re.search(r"[a-z0-9._%+\-]+@([a-z0-9.\-]+\.[a-z]{2,})", text)
    if match:
        return match.group(1)

    if "@" in text:
        parts = text.split("@", 1)
        domain = parts[1].strip().strip(" <>()")
        return domain or None

    return None


async def classify_email_by_sender(db: AsyncSession, user_id: UUID, sender_value: str | None) -> str | None:
    domain = extract_sender_domain(sender_value)
    if not domain:
        return None

    stmt = select(UserKnownSender).where(UserKnownSender.user_id == user_id, UserKnownSender.sender_domain == domain)
    result = await db.execute(stmt)
    custom = result.scalar_one_or_none()
    if custom:
        return custom.document_type

    for known_domain, document_type in KNOWN_SENDER_RULES.items():
        if domain == known_domain or domain.endswith(f".{known_domain}"):
            return document_type

    return None