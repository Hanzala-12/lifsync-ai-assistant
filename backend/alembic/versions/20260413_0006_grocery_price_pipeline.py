"""grocery price pipeline schema

Revision ID: 20260413_0018
Revises: 20260413_0017
Create Date: 2026-04-13 10:10:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0018"
down_revision: Union[str, None] = "20260413_0017"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "grocery_price_rates" in inspector.get_table_names():
        return

    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "grocery_price_rates",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("source_report_date", sa.Date(), nullable=False),
        sa.Column("province", sa.String(length=32), nullable=False),
        sa.Column("item_key", sa.String(length=64), nullable=False),
        sa.Column("item_name", sa.String(length=128), nullable=False),
        sa.Column("unit", sa.String(length=32), nullable=False),
        sa.Column("min_rate", sa.Numeric(10, 2), nullable=False),
        sa.Column("max_rate", sa.Numeric(10, 2), nullable=False),
        sa.Column("source_name", sa.String(length=120), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("city_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint(
            "source_report_date",
            "province",
            "item_key",
            name="uq_grocery_price_rates_report_province_item",
        ),
    )

    op.create_index("ix_grocery_price_rates_source_report_date", "grocery_price_rates", ["source_report_date"], unique=False)
    op.create_index("ix_grocery_price_rates_province", "grocery_price_rates", ["province"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "grocery_price_rates" not in inspector.get_table_names():
        return

    op.drop_index("ix_grocery_price_rates_province", table_name="grocery_price_rates")
    op.drop_index("ix_grocery_price_rates_source_report_date", table_name="grocery_price_rates")
    op.drop_table("grocery_price_rates")