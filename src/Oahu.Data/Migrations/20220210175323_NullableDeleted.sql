-- Generated with EF Core 10.0.0. SqliteSchema owns the transaction and foreign-key mode.

ALTER TABLE "Books" ADD "Deleted" INTEGER NULL;

CREATE TABLE "ef_temp_Books" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Books" PRIMARY KEY AUTOINCREMENT,
    "AdultProduct" INTEGER NULL,
    "Asin" TEXT NULL,
    "AverageRating" REAL NULL,
    "BitRate" INTEGER NULL,
    "CoverImageFile" TEXT NULL,
    "CoverImageUrl" TEXT NULL,
    "Deleted" INTEGER NULL,
    "DeliveryType" INTEGER NULL,
    "FileCodec" INTEGER NULL,
    "FileSizeBytes" INTEGER NULL,
    "Language" TEXT NULL,
    "LicenseIv" TEXT NULL,
    "LicenseKey" TEXT NULL,
    "MerchandisingSummary" TEXT NULL,
    "PublisherName" TEXT NULL,
    "PublisherSummary" TEXT NULL,
    "PurchaseDate" TEXT NULL,
    "ReleaseDate" TEXT NULL,
    "RunTimeLengthSeconds" INTEGER NULL,
    "SampleRate" INTEGER NULL,
    "Sku" TEXT NULL,
    "SkuLite" TEXT NULL,
    "Subtitle" TEXT NULL,
    "Title" TEXT NULL,
    "Unabridged" INTEGER NULL
);

INSERT INTO "ef_temp_Books" ("Id", "AdultProduct", "Asin", "AverageRating", "BitRate", "CoverImageFile", "CoverImageUrl", "Deleted", "DeliveryType", "FileCodec", "FileSizeBytes", "Language", "LicenseIv", "LicenseKey", "MerchandisingSummary", "PublisherName", "PublisherSummary", "PurchaseDate", "ReleaseDate", "RunTimeLengthSeconds", "SampleRate", "Sku", "SkuLite", "Subtitle", "Title", "Unabridged")
SELECT "Id", "AdultProduct", "Asin", "AverageRating", "BitRate", "CoverImageFile", "CoverImageUrl", "Deleted", "DeliveryType", "FileCodec", "FileSizeBytes", "Language", "LicenseIv", "LicenseKey", "MerchandisingSummary", "PublisherName", "PublisherSummary", "PurchaseDate", "ReleaseDate", "RunTimeLengthSeconds", "SampleRate", "Sku", "SkuLite", "Subtitle", "Title", "Unabridged"
FROM "Books";

DROP TABLE "Books";

ALTER TABLE "ef_temp_Books" RENAME TO "Books";

CREATE UNIQUE INDEX "IX_Books_Asin" ON "Books" ("Asin");

CREATE INDEX "IX_Books_PurchaseDate" ON "Books" ("PurchaseDate");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20220210175323_NullableDeleted', '10.0.0');
