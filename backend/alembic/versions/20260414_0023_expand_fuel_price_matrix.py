"""expand fuel price matrix

Revision ID: 20260414_0023
Revises: 20260414_0022
Create Date: 2026-04-14 15:05:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260414_0023"
down_revision: Union[str, None] = "20260414_0022"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column("fuel_prices_current", "diesel_price", new_column_name="diesel_hsd_price")
    op.alter_column("fuel_prices_history", "diesel_price", new_column_name="diesel_hsd_price")
    op.alter_column("fuel_fetch_logs", "diesel_price", new_column_name="diesel_hsd_price")
    op.alter_column("fuel_fetch_logs", "diesel_change", new_column_name="diesel_hsd_change")

    op.add_column("fuel_prices_current", sa.Column("diesel_lsd_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_current", sa.Column("kerosene_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_current", sa.Column("lpg_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_current", sa.Column("cng_region_1_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_current", sa.Column("cng_region_2_price", sa.Numeric(10, 2), nullable=True))

    op.add_column("fuel_prices_history", sa.Column("diesel_lsd_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_history", sa.Column("kerosene_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_history", sa.Column("lpg_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_history", sa.Column("cng_region_1_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_prices_history", sa.Column("cng_region_2_price", sa.Numeric(10, 2), nullable=True))

    op.add_column("fuel_fetch_logs", sa.Column("diesel_lsd_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("kerosene_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("lpg_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("cng_region_1_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("cng_region_2_price", sa.Numeric(10, 2), nullable=True))

    op.add_column("fuel_fetch_logs", sa.Column("diesel_lsd_change", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("kerosene_change", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("lpg_change", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("cng_region_1_change", sa.Numeric(10, 2), nullable=True))
    op.add_column("fuel_fetch_logs", sa.Column("cng_region_2_change", sa.Numeric(10, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("fuel_fetch_logs", "cng_region_2_change")
    op.drop_column("fuel_fetch_logs", "cng_region_1_change")
    op.drop_column("fuel_fetch_logs", "lpg_change")
    op.drop_column("fuel_fetch_logs", "kerosene_change")
    op.drop_column("fuel_fetch_logs", "diesel_lsd_change")

    op.drop_column("fuel_fetch_logs", "cng_region_2_price")
    op.drop_column("fuel_fetch_logs", "cng_region_1_price")
    op.drop_column("fuel_fetch_logs", "lpg_price")
    op.drop_column("fuel_fetch_logs", "kerosene_price")
    op.drop_column("fuel_fetch_logs", "diesel_lsd_price")

    op.drop_column("fuel_prices_history", "cng_region_2_price")
    op.drop_column("fuel_prices_history", "cng_region_1_price")
    op.drop_column("fuel_prices_history", "lpg_price")
    op.drop_column("fuel_prices_history", "kerosene_price")
    op.drop_column("fuel_prices_history", "diesel_lsd_price")

    op.drop_column("fuel_prices_current", "cng_region_2_price")
    op.drop_column("fuel_prices_current", "cng_region_1_price")
    op.drop_column("fuel_prices_current", "lpg_price")
    op.drop_column("fuel_prices_current", "kerosene_price")
    op.drop_column("fuel_prices_current", "diesel_lsd_price")

    op.alter_column("fuel_fetch_logs", "diesel_hsd_change", new_column_name="diesel_change")
    op.alter_column("fuel_fetch_logs", "diesel_hsd_price", new_column_name="diesel_price")
    op.alter_column("fuel_prices_history", "diesel_hsd_price", new_column_name="diesel_price")
    op.alter_column("fuel_prices_current", "diesel_hsd_price", new_column_name="diesel_price")
