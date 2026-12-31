-- Generated with EF Core 10.0.0. SqliteSchema owns the transaction and foreign-key mode.

ALTER TABLE "SeriesBooks" ADD "Sequence" TEXT NULL;

ALTER TABLE "SeriesBooks" ADD "Sort" INTEGER NULL;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20220119172449_SeriesSeq', '10.0.0');
