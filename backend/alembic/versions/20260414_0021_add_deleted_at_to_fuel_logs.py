"""Add deleted_at to fuel_logs

Revision ID: 20260414_0021
Revises: 20260414_0020
Create Date: 2026-04-14

"""
from alembic import op
import sqlalchemy as sa

revision = "20260414_0021"
down_revision = "20260414_0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "fuel_logs",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("fuel_logs", "deleted_at")
