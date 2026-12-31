-- Generated with EF Core 10.0.0. SqliteSchema owns the transaction and foreign-key mode.

ALTER TABLE "Components" ADD "DownloadQuality" INTEGER NULL;

ALTER TABLE "Books" ADD "DownloadQuality" INTEGER NULL;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20220219161122_DownloadQuality', '10.0.0');
