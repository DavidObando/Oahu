-- Generated with EF Core 10.0.0. SqliteSchema owns the transaction and foreign-key mode.

CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" TEXT NOT NULL CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY,
    "ProductVersion" TEXT NOT NULL
);

CREATE TABLE "Accounts" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Accounts" PRIMARY KEY AUTOINCREMENT,
    "Alias" TEXT NULL,
    "AudibleId" TEXT NULL
);

CREATE TABLE "Authors" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Authors" PRIMARY KEY AUTOINCREMENT,
    "Asin" TEXT NULL,
    "Name" TEXT NULL
);

CREATE TABLE "Books" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Books" PRIMARY KEY AUTOINCREMENT,
    "Asin" TEXT NULL,
    "Title" TEXT NULL,
    "Subtitle" TEXT NULL,
    "PublisherName" TEXT NULL,
    "PublisherSummary" TEXT NULL,
    "MerchandisingSummary" TEXT NULL,
    "AverageRating" REAL NULL,
    "RunTimeLengthSeconds" INTEGER NULL,
    "FileSizeBytes" INTEGER NULL,
    "SampleRate" INTEGER NULL,
    "BitRate" INTEGER NULL,
    "FileCodec" INTEGER NULL,
    "DeliveryType" INTEGER NULL,
    "Unabridged" INTEGER NULL,
    "AdultProduct" INTEGER NULL,
    "PurchaseDate" TEXT NULL,
    "ReleaseDate" TEXT NULL,
    "Language" TEXT NULL,
    "CoverImageUrl" TEXT NULL,
    "CoverImageFile" TEXT NULL,
    "Sku" TEXT NULL,
    "SkuLite" TEXT NULL,
    "LicenseKey" TEXT NULL,
    "LicenseIv" TEXT NULL,
    "Removed" INTEGER NOT NULL
);

CREATE TABLE "Codecs" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Codecs" PRIMARY KEY AUTOINCREMENT,
    "Name" INTEGER NOT NULL
);

CREATE TABLE "Genres" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Genres" PRIMARY KEY AUTOINCREMENT,
    "ExternalId" INTEGER NOT NULL,
    "Name" TEXT NULL
);

CREATE TABLE "Ladders" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Ladders" PRIMARY KEY AUTOINCREMENT
);

CREATE TABLE "Narrators" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Narrators" PRIMARY KEY AUTOINCREMENT,
    "Asin" TEXT NULL,
    "Name" TEXT NULL
);

CREATE TABLE "PseudoAsins" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_PseudoAsins" PRIMARY KEY,
    "LatestId" INTEGER NOT NULL
);

CREATE TABLE "Series" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Series" PRIMARY KEY AUTOINCREMENT,
    "Asin" TEXT NULL,
    "Title" TEXT NULL,
    "Sku" TEXT NULL,
    "SkuLite" TEXT NULL
);

CREATE TABLE "AuthorBook" (
    "AuthorsId" INTEGER NOT NULL,
    "BooksId" INTEGER NOT NULL,
    CONSTRAINT "PK_AuthorBook" PRIMARY KEY ("AuthorsId", "BooksId"),
    CONSTRAINT "FK_AuthorBook_Authors_AuthorsId" FOREIGN KEY ("AuthorsId") REFERENCES "Authors" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_AuthorBook_Books_BooksId" FOREIGN KEY ("BooksId") REFERENCES "Books" ("Id") ON DELETE CASCADE
);

CREATE TABLE "Components" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Components" PRIMARY KEY AUTOINCREMENT,
    "Asin" TEXT NULL,
    "Title" TEXT NULL,
    "PartNumber" INTEGER NOT NULL,
    "RunTimeLengthSeconds" INTEGER NULL,
    "FileSizeBytes" INTEGER NULL,
    "SampleRate" INTEGER NULL,
    "BitRate" INTEGER NULL,
    "FileCodec" INTEGER NULL,
    "Sku" TEXT NULL,
    "SkuLite" TEXT NULL,
    "LicenseKey" TEXT NULL,
    "LicenseIv" TEXT NULL,
    "BookId" INTEGER NOT NULL,
    CONSTRAINT "FK_Components_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE CASCADE
);

CREATE TABLE "BookCodec" (
    "BooksId" INTEGER NOT NULL,
    "CodecsId" INTEGER NOT NULL,
    CONSTRAINT "PK_BookCodec" PRIMARY KEY ("BooksId", "CodecsId"),
    CONSTRAINT "FK_BookCodec_Books_BooksId" FOREIGN KEY ("BooksId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_BookCodec_Codecs_CodecsId" FOREIGN KEY ("CodecsId") REFERENCES "Codecs" ("Id") ON DELETE CASCADE
);

CREATE TABLE "BookGenre" (
    "BooksId" INTEGER NOT NULL,
    "GenresId" INTEGER NOT NULL,
    CONSTRAINT "PK_BookGenre" PRIMARY KEY ("BooksId", "GenresId"),
    CONSTRAINT "FK_BookGenre_Books_BooksId" FOREIGN KEY ("BooksId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_BookGenre_Genres_GenresId" FOREIGN KEY ("GenresId") REFERENCES "Genres" ("Id") ON DELETE CASCADE
);

CREATE TABLE "Rungs" (
    "OrderIdx" INTEGER NOT NULL,
    "GenreId" INTEGER NOT NULL,
    CONSTRAINT "PK_Rungs" PRIMARY KEY ("OrderIdx", "GenreId"),
    CONSTRAINT "FK_Rungs_Genres_GenreId" FOREIGN KEY ("GenreId") REFERENCES "Genres" ("Id") ON DELETE CASCADE
);

CREATE TABLE "BookLadder" (
    "BooksId" INTEGER NOT NULL,
    "LaddersId" INTEGER NOT NULL,
    CONSTRAINT "PK_BookLadder" PRIMARY KEY ("BooksId", "LaddersId"),
    CONSTRAINT "FK_BookLadder_Books_BooksId" FOREIGN KEY ("BooksId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_BookLadder_Ladders_LaddersId" FOREIGN KEY ("LaddersId") REFERENCES "Ladders" ("Id") ON DELETE CASCADE
);

CREATE TABLE "BookNarrator" (
    "BooksId" INTEGER NOT NULL,
    "NarratorsId" INTEGER NOT NULL,
    CONSTRAINT "PK_BookNarrator" PRIMARY KEY ("BooksId", "NarratorsId"),
    CONSTRAINT "FK_BookNarrator_Books_BooksId" FOREIGN KEY ("BooksId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_BookNarrator_Narrators_NarratorsId" FOREIGN KEY ("NarratorsId") REFERENCES "Narrators" ("Id") ON DELETE CASCADE
);

CREATE TABLE "SeriesBooks" (
    "SeriesId" INTEGER NOT NULL,
    "BookId" INTEGER NOT NULL,
    "BookNumber" INTEGER NOT NULL,
    "SubNumber" INTEGER NULL,
    CONSTRAINT "PK_SeriesBooks" PRIMARY KEY ("SeriesId", "BookId"),
    CONSTRAINT "FK_SeriesBooks_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_SeriesBooks_Series_SeriesId" FOREIGN KEY ("SeriesId") REFERENCES "Series" ("Id") ON DELETE CASCADE
);

CREATE TABLE "ChapterInfos" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ChapterInfos" PRIMARY KEY AUTOINCREMENT,
    "BrandIntroDurationMs" INTEGER NOT NULL,
    "BrandOutroDurationMs" INTEGER NOT NULL,
    "RuntimeLengthMs" INTEGER NOT NULL,
    "IsAccurate" INTEGER NULL,
    "BookId" INTEGER NULL,
    "ComponentId" INTEGER NULL,
    CONSTRAINT "FK_ChapterInfos_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE RESTRICT,
    CONSTRAINT "FK_ChapterInfos_Components_ComponentId" FOREIGN KEY ("ComponentId") REFERENCES "Components" ("Id") ON DELETE RESTRICT
);

CREATE TABLE "Conversions" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Conversions" PRIMARY KEY AUTOINCREMENT,
    "State" INTEGER NOT NULL,
    "LastUpdate" TEXT NOT NULL,
    "DownloadFileName" TEXT NULL,
    "DestDirectory" TEXT NULL,
    "ConvMode" INTEGER NULL,
    "ConvFormat" INTEGER NULL,
    "Mp4AAudio" INTEGER NULL,
    "AveTrackLengthMinutes" INTEGER NULL,
    "NamedChapters" INTEGER NULL,
    "ChapterMarkAdjusting" INTEGER NULL,
    "PreferEmbChapMarks" INTEGER NULL,
    "VariableBitRate" INTEGER NULL,
    "ReducedBitRate" INTEGER NULL,
    "ShortChapDurSeconds" INTEGER NULL,
    "VeryShortChapDurSeconds" INTEGER NULL,
    "AccountId" INTEGER NOT NULL,
    "Region" INTEGER NOT NULL,
    "BookId" INTEGER NULL,
    "ComponentId" INTEGER NULL,
    CONSTRAINT "FK_Conversions_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE RESTRICT,
    CONSTRAINT "FK_Conversions_Components_ComponentId" FOREIGN KEY ("ComponentId") REFERENCES "Components" ("Id") ON DELETE RESTRICT
);

CREATE TABLE "LadderRung" (
    "LaddersId" INTEGER NOT NULL,
    "RungsOrderIdx" INTEGER NOT NULL,
    "RungsGenreId" INTEGER NOT NULL,
    CONSTRAINT "PK_LadderRung" PRIMARY KEY ("LaddersId", "RungsOrderIdx", "RungsGenreId"),
    CONSTRAINT "FK_LadderRung_Ladders_LaddersId" FOREIGN KEY ("LaddersId") REFERENCES "Ladders" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_LadderRung_Rungs_RungsOrderIdx_RungsGenreId" FOREIGN KEY ("RungsOrderIdx", "RungsGenreId") REFERENCES "Rungs" ("OrderIdx", "GenreId") ON DELETE CASCADE
);

CREATE TABLE "Chapters" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Chapters" PRIMARY KEY AUTOINCREMENT,
    "LengthMs" INTEGER NOT NULL,
    "StartOffsetMs" INTEGER NOT NULL,
    "Title" TEXT NULL,
    "ChapterInfoId" INTEGER NOT NULL,
    CONSTRAINT "FK_Chapters_ChapterInfos_ChapterInfoId" FOREIGN KEY ("ChapterInfoId") REFERENCES "ChapterInfos" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_AuthorBook_BooksId" ON "AuthorBook" ("BooksId");

CREATE UNIQUE INDEX "IX_Authors_Asin" ON "Authors" ("Asin");

CREATE INDEX "IX_Authors_Name" ON "Authors" ("Name");

CREATE INDEX "IX_BookCodec_CodecsId" ON "BookCodec" ("CodecsId");

CREATE INDEX "IX_BookGenre_GenresId" ON "BookGenre" ("GenresId");

CREATE INDEX "IX_BookLadder_LaddersId" ON "BookLadder" ("LaddersId");

CREATE INDEX "IX_BookNarrator_NarratorsId" ON "BookNarrator" ("NarratorsId");

CREATE UNIQUE INDEX "IX_Books_Asin" ON "Books" ("Asin");

CREATE INDEX "IX_Books_PurchaseDate" ON "Books" ("PurchaseDate");

CREATE UNIQUE INDEX "IX_ChapterInfos_BookId" ON "ChapterInfos" ("BookId");

CREATE UNIQUE INDEX "IX_ChapterInfos_ComponentId" ON "ChapterInfos" ("ComponentId");

CREATE INDEX "IX_Chapters_ChapterInfoId" ON "Chapters" ("ChapterInfoId");

CREATE UNIQUE INDEX "IX_Components_Asin" ON "Components" ("Asin");

CREATE INDEX "IX_Components_BookId" ON "Components" ("BookId");

CREATE UNIQUE INDEX "IX_Conversions_BookId" ON "Conversions" ("BookId");

CREATE UNIQUE INDEX "IX_Conversions_ComponentId" ON "Conversions" ("ComponentId");

CREATE UNIQUE INDEX "IX_Genres_ExternalId" ON "Genres" ("ExternalId");

CREATE INDEX "IX_LadderRung_RungsOrderIdx_RungsGenreId" ON "LadderRung" ("RungsOrderIdx", "RungsGenreId");

CREATE UNIQUE INDEX "IX_Narrators_Asin" ON "Narrators" ("Asin");

CREATE INDEX "IX_Narrators_Name" ON "Narrators" ("Name");

CREATE INDEX "IX_Rungs_GenreId" ON "Rungs" ("GenreId");

CREATE UNIQUE INDEX "IX_Series_Asin" ON "Series" ("Asin");

CREATE INDEX "IX_SeriesBooks_BookId" ON "SeriesBooks" ("BookId");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20220107145340_InitialCreate', '10.0.0');
