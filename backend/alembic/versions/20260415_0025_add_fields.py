"""add vehicle fields

Revision ID: 20260415_0025
Revises: 20260414_0023
Create Date: 2026-04-15 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = "20260415_0025"
down_revision = "20260414_0023"
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.add_column("vehicles", sa.Column("monthly_budget_pkr", sa.Numeric(10, 2), nullable=True))
    op.add_column("vehicles", sa.Column("expected_mileage_kmpl", sa.Numeric(10, 2), nullable=True))
    op.add_column("vehicles", sa.Column("expected_distance_km", sa.Numeric(10, 2), nullable=True))

def downgrade() -> None:
    op.drop_column("vehicles", "expected_distance_km")
    op.drop_column("vehicles", "expected_mileage_kmpl")
    op.drop_column("vehicles", "monthly_budget_pkr")