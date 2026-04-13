"""tier2 ai depth upgrades

Revision ID: 20260413_0017
Revises: 20260413_0016
Create Date: 2026-04-13 22:30:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0017"
down_revision: Union[str, None] = "20260413_0016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.add_column("users", sa.Column("anomaly_explanation", sa.Text(), nullable=True))

    op.add_column("documents", sa.Column("file_hash", sa.String(length=64), nullable=True))
    op.create_index("ix_documents_file_hash", "documents", ["file_hash"], unique=False)
    op.create_unique_constraint("uq_documents_user_file_hash", "documents", ["user_id", "file_hash"])

    op.create_table(
        "user_ai_context",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("context_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("user_id", name="uq_user_ai_context_user_id"),
    )
    op.create_index("ix_user_ai_context_user_id", "user_ai_context", ["user_id"], unique=False)

    op.create_table(
        "extraction_corrections",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "extracted_item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("extracted_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("field_name", sa.String(length=64), nullable=False),
        sa.Column("old_value", sa.Text(), nullable=True),
        sa.Column("new_value", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_extraction_corrections_user_id", "extraction_corrections", ["user_id"], unique=False)
    op.create_index("ix_extraction_corrections_extracted_item_id", "extraction_corrections", ["extracted_item_id"], unique=False)
    op.create_index("ix_extraction_corrections_document_id", "extraction_corrections", ["document_id"], unique=False)
    op.create_index("ix_extraction_corrections_created_at", "extraction_corrections", ["created_at"], unique=False)

    op.create_table(
        "user_known_senders",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_domain", sa.String(length=255), nullable=False),
        sa.Column("document_type", sa.String(length=40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("user_id", "sender_domain", name="uq_user_known_sender_domain"),
    )
    op.create_index("ix_user_known_senders_user_id", "user_known_senders", ["user_id"], unique=False)

    op.create_table(
        "extraction_golden_set",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("source_text", sa.Text(), nullable=False),
        sa.Column("expected_items", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_extraction_golden_set_is_active", "extraction_golden_set", ["is_active"], unique=False)
    op.create_index("ix_extraction_golden_set_created_at", "extraction_golden_set", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_extraction_golden_set_created_at", table_name="extraction_golden_set")
    op.drop_index("ix_extraction_golden_set_is_active", table_name="extraction_golden_set")
    op.drop_table("extraction_golden_set")

    op.drop_index("ix_user_known_senders_user_id", table_name="user_known_senders")
    op.drop_table("user_known_senders")

    op.drop_index("ix_extraction_corrections_created_at", table_name="extraction_corrections")
    op.drop_index("ix_extraction_corrections_document_id", table_name="extraction_corrections")
    op.drop_index("ix_extraction_corrections_extracted_item_id", table_name="extraction_corrections")
    op.drop_index("ix_extraction_corrections_user_id", table_name="extraction_corrections")
    op.drop_table("extraction_corrections")

    op.drop_index("ix_user_ai_context_user_id", table_name="user_ai_context")
    op.drop_table("user_ai_context")

    op.drop_constraint("uq_documents_user_file_hash", "documents", type_="unique")
    op.drop_index("ix_documents_file_hash", table_name="documents")
    op.drop_column("documents", "file_hash")

    op.drop_column("users", "anomaly_explanation")
