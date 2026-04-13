"""add extraction status and ai response log

Revision ID: 20260413_0013
Revises: 20260413_0012
Create Date: 2026-04-13 13:30:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0013"
down_revision: Union[str, None] = "20260413_0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.add_column(
        "documents",
        sa.Column("extraction_status", sa.String(length=20), nullable=False, server_default=sa.text("'pending'")),
    )
    op.add_column("documents", sa.Column("extraction_error", sa.Text(), nullable=True))
    op.create_index("ix_documents_extraction_status", "documents", ["extraction_status"], unique=False)

    op.execute(
        """
        UPDATE documents
        SET extraction_status = CASE
            WHEN ai_processed IS TRUE THEN 'success'
            ELSE 'pending'
        END
        """
    )

    op.create_table(
        "ai_response_log",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("model_used", sa.String(length=120), nullable=False),
        sa.Column("prompt_hash", sa.String(length=64), nullable=False),
        sa.Column("raw_response", sa.Text(), nullable=False),
        sa.Column("parsed_successfully", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("tokens_used", sa.Integer(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_ai_response_log_document_id", "ai_response_log", ["document_id"], unique=False)
    op.create_index("ix_ai_response_log_user_id", "ai_response_log", ["user_id"], unique=False)
    op.create_index("ix_ai_response_log_prompt_hash", "ai_response_log", ["prompt_hash"], unique=False)
    op.create_index("ix_ai_response_log_created_at", "ai_response_log", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_ai_response_log_created_at", table_name="ai_response_log")
    op.drop_index("ix_ai_response_log_prompt_hash", table_name="ai_response_log")
    op.drop_index("ix_ai_response_log_user_id", table_name="ai_response_log")
    op.drop_index("ix_ai_response_log_document_id", table_name="ai_response_log")
    op.drop_table("ai_response_log")

    op.drop_index("ix_documents_extraction_status", table_name="documents")
    op.drop_column("documents", "extraction_error")
    op.drop_column("documents", "extraction_status")
