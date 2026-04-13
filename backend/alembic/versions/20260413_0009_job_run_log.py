"""add job run log table

Revision ID: 20260413_0009
Revises: 20260413_0008
Create Date: 2026-04-13 11:40:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0009"
down_revision: Union[str, None] = "20260413_0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "job_run_log",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("job_name", sa.String(length=120), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("ran_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_job_run_log_job_name", "job_run_log", ["job_name"], unique=False)
    op.create_index("ix_job_run_log_status", "job_run_log", ["status"], unique=False)
    op.create_index("ix_job_run_log_ran_at", "job_run_log", ["ran_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_job_run_log_ran_at", table_name="job_run_log")
    op.drop_index("ix_job_run_log_status", table_name="job_run_log")
    op.drop_index("ix_job_run_log_job_name", table_name="job_run_log")
    op.drop_table("job_run_log")