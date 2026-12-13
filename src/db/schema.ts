import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  bigint,
  jsonb,
  boolean,
  pgEnum,
  index,
  primaryKey,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Enums
export const documentStatusEnum = pgEnum('document_status', [
  'pending',
  'processing',
  'completed',
  'failed',
]);

export const chunkSourceTypeEnum = pgEnum('chunk_source_type', [
  'pdf',
  'docx',
  'txt',
  'md',
  'url',
  'youtube',
  'audio',
]);

export const messageRoleEnum = pgEnum('message_role', [
  'user',
  'assistant',
  'system',
  'tool',
]);

export const studyMaterialTypeEnum = pgEnum('study_material_type', [
  'flashcards',
  'summary',
  'quiz',
  'mindmap',
  'business_plan',
  'financial_calc',
  'legal_ref',
  'kpi_dashboard',
  'audio_script',
]);

export const audioStatusEnum = pgEnum('audio_status', [
  'pending',
  'processing',
  'completed',
  'failed',
]);

// Notebooks
export const notebooks = pgTable(
  'notebooks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    subject: varchar('subject', { length: 100 }),
    semester: varchar('semester', { length: 50 }),
    color: varchar('color', { length: 7 }).default('#3B82F6'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    nameIdx: index('idx_notebooks_name').on(table.name),
    subjectIdx: index('idx_notebooks_subject').on(table.subject),
  })
);

// Documents
export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notebookId: uuid('notebook_id')
      .notNull()
      .references(() => notebooks.id, { onDelete: 'cascade' }),
    filename: varchar('filename', { length: 500 }).notNull(),
    originalName: varchar('original_name', { length: 500 }).notNull(),
    sourceType: chunkSourceTypeEnum('source_type').notNull(),
    sourceUrl: text('source_url'),
    mimeType: varchar('mime_type', { length: 100 }),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    pageCount: integer('page_count'),
    status: documentStatusEnum('status').default('pending'),
    errorMessage: text('error_message'),
    metadata: jsonb('metadata').default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    notebookIdx: index('idx_documents_notebook').on(table.notebookId),
    statusIdx: index('idx_documents_status').on(table.status),
  })
);

// Chunks
export const chunks = pgTable(
  'chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    notebookId: uuid('notebook_id')
      .notNull()
      .references(() => notebooks.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    tokenCount: integer('token_count').notNull(),
    pageNumber: integer('page_number'),
    sectionTitle: varchar('section_title', { length: 500 }),
    position: integer('position').notNull(),
    metadata: jsonb('metadata').default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    documentIdx: index('idx_chunks_document').on(table.documentId),
    notebookIdx: index('idx_chunks_notebook').on(table.notebookId),
    positionIdx: index('idx_chunks_position').on(table.documentId, table.position),
  })
);

// Embeddings (vector + full-text search)
export const embeddings = pgTable(
  'embeddings',
  {
    chunkId: uuid('chunk_id')
      .primaryKey()
      .references(() => chunks.id, { onDelete: 'cascade' }),
    embedding: text('embedding'), // Almacenado como text, cast a vector en queries
    // content_tsv es generated column en SQL raw
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    // Índices vectoriales y FTS se crean en SQL raw (docker/init-db.sql)
  })
);

// Chats
export const chats = pgTable(
  'chats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notebookId: uuid('notebook_id')
      .notNull()
      .references(() => notebooks.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 500 }).default('Nueva conversación'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    notebookIdx: index('idx_chats_notebook').on(table.notebookId),
  })
);

// Messages
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chatId: uuid('chat_id')
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    role: messageRoleEnum('role').notNull(),
    content: text('content').notNull(),
    citations: jsonb('citations').default([]),
    metadata: jsonb('metadata').default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    chatIdx: index('idx_messages_chat').on(table.chatId),
  })
);

// Study Materials
export const studyMaterials = pgTable(
  'study_materials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notebookId: uuid('notebook_id')
      .notNull()
      .references(() => notebooks.id, { onDelete: 'cascade' }),
    chatId: uuid('chat_id').references(() => chats.id, { onDelete: 'set null' }),
    type: studyMaterialTypeEnum('type').notNull(),
    title: varchar('title', { length: 500 }).notNull(),
    content: jsonb('content').notNull(),
    sourceChunks: uuid('source_chunks').array().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    notebookIdx: index('idx_study_materials_notebook').on(table.notebookId),
    typeIdx: index('idx_study_materials_type').on(table.type),
  })
);

// Audio Generations
export const audioGenerations = pgTable(
  'audio_generations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notebookId: uuid('notebook_id')
      .notNull()
      .references(() => notebooks.id, { onDelete: 'cascade' }),
    studyMaterialId: uuid('study_material_id').references(
      () => studyMaterials.id,
      { onDelete: 'set null' }
    ),
    title: varchar('title', { length: 500 }).notNull(),
    script: text('script').notNull(),
    audioUrl: text('audio_url'),
    durationSeconds: integer('duration_seconds'),
    voiceConfig: jsonb('voice_config').default({}),
    status: audioStatusEnum('status').default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    notebookIdx: index('idx_audio_notebook').on(table.notebookId),
  })
);

// Type exports for use in app
export type Notebook = typeof notebooks.$inferSelect;
export type NewNotebook = typeof notebooks.$inferInsert;

export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;

export type Chunk = typeof chunks.$inferSelect;
export type NewChunk = typeof chunks.$inferInsert;

export type Embedding = typeof embeddings.$inferSelect;
export type NewEmbedding = typeof embeddings.$inferInsert;

export type Chat = typeof chats.$inferSelect;
export type NewChat = typeof chats.$inferInsert;

export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;

export type StudyMaterial = typeof studyMaterials.$inferSelect;
export type NewStudyMaterial = typeof studyMaterials.$inferInsert;

export type AudioGeneration = typeof audioGenerations.$inferSelect;
export type NewAudioGeneration = typeof audioGenerations.$inferInsert;