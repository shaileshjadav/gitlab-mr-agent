-- CreateEnum
CREATE TYPE "indexing_status" AS ENUM ('not_indexed', 'queued', 'indexing', 'indexed', 'failed');

-- AlterTable
ALTER TABLE "repositories" ADD COLUMN     "indexing_status" "indexing_status" NOT NULL DEFAULT 'not_indexed';
