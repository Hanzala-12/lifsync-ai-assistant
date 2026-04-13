"""add fuel log tracker module

Revision ID: 20260413_0011
Revises: 20260413_0010
Create Date: 2026-04-13 18:00:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0011"
down_revision: Union[str, None] = "20260413_0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "vehicles",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("fuel_type", sa.String(length=20), nullable=False),
        sa.Column("license_plate", sa.String(length=20), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "fuel_type IN ('petrol', 'diesel', 'cng', 'electric')",
            name="ck_vehicles_fuel_type",
        ),
    )
    op.create_index("ix_vehicles_user_id", "vehicles", ["user_id"], unique=False)
    op.create_index("ix_vehicles_is_active", "vehicles", ["is_active"], unique=False)

    op.create_table(
        "fuel_logs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("vehicle_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("litres", sa.Numeric(8, 2), nullable=False),
        sa.Column("amount_pkr", sa.Numeric(10, 2), nullable=False),
        sa.Column("odometer_km", sa.Numeric(10, 1), nullable=True),
        sa.Column("price_per_litre", sa.Numeric(8, 2), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("litres > 0", name="ck_fuel_logs_litres_positive"),
        sa.CheckConstraint("amount_pkr >= 0", name="ck_fuel_logs_amount_non_negative"),
    )
    op.create_index("ix_fuel_logs_vehicle_id", "fuel_logs", ["vehicle_id"], unique=False)
    op.create_index("ix_fuel_logs_user_id", "fuel_logs", ["user_id"], unique=False)
    op.create_index("ix_fuel_logs_log_date", "fuel_logs", ["log_date"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_fuel_logs_log_date", table_name="fuel_logs")
    op.drop_index("ix_fuel_logs_user_id", table_name="fuel_logs")
    op.drop_index("ix_fuel_logs_vehicle_id", table_name="fuel_logs")
    op.drop_table("fuel_logs")

    op.drop_index("ix_vehicles_is_active", table_name="vehicles")
    op.drop_index("ix_vehicles_user_id", table_name="vehicles")
    op.drop_table("vehicles")
