"""add medication tracker module

Revision ID: 20260413_0012
Revises: 20260413_0011
Create Date: 2026-04-13 18:20:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0012"
down_revision: Union[str, None] = "20260413_0011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "medications",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("dosage", sa.String(length=100), nullable=False),
        sa.Column("frequency", sa.String(length=50), nullable=False),
        sa.Column("quantity_per_fill", sa.Integer(), nullable=False),
        sa.Column("days_supply", sa.Integer(), nullable=False),
        sa.Column("cost_per_fill_pkr", sa.Numeric(10, 2), nullable=True),
        sa.Column("pharmacy_name", sa.String(length=200), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "frequency IN ('once_daily', 'twice_daily', 'three_times_daily', 'weekly', 'as_needed', 'other')",
            name="ck_medications_frequency",
        ),
        sa.CheckConstraint("quantity_per_fill > 0", name="ck_medications_quantity_per_fill_positive"),
        sa.CheckConstraint("days_supply > 0", name="ck_medications_days_supply_positive"),
    )
    op.create_index("ix_medications_user_id", "medications", ["user_id"], unique=False)
    op.create_index("ix_medications_is_active", "medications", ["is_active"], unique=False)

    op.create_table(
        "medication_fills",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("medication_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("medications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("fill_date", sa.Date(), nullable=False),
        sa.Column("cost_pkr", sa.Numeric(10, 2), nullable=True),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("days_supply", sa.Integer(), nullable=False),
        sa.Column("next_refill_date", sa.Date(), nullable=False),
        sa.Column("pharmacy_name", sa.String(length=200), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("reminder_sent", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("quantity > 0", name="ck_medication_fills_quantity_positive"),
        sa.CheckConstraint("days_supply > 0", name="ck_medication_fills_days_supply_positive"),
    )
    op.create_index("ix_medication_fills_medication_id", "medication_fills", ["medication_id"], unique=False)
    op.create_index("ix_medication_fills_user_id", "medication_fills", ["user_id"], unique=False)
    op.create_index("ix_medication_fills_fill_date", "medication_fills", ["fill_date"], unique=False)
    op.create_index("ix_medication_fills_next_refill_date", "medication_fills", ["next_refill_date"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_medication_fills_next_refill_date", table_name="medication_fills")
    op.drop_index("ix_medication_fills_fill_date", table_name="medication_fills")
    op.drop_index("ix_medication_fills_user_id", table_name="medication_fills")
    op.drop_index("ix_medication_fills_medication_id", table_name="medication_fills")
    op.drop_table("medication_fills")

    op.drop_index("ix_medications_is_active", table_name="medications")
    op.drop_index("ix_medications_user_id", table_name="medications")
    op.drop_table("medications")
