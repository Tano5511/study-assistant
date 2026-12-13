import { getDb } from '@/db';
import { documents, chunks, embeddings } from '@/db/schema';
import { parseDocument, ParsedDocument } from './parse';
import { chunkDocument, DocumentChunk } from './chunk';
import { generateEmbeddings, vectorToPgVector } from './embed';
import { eq, and } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';

// Tipos
export interface IngestionOptions {
  notebookId: string;
  documentId: string;
  filename: string;
  originalName: string;
  sourceType: 'pdf' | 'docx' | 'txt' | 'md' | 'url' | 'youtube' | 'audio';
  sourceUrl?: string;
  mimeType: string;
  buffer: Buffer;
  metadata?: Record<string, any>;
}

export interface IngestionResult {
  success: boolean;
  documentId: string;
  chunksCreated: number;
  embeddingsCreated: number;
  error?: string;
}

// Pipeline principal
export async function ingestDocument(options: IngestionOptions): Promise<IngestionResult> {
  const db = getDb();
  const {
    notebookId,
    documentId,
    filename,
    originalName,
    sourceType,
    sourceUrl,
    mimeType,
    buffer,
    metadata = {},
  } = options;

  try {
    // 1. Actualizar estado: processing
    await db
      .update(documents)
      .set({ status: 'processing', metadata, updatedAt: new Date() })
      .where(eq(documents.id, documentId));

    // 2. Parsear documento
    let parsed: ParsedDocument;
    try {
      parsed = await parseDocument(buffer, mimeType, { url: sourceUrl });
    } catch (parseError) {
      await markDocumentFailed(db, documentId, `Parse error: ${parseError}`);
      return { success: false, documentId, chunksCreated: 0, embeddingsCreated: 0, error: String(parseError) };
    }

    // 3. Chunking
    const docChunks = chunkDocument(parsed);
    if (docChunks.length === 0) {
      await markDocumentFailed(db, documentId, 'No se pudo extraer texto del documento');
      return { success: false, documentId, chunksCreated: 0, embeddingsCreated: 0, error: 'Empty document' };
    }

    // 4. Generar embeddings en batches
    const batchSize = 50;
    const allEmbeddings: number[][] = [];
    const chunkTexts = docChunks.map((c) => c.content);

    for (let i = 0; i < chunkTexts.length; i += batchSize) {
      const batch = chunkTexts.slice(i, i + batchSize);
      const { embeddings: batchEmbeddings } = await generateEmbeddings(batch);
      allEmbeddings.push(...batchEmbeddings);
    }

    // 5. Insertar chunks y embeddings en transacción
    await db.transaction(async (tx) => {
      // Insertar chunks
      const chunkValues = docChunks.map((chunk, idx) => ({
        id: uuidv4(),
        documentId,
        notebookId,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
        pageNumber: chunk.pageNumber,
        sectionTitle: chunk.sectionTitle,
        position: chunk.position,
        metadata: {
          startChar: chunk.startChar,
          endChar: chunk.endChar,
        },
      }));

      const insertedChunks = await tx
        .insert(chunks)
        .values(chunkValues)
        .returning({ id: chunks.id });

      // Insertar embeddings
      const embeddingValues = insertedChunks.map((chunk, idx) => ({
        chunkId: chunk.id,
        embedding: vectorToPgVector(allEmbeddings[idx]),
      }));

      await tx.insert(embeddings).values(embeddingValues);
    });

    // 6. Actualizar documento: completed
    await db
      .update(documents)
      .set({
        status: 'completed',
        pageCount: parsed.metadata.pageCount,
        metadata: { ...metadata, ...parsed.metadata },
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));

    return {
      success: true,
      documentId,
      chunksCreated: docChunks.length,
      embeddingsCreated: allEmbeddings.length,
    };
  } catch (error) {
    await markDocumentFailed(db, documentId, `Ingestion error: ${error}`);
    return {
      success: false,
      documentId,
      chunksCreated: 0,
      embeddingsCreated: 0,
      error: String(error),
    };
  }
}

// Helper: marcar documento como fallido
async function markDocumentFailed(db: any, documentId: string, errorMessage: string) {
  await db
    .update(documents)
    .set({
      status: 'failed',
      errorMessage,
      updatedAt: new Date(),
    })
    .where(eq(documents.id, documentId));
}

// Crear documento en BD (llamar antes de ingestDocument)
export async function createDocumentRecord(
  notebookId: string,
  filename: string,
  originalName: string,
  sourceType: IngestionOptions['sourceType'],
  mimeType: string,
  sizeBytes: number,
  sourceUrl?: string,
  metadata?: Record<string, any>
) {
  const db = getDb();
  const [doc] = await db
    .insert(documents)
    .values({
      notebookId,
      filename,
      originalName,
      sourceType,
      sourceUrl,
      mimeType,
      sizeBytes,
      status: 'pending',
      metadata: metadata || {},
    })
    .returning({ id: documents.id });

  return doc.id;
}

// Eliminar documento y sus chunks/embeddings
export async function deleteDocument(documentId: string) {
  const db = getDb();
  // Chunks y embeddings se borran en cascada por FK
  await db.delete(documents).where(eq(documents.id, documentId));
}

// Obtener progreso de ingesta
export async function getIngestionStatus(documentId: string) {
  const db = getDb();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  return doc;
}

// Re-intentar documento fallido
export async function retryIngestion(documentId: string, buffer: Buffer) {
  const db = getDb();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);

  if (!doc) throw new Error('Documento no encontrado');

  return ingestDocument({
    notebookId: doc.notebookId,
    documentId: doc.id,
    filename: doc.filename,
    originalName: doc.originalName,
    sourceType: doc.sourceType,
    sourceUrl: doc.sourceUrl || undefined,
    mimeType: doc.mimeType || 'application/octet-stream',
    buffer,
    metadata: doc.metadata,
  });
}