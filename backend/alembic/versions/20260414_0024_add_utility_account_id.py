"""Add utility_account_id to ExtractedItem

Revision ID: 0024_add_utility_account_id
Revises: 0023_expand_fuel_price_matrix
Create Date: 2026-04-14 12:00:00.000000

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "20260414_0024"
down_revision = "20260414_0023"
branch_labels = None
depends_on = None

def upgrade() -> None:
    # Add utility_account_id column
    op.add_column("extracted_items", sa.Column("utility_account_id", sa.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        "fk_extracted_items_utility_account_id",
        "extracted_items",
        "utility_accounts",
        ["utility_account_id"],
        ["id"],
        ondelete="SET NULL"
    )

    # Alter Enum 'item_type' to include 'utility_bill'
    # PostgreSQL specific enum alteration
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE item_type ADD VALUE IF NOT EXISTS 'utility_bill'")


def downgrade() -> None:
    op.drop_constraint("fk_extracted_items_utility_account_id", "extracted_items", type_="foreignkey")
    op.drop_column("extracted_items", "utility_account_id")
    # Removing enum value is not supported natively in postgresql, so leaving it.
