DELETE FROM "document_embeddings";

ALTER TABLE "document_embeddings"
ALTER COLUMN "embedding" TYPE vector(3072);
