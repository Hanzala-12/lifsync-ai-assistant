"""add processing_step to documents

Revision ID: 785653f295e0
Revises: 20260415_0025
Create Date: 2026-04-15 15:40:41.416224

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '785653f295e0'
down_revision: Union[str, None] = '20260415_0025'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('documents', sa.Column('processing_step', sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column('documents', 'processing_step')
