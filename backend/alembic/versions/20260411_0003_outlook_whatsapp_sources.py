"""outlook fields and source enum expansion

Revision ID: 20260411_0003
Revises: 20260411_0002
Create Date: 2026-04-11 19:30:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260411_0003"
down_revision: Union[str, None] = "20260411_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("outlook_access_token", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("outlook_refresh_token", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("outlook_connected_at", sa.DateTime(timezone=True), nullable=True))

    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_enum e
                JOIN pg_type t ON e.enumtypid = t.oid
                WHERE t.typname = 'document_source' AND e.enumlabel = 'gmail'
            ) THEN
                ALTER TYPE document_source ADD VALUE 'gmail';
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_enum e
                JOIN pg_type t ON e.enumtypid = t.oid
                WHERE t.typname = 'document_source' AND e.enumlabel = 'outlook'
            ) THEN
                ALTER TYPE document_source ADD VALUE 'outlook';
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_enum e
                JOIN pg_type t ON e.enumtypid = t.oid
                WHERE t.typname = 'document_source' AND e.enumlabel = 'whatsapp'
            ) THEN
                ALTER TYPE document_source ADD VALUE 'whatsapp';
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.drop_column("users", "outlook_connected_at")
    op.drop_column("users", "outlook_refresh_token")
    op.drop_column("users", "outlook_access_token")
    # PostgreSQL does not support dropping enum values directly.
