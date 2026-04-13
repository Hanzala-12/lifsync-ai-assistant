"""add token blocklist for jwt revocation

Revision ID: 20260413_0007
Revises: 20260413_0006
Create Date: 2026-04-13 11:00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260413_0007"
down_revision: Union[str, None] = "20260413_0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "token_blocklist",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_token_blocklist_user_id", "token_blocklist", ["user_id"], unique=False)
    op.create_index("ix_token_blocklist_expires_at", "token_blocklist", ["expires_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_token_blocklist_expires_at", table_name="token_blocklist")
    op.drop_index("ix_token_blocklist_user_id", table_name="token_blocklist")
    op.drop_table("token_blocklist")