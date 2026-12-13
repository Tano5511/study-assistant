import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { notebooks } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { validateInput, searchSchema } from '@/lib/utils/validators';
import { retrieve } from '@/lib/retrieval';

// POST /api/search - Búsqueda híbrida + rerank
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const input = validateInput(searchSchema, body);

    const db = getDb();

    // Verificar notebook
    const [notebook] = await db
      .select({ id: notebooks.id })
      .from(notebooks)
      .where(eq(notebooks.id, input.notebookId))
      .limit(1);

    if (!notebook) {
      return NextResponse.json(
        { success: false, error: 'Notebook no encontrado' },
        { status: 404 }
      );
    }

    // Ejecutar retrieval
    const result = await retrieve({
      notebookId: input.notebookId,
      query: input.query,
      limit: input.limit || 10,
      vectorLimit: input.vectorLimit || 50,
      textLimit: input.textLimit || 50,
      minScore: input.minScore || 0.3,
      filterDocIds: input.filterDocIds,
      useReranker: input.useReranker !== false,
    });

    // Formatear respuesta para UI
    const formattedChunks = result.chunks.map((chunk, i) => ({
      id: chunk.chunkId,
      citationId: `doc_${i + 1}`,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      content: chunk.content,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      score: chunk.combinedScore || chunk.vectorScore,
      vectorScore: chunk.vectorScore,
      textScore: chunk.textScore,
    }));

    return NextResponse.json({
      success: true,
      data: {
        chunks: formattedChunks,
        query: result.query,
        totalCandidates: result.totalCandidates,
        reranked: result.reranked,
        latencyMs: result.latencyMs,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}