-- Generated with EF Core 10.0.0. SqliteSchema owns the transaction and foreign-key mode.

ALTER TABLE "Chapters" ADD "ParentChapterId" INTEGER NULL;

CREATE INDEX "IX_Chapters_ParentChapterId" ON "Chapters" ("ParentChapterId");

CREATE TABLE "ef_temp_ChapterInfos" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ChapterInfos" PRIMARY KEY AUTOINCREMENT,
    "BookId" INTEGER NULL,
    "BrandIntroDurationMs" INTEGER NOT NULL,
    "BrandOutroDurationMs" INTEGER NOT NULL,
    "ComponentId" INTEGER NULL,
    "IsAccurate" INTEGER NULL,
    "RuntimeLengthMs" INTEGER NOT NULL,
    CONSTRAINT "FK_ChapterInfos_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_ChapterInfos_Components_ComponentId" FOREIGN KEY ("ComponentId") REFERENCES "Components" ("Id") ON DELETE CASCADE
);

INSERT INTO "ef_temp_ChapterInfos" ("Id", "BookId", "BrandIntroDurationMs", "BrandOutroDurationMs", "ComponentId", "IsAccurate", "RuntimeLengthMs")
SELECT "Id", "BookId", "BrandIntroDurationMs", "BrandOutroDurationMs", "ComponentId", "IsAccurate", "RuntimeLengthMs"
FROM "ChapterInfos";

CREATE TABLE "ef_temp_Conversions" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Conversions" PRIMARY KEY AUTOINCREMENT,
    "AccountId" INTEGER NOT NULL,
    "AveTrackLengthMinutes" INTEGER NULL,
    "BookId" INTEGER NULL,
    "ChapterMarkAdjusting" INTEGER NULL,
    "ComponentId" INTEGER NULL,
    "ConvFormat" INTEGER NULL,
    "ConvMode" INTEGER NULL,
    "DestDirectory" TEXT NULL,
    "DownloadFileName" TEXT NULL,
    "LastUpdate" TEXT NOT NULL,
    "Mp4AAudio" INTEGER NULL,
    "NamedChapters" INTEGER NULL,
    "PreferEmbChapMarks" INTEGER NULL,
    "ReducedBitRate" INTEGER NULL,
    "Region" INTEGER NOT NULL,
    "ShortChapDurSeconds" INTEGER NULL,
    "State" INTEGER NOT NULL,
    "VariableBitRate" INTEGER NULL,
    "VeryShortChapDurSeconds" INTEGER NULL,
    CONSTRAINT "FK_Conversions_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_Conversions_Components_ComponentId" FOREIGN KEY ("ComponentId") REFERENCES "Components" ("Id") ON DELETE CASCADE
);

INSERT INTO "ef_temp_Conversions" ("Id", "AccountId", "AveTrackLengthMinutes", "BookId", "ChapterMarkAdjusting", "ComponentId", "ConvFormat", "ConvMode", "DestDirectory", "DownloadFileName", "LastUpdate", "Mp4AAudio", "NamedChapters", "PreferEmbChapMarks", "ReducedBitRate", "Region", "ShortChapDurSeconds", "State", "VariableBitRate", "VeryShortChapDurSeconds")
SELECT "Id", "AccountId", "AveTrackLengthMinutes", "BookId", "ChapterMarkAdjusting", "ComponentId", "ConvFormat", "ConvMode", "DestDirectory", "DownloadFileName", "LastUpdate", "Mp4AAudio", "NamedChapters", "PreferEmbChapMarks", "ReducedBitRate", "Region", "ShortChapDurSeconds", "State", "VariableBitRate", "VeryShortChapDurSeconds"
FROM "Conversions";

CREATE TABLE "ef_temp_Chapters" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Chapters" PRIMARY KEY AUTOINCREMENT,
    "ChapterInfoId" INTEGER NULL,
    "LengthMs" INTEGER NOT NULL,
    "ParentChapterId" INTEGER NULL,
    "StartOffsetMs" INTEGER NOT NULL,
    "Title" TEXT NULL,
    CONSTRAINT "FK_Chapters_ChapterInfos_ChapterInfoId" FOREIGN KEY ("ChapterInfoId") REFERENCES "ChapterInfos" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_Chapters_Chapters_ParentChapterId" FOREIGN KEY ("ParentChapterId") REFERENCES "Chapters" ("Id") ON DELETE CASCADE
);

INSERT INTO "ef_temp_Chapters" ("Id", "ChapterInfoId", "LengthMs", "ParentChapterId", "StartOffsetMs", "Title")
SELECT "Id", "ChapterInfoId", "LengthMs", "ParentChapterId", "StartOffsetMs", "Title"
FROM "Chapters";

DROP TABLE "ChapterInfos";

ALTER TABLE "ef_temp_ChapterInfos" RENAME TO "ChapterInfos";

DROP TABLE "Conversions";

ALTER TABLE "ef_temp_Conversions" RENAME TO "Conversions";

DROP TABLE "Chapters";

ALTER TABLE "ef_temp_Chapters" RENAME TO "Chapters";

CREATE UNIQUE INDEX "IX_ChapterInfos_BookId" ON "ChapterInfos" ("BookId");

CREATE UNIQUE INDEX "IX_ChapterInfos_ComponentId" ON "ChapterInfos" ("ComponentId");

CREATE UNIQUE INDEX "IX_Conversions_BookId" ON "Conversions" ("BookId");

CREATE UNIQUE INDEX "IX_Conversions_ComponentId" ON "Conversions" ("ComponentId");

CREATE INDEX "IX_Chapters_ChapterInfoId" ON "Chapters" ("ChapterInfoId");

CREATE INDEX "IX_Chapters_ParentChapterId" ON "Chapters" ("ParentChapterId");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20220122181409_ChapterTree', '10.0.0');
