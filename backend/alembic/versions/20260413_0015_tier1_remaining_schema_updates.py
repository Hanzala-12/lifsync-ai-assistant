"""tier1 remaining schema updates

Revision ID: 20260413_0015
Revises: 20260413_0014
Create Date: 2026-04-13 18:10:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0015"
down_revision: Union[str, None] = "20260413_0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.add_column("extracted_items", sa.Column("confidence", sa.Float(), nullable=False, server_default=sa.text("0.5")))
    op.add_column("extracted_items", sa.Column("source_text", sa.Text(), nullable=True))
    op.add_column("extracted_items", sa.Column("is_grounded", sa.Boolean(), nullable=True, server_default=sa.text("true")))
    op.add_column("extracted_items", sa.Column("grounding_reason", sa.Text(), nullable=True))
    op.add_column(
        "extracted_items",
        sa.Column("requires_confirmation", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("extracted_items", sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("extracted_items", sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_extracted_items_is_grounded", "extracted_items", ["is_grounded"], unique=False)
    op.create_index("ix_extracted_items_requires_confirmation", "extracted_items", ["requires_confirmation"], unique=False)

    op.add_column("documents", sa.Column("page_count", sa.Integer(), nullable=True))
    op.add_column("documents", sa.Column("token_estimate", sa.Integer(), nullable=True))
    op.add_column("documents", sa.Column("chunk_count", sa.Integer(), nullable=True))
    op.add_column("documents", sa.Column("ocr_confidence", sa.Float(), nullable=True))
    op.add_column("documents", sa.Column("ocr_quality", sa.String(length=16), nullable=True))

    op.add_column("utility_bills", sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("utility_bills", sa.Column("paid_amount_pkr", sa.Numeric(10, 2), nullable=True))

    notification_type = postgresql.ENUM(
        "system",
        "reminder",
        "utility_new_bill",
        "utility_overdue",
        "budget_alert",
        "medication_refill",
        name="notification_type",
        create_type=False,
    )
    notification_type.create(op.get_bind(), checkfirst=True)

    op.create_table(
        "notifications",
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
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("type", notification_type, nullable=False, server_default=sa.text("'system'")),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"], unique=False)
    op.create_index("ix_notifications_read_at", "notifications", ["read_at"], unique=False)
    op.create_index("ix_notifications_created_at", "notifications", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_notifications_created_at", table_name="notifications")
    op.drop_index("ix_notifications_read_at", table_name="notifications")
    op.drop_index("ix_notifications_user_id", table_name="notifications")
    op.drop_table("notifications")

    notification_type = postgresql.ENUM(
        "system",
        "reminder",
        "utility_new_bill",
        "utility_overdue",
        "budget_alert",
        "medication_refill",
        name="notification_type",
        create_type=False,
    )
    notification_type.drop(op.get_bind(), checkfirst=True)

    op.drop_column("utility_bills", "paid_amount_pkr")
    op.drop_column("utility_bills", "paid_at")

    op.drop_column("documents", "ocr_quality")
    op.drop_column("documents", "ocr_confidence")
    op.drop_column("documents", "chunk_count")
    op.drop_column("documents", "token_estimate")
    op.drop_column("documents", "page_count")

    op.drop_index("ix_extracted_items_requires_confirmation", table_name="extracted_items")
    op.drop_index("ix_extracted_items_is_grounded", table_name="extracted_items")
    op.drop_column("extracted_items", "completed_at")
    op.drop_column("extracted_items", "confirmed_at")
    op.drop_column("extracted_items", "requires_confirmation")
    op.drop_column("extracted_items", "grounding_reason")
    op.drop_column("extracted_items", "is_grounded")
    op.drop_column("extracted_items", "source_text")
    op.drop_column("extracted_items", "confidence")
