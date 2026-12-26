"""Allow a separate, revocable assistant session per account."""

from alembic import op
import sqlalchemy as sa

revision = "31e07a2c4778"
down_revision = "dd7976395abf"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("sessions", sa.Column("mcp_scope", sa.String(), nullable=True))


def downgrade():
    op.execute("DELETE FROM sessions WHERE mcp_scope IS NOT NULL")
    op.drop_column("sessions", "mcp_scope")
