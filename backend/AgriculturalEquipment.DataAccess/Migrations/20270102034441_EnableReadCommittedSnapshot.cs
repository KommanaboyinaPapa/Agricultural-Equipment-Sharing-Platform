using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgriculturalEquipment.DataAccess.Migrations
{
    /// <inheritdoc />
    public partial class EnableReadCommittedSnapshot : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            if (ActiveProvider == "Microsoft.EntityFrameworkCore.SqlServer")
            {
                migrationBuilder.Sql(
                    """
                    IF EXISTS (
                        SELECT 1
                        FROM sys.databases
                        WHERE database_id = DB_ID()
                          AND is_read_committed_snapshot_on = 0
                    )
                    BEGIN
                        ALTER DATABASE CURRENT SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;
                    END;
                    """,
                    suppressTransaction: true);
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            if (ActiveProvider == "Microsoft.EntityFrameworkCore.SqlServer")
            {
                migrationBuilder.Sql(
                    """
                    IF EXISTS (
                        SELECT 1
                        FROM sys.databases
                        WHERE database_id = DB_ID()
                          AND is_read_committed_snapshot_on = 1
                    )
                    BEGIN
                        ALTER DATABASE CURRENT SET READ_COMMITTED_SNAPSHOT OFF WITH ROLLBACK IMMEDIATE;
                    END;
                    """,
                    suppressTransaction: true);
            }
        }
    }
}
