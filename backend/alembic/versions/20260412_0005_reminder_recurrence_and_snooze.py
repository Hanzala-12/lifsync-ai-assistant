"""add reminder recurrence and snooze fields

Revision ID: 20260412_0005
Revises: 20260411_0004
Create Date: 2026-04-12 10:00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260412_0005"
down_revision: Union[str, None] = "20260411_0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


recurrence_enum = sa.Enum(
    "daily",
    "weekly",
    "monthly",
    name="reminder_recurrence_pattern",
)


def upgrade() -> None:
    bind = op.get_bind()
    recurrence_enum.create(bind, checkfirst=True)

    op.add_column(
        "reminders",
        sa.Column("is_recurring", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "reminders",
        sa.Column("recurrence_pattern", recurrence_enum, nullable=True),
    )
    op.add_column(
        "reminders",
        sa.Column("recurrence_interval", sa.Integer(), nullable=False, server_default=sa.text("1")),
    )
    op.add_column(
        "reminders",
        sa.Column("snoozed_until", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "reminders",
        sa.Column("last_notified_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("reminders", "last_notified_at")
    op.drop_column("reminders", "snoozed_until")
    op.drop_column("reminders", "recurrence_interval")
    op.drop_column("reminders", "recurrence_pattern")
    op.drop_column("reminders", "is_recurring")

    bind = op.get_bind()
    recurrence_enum.drop(bind, checkfirst=True)
