-- AlterTable
ALTER TABLE "repositories" ADD COLUMN     "webhook_id" TEXT,
ADD COLUMN     "webhook_secret_hash" TEXT;
