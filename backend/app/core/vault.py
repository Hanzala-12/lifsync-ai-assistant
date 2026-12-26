"""Vault protection: encrypted document text, hidden until the vault is unlocked."""

import base64
import hashlib
import os

from cryptography.fernet import Fernet
from sqlalchemy import event, or_, select
from sqlalchemy.orm import ORMExecuteState, Session, with_loader_criteria

from app.models.document import Document
from app.models.extracted_item import ExtractedItem

_PREFIX = "vault:v1:"


def _fernet() -> Fernet:
    # Tied to SECRET_KEY: changing SECRET_KEY makes existing vaulted text unreadable.
    digest = hashlib.sha256(f"vault:{os.environ['SECRET_KEY']}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_text(text: str) -> str:
    if text.startswith(_PREFIX):
        return text
    return _PREFIX + _fernet().encrypt(text.encode()).decode()


def decrypt_text(text: str) -> str:
    if not text.startswith(_PREFIX):
        return text
    return _fernet().decrypt(text[len(_PREFIX):].encode()).decode()


@event.listens_for(Session, "do_orm_execute")
def _hide_vaulted_items(state: ORMExecuteState) -> None:
    """Items from vaulted documents never appear in lists, search, AI context or reminders."""
    if not state.is_select or state.is_column_load or state.execution_options.get("include_vaulted"):
        return
    documents = Document.__table__
    vaulted_ids = select(documents.c.id).where(documents.c.is_vaulted.is_(True))
    state.statement = state.statement.options(
        with_loader_criteria(
            ExtractedItem,
            or_(ExtractedItem.document_id.is_(None), ExtractedItem.document_id.not_in(vaulted_ids)),
            include_aliases=True,
        )
    )
