-- CreateTable
CREATE TABLE "repositories" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_repo_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path_with_namespace" TEXT NOT NULL,
    "web_url" TEXT NOT NULL,
    "default_branch" TEXT,
    "visibility" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repositories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_repositories" (
    "user_id" UUID NOT NULL,
    "repository_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_repositories_pkey" PRIMARY KEY ("user_id","repository_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "repositories_provider_provider_repo_id_key" ON "repositories"("provider", "provider_repo_id");

-- CreateIndex
CREATE INDEX "user_repositories_repository_id_idx" ON "user_repositories"("repository_id");

-- AddForeignKey
ALTER TABLE "user_repositories" ADD CONSTRAINT "user_repositories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_repositories" ADD CONSTRAINT "user_repositories_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
