"""settings preferences and utility bill anomaly explanation

Revision ID: 20260414_0020
Revises: 20260413_0019
Create Date: 2026-04-14 01:45:00
"""

from alembic import op
import sqlalchemy as sa


revision = "20260414_0020"
down_revision = "20260413_0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("notification_channels", sa.Text(), nullable=False, server_default="in_app,web_push"),
    )
    op.add_column("users", sa.Column("whatsapp_number", sa.String(length=32), nullable=True))
    op.add_column("utility_bills", sa.Column("anomaly_explanation", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("utility_bills", "anomaly_explanation")
    op.drop_column("users", "whatsapp_number")
    op.drop_column("users", "notification_channels")
