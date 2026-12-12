CREATE TABLE "site_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "logo_key" TEXT,
    "slogan" TEXT NOT NULL DEFAULT '',
    "banners" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);
