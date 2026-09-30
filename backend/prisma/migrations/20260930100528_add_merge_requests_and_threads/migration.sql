-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('pending', 'in_progress', 'completed', 'failed');

-- CreateTable
CREATE TABLE "merge_requests" (
    "id" UUID NOT NULL,
    "repository_id" UUID NOT NULL,
    "iid" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "web_url" TEXT,
    "author_username" TEXT,
    "source_branch" TEXT,
    "target_branch" TEXT,
    "state" TEXT,
    "review_status" "review_status" NOT NULL DEFAULT 'pending',
    "head_sha" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merge_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merge_request_threads" (
    "id" UUID NOT NULL,
    "merge_request_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "file_path" TEXT,
    "line_number" INTEGER,
    "description" TEXT NOT NULL,
    "suggestion" TEXT,
    "provider_thread_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merge_request_threads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merge_requests_repository_id_iid_key" ON "merge_requests"("repository_id", "iid");

-- CreateIndex
CREATE INDEX "merge_request_threads_merge_request_id_idx" ON "merge_request_threads"("merge_request_id");

-- AddForeignKey
ALTER TABLE "merge_requests" ADD CONSTRAINT "merge_requests_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merge_request_threads" ADD CONSTRAINT "merge_request_threads_merge_request_id_fkey" FOREIGN KEY ("merge_request_id") REFERENCES "merge_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
