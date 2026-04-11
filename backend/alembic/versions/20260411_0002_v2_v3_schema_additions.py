"""v2 v3 schema additions

Revision ID: 20260411_0002
Revises: 20260411_0001
Create Date: 2026-04-11 12:00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "20260411_0002"
down_revision: Union[str, None] = "20260411_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    sent_via_channel = sa.Enum("gmail", "outlook", name="sent_via_channel")

    op.add_column(
        "extracted_items",
        sa.Column("context_priority", sa.String(length=16), nullable=False, server_default=sa.text("'medium'")),
    )
    op.add_column("extracted_items", sa.Column("priority_reason", sa.String(length=100), nullable=True))
    op.add_column(
        "extracted_items",
        sa.Column("final_urgency", sa.String(length=16), nullable=False, server_default=sa.text("'low'")),
    )
    op.add_column(
        "extracted_items",
        sa.Column("is_duplicate", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("extracted_items", sa.Column("duplicate_of", postgresql.UUID(as_uuid=True), nullable=True))

    op.create_foreign_key(
        "fk_extracted_items_duplicate_of_extracted_items",
        "extracted_items",
        "extracted_items",
        ["duplicate_of"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "ck_extracted_items_context_priority",
        "extracted_items",
        "context_priority IN ('critical', 'high', 'medium', 'low')",
    )
    op.create_check_constraint(
        "ck_extracted_items_final_urgency",
        "extracted_items",
        "final_urgency IN ('overdue', 'high', 'medium', 'low')",
    )

    op.create_table(
        "sent_replies",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "extracted_item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("extracted_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("to_email", sa.String(length=255), nullable=False),
        sa.Column("subject", sa.String(length=255), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("sent_via", sent_via_channel, nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("draft_shown_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_sent_replies_user_id", "sent_replies", ["user_id"], unique=False)
    op.create_index("ix_sent_replies_extracted_item_id", "sent_replies", ["extracted_item_id"], unique=False)

    op.create_table(
        "monthly_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("total_amount", sa.Numeric(12, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("report_data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("ai_summary", sa.Text(), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("month BETWEEN 1 AND 12", name="ck_monthly_reports_month_range"),
        sa.UniqueConstraint("user_id", "month", "year", name="uq_monthly_reports_user_month_year"),
    )
    op.create_index("ix_monthly_reports_user_id", "monthly_reports", ["user_id"], unique=False)

    op.create_table(
        "push_subscriptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.Text(), nullable=False),
        sa.Column("auth", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_push_subscriptions_user_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")

    op.drop_index("ix_monthly_reports_user_id", table_name="monthly_reports")
    op.drop_table("monthly_reports")

    op.drop_index("ix_sent_replies_extracted_item_id", table_name="sent_replies")
    op.drop_index("ix_sent_replies_user_id", table_name="sent_replies")
    op.drop_table("sent_replies")

    op.drop_constraint("ck_extracted_items_final_urgency", "extracted_items", type_="check")
    op.drop_constraint("ck_extracted_items_context_priority", "extracted_items", type_="check")
    op.drop_constraint(
        "fk_extracted_items_duplicate_of_extracted_items",
        "extracted_items",
        type_="foreignkey",
    )

    op.drop_column("extracted_items", "duplicate_of")
    op.drop_column("extracted_items", "is_duplicate")
    op.drop_column("extracted_items", "final_urgency")
    op.drop_column("extracted_items", "priority_reason")
    op.drop_column("extracted_items", "context_priority")

    sa.Enum(name="sent_via_channel").drop(op.get_bind(), checkfirst=True)
