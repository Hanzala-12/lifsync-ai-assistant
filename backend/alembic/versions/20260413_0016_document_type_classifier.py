"""add document_type classification column

Revision ID: 20260413_0016
Revises: 20260413_0015
Create Date: 2026-04-13 20:05:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = "20260413_0016"
down_revision: Union[str, None] = "20260413_0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "documents",
        sa.Column("document_type", sa.String(length=40), nullable=False, server_default=sa.text("'general'")),
    )


def downgrade() -> None:
    op.drop_column("documents", "document_type")
