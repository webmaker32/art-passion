-- CreateEnum
CREATE TYPE "CraftIdeaStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "CraftIdea" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "sections" JSONB NOT NULL,
    "status" "CraftIdeaStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "coverPublicId" TEXT,
    "coverUrl" TEXT,
    "coverAlt" TEXT NOT NULL DEFAULT '',
    "ageRange" TEXT,
    "timeNeeded" TEXT,
    "materials" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "CraftIdea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CraftIdeaProduct" (
    "ideaId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "CraftIdeaProduct_pkey" PRIMARY KEY ("ideaId","productId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CraftIdea_slug_key" ON "CraftIdea"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "CraftIdea_coverPublicId_key" ON "CraftIdea"("coverPublicId");

-- CreateIndex
CREATE INDEX "CraftIdea_status_publishedAt_idx" ON "CraftIdea"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "CraftIdeaProduct_productId_idx" ON "CraftIdeaProduct"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "CraftIdeaProduct_ideaId_position_key" ON "CraftIdeaProduct"("ideaId", "position");

-- AddForeignKey
ALTER TABLE "CraftIdeaProduct" ADD CONSTRAINT "CraftIdeaProduct_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "CraftIdea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CraftIdeaProduct" ADD CONSTRAINT "CraftIdeaProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

