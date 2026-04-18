"""merge branching migrations

Revision ID: 965d7cf58800
Revises: 20260414_0025, 2560ce4b15bd
Create Date: 2026-04-18 10:58:21.858026

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '965d7cf58800'
down_revision: Union[str, None] = ('20260414_0025', '2560ce4b15bd')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
