"""fuel prices pipeline schema

Revision ID: 20260414_0022
Revises: 20260414_0021
Create Date: 2026-04-14 11:30:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260414_0022"
down_revision: Union[str, None] = "20260414_0021"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "fuel_prices_current",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("revision_date", sa.Date(), nullable=False),
        sa.Column("petrol_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("diesel_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("source_name", sa.String(length=120), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_fuel_prices_current_revision_date", "fuel_prices_current", ["revision_date"], unique=False)

    op.create_table(
        "fuel_prices_history",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("revision_date", sa.Date(), nullable=False),
        sa.Column("petrol_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("diesel_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("source_name", sa.String(length=120), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("triggered_by", sa.String(length=32), nullable=False, server_default=sa.text("'manual'")),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("revision_date", name="uq_fuel_prices_history_revision_date"),
    )
    op.create_index("ix_fuel_prices_history_revision_date", "fuel_prices_history", ["revision_date"], unique=False)

    op.create_table(
        "fuel_fetch_logs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("triggered_by", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("source_name", sa.String(length=120), nullable=True),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("revision_date", sa.Date(), nullable=True),
        sa.Column("petrol_price", sa.Numeric(10, 2), nullable=True),
        sa.Column("diesel_price", sa.Numeric(10, 2), nullable=True),
        sa.Column("petrol_change", sa.Numeric(10, 2), nullable=True),
        sa.Column("diesel_change", sa.Numeric(10, 2), nullable=True),
        sa.Column("warning_text", sa.Text(), nullable=True),
        sa.Column("details_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("requires_confirmation", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_fuel_fetch_logs_triggered_by", "fuel_fetch_logs", ["triggered_by"], unique=False)
    op.create_index("ix_fuel_fetch_logs_status", "fuel_fetch_logs", ["status"], unique=False)
    op.create_index("ix_fuel_fetch_logs_created_at", "fuel_fetch_logs", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_fuel_fetch_logs_created_at", table_name="fuel_fetch_logs")
    op.drop_index("ix_fuel_fetch_logs_status", table_name="fuel_fetch_logs")
    op.drop_index("ix_fuel_fetch_logs_triggered_by", table_name="fuel_fetch_logs")
    op.drop_table("fuel_fetch_logs")

    op.drop_index("ix_fuel_prices_history_revision_date", table_name="fuel_prices_history")
    op.drop_table("fuel_prices_history")

    op.drop_index("ix_fuel_prices_current_revision_date", table_name="fuel_prices_current")
    op.drop_table("fuel_prices_current")
