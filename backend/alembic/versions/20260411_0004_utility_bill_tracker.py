"""utility bill tracker schema

Revision ID: 20260411_0004
Revises: 20260411_0003
Create Date: 2026-04-11 21:10:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260411_0004"
down_revision: Union[str, None] = "20260411_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "utility_accounts",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category", sa.String(length=20), nullable=False),
        sa.Column("provider_id", sa.String(length=30), nullable=False),
        sa.Column("reference_number", sa.String(length=60), nullable=False),
        sa.Column("nickname", sa.String(length=100), nullable=True),
        sa.Column("property_label", sa.String(length=100), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("budget_limit", sa.Numeric(10, 2), nullable=True),
        sa.Column("split_count", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("user_id", "provider_id", "reference_number", name="uq_utility_accounts_user_provider_ref"),
        sa.CheckConstraint("category IN ('Electricity', 'Gas', 'Internet', 'Water')", name="ck_utility_accounts_category"),
        sa.CheckConstraint("split_count >= 1 AND split_count <= 20", name="ck_utility_accounts_split_count"),
    )
    op.create_index("ix_utility_accounts_user_id", "utility_accounts", ["user_id"], unique=False)
    op.create_index("ix_utility_accounts_category", "utility_accounts", ["category"], unique=False)
    op.create_index("ix_utility_accounts_provider_id", "utility_accounts", ["provider_id"], unique=False)

    op.create_table(
        "utility_bills",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "utility_account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("utility_accounts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("billing_month", sa.String(length=20), nullable=False),
        sa.Column("billing_month_key", sa.String(length=7), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=True),
        sa.Column("payable_amount", sa.Numeric(10, 2), nullable=True),
        sa.Column("after_due_amount", sa.Numeric(10, 2), nullable=True),
        sa.Column("units_consumed", sa.Integer(), nullable=True),
        sa.Column("bill_status", sa.String(length=20), nullable=False, server_default=sa.text("'new'")),
        sa.Column("raw_data", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("notification_sent", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "extracted_item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("extracted_items.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("utility_account_id", "billing_month_key", name="uq_utility_bills_account_month_key"),
        sa.CheckConstraint("bill_status IN ('new', 'seen', 'paid', 'overdue')", name="ck_utility_bills_status"),
    )
    op.create_index("ix_utility_bills_user_id", "utility_bills", ["user_id"], unique=False)
    op.create_index("ix_utility_bills_account_id", "utility_bills", ["utility_account_id"], unique=False)
    op.create_index("ix_utility_bills_billing_month_key", "utility_bills", ["billing_month_key"], unique=False)
    op.create_index("ix_utility_bills_due_date", "utility_bills", ["due_date"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_utility_bills_due_date", table_name="utility_bills")
    op.drop_index("ix_utility_bills_billing_month_key", table_name="utility_bills")
    op.drop_index("ix_utility_bills_account_id", table_name="utility_bills")
    op.drop_index("ix_utility_bills_user_id", table_name="utility_bills")
    op.drop_table("utility_bills")

    op.drop_index("ix_utility_accounts_provider_id", table_name="utility_accounts")
    op.drop_index("ix_utility_accounts_category", table_name="utility_accounts")
    op.drop_index("ix_utility_accounts_user_id", table_name="utility_accounts")
    op.drop_table("utility_accounts")
