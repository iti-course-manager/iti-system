CREATE TABLE "collection_documents" (
	"collection" text NOT NULL,
	"key" text NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "collection_documents_collection_key_uidx" ON "collection_documents" USING btree ("collection","key");--> statement-breakpoint
CREATE INDEX "collection_documents_collection_idx" ON "collection_documents" USING btree ("collection");