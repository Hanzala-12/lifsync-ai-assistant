"""normalize document extraction status values

Revision ID: 20260413_0014
Revises: 20260413_0013
Create Date: 2026-04-13 13:50:00
"""

from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "20260413_0014"
down_revision: Union[str, None] = "20260413_0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("UPDATE documents SET extraction_status = 'success' WHERE extraction_status = 'succeeded'")


def downgrade() -> None:
    op.execute("UPDATE documents SET extraction_status = 'succeeded' WHERE extraction_status = 'success'")
