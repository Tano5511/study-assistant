import { hybridSearch, SearchOptions, SearchResult } from './hybrid-search';
import { rerankSearchResults } from './rerank';

// Tipos
export interface RetrieveOptions extends SearchOptions {
  useReranker?: boolean;     // default: true
  rerankTopK?: number;       // cuántos pasar al reranker (default: 20)
  finalTopK?: number;        // resultados finales (default: 8)
}

export interface RetrieveResult {
  chunks: SearchResult[];
  query: string;
  totalCandidates: number;
  reranked: boolean;
  latencyMs: number;
}

/**
 * Pipeline completo de retrieval:
 * 1. Hybrid search (vector + BM25) → top 50
 * 2. Reranker (cross-encoder) → reordenar top 20
 * 3. Devolver top 8 con citas listas
 */
export async function retrieve(options: RetrieveOptions): Promise<RetrieveResult> {
  const startTime = Date.now();
  const {
    notebookId,
    query,
    limit = 8,
    vectorLimit = 50,
    textLimit = 50,
    useReranker = true,
    rerankTopK = 20,
    finalTopK = 8,
    ...searchOpts
  } = options;

  // 1. Hybrid search
  const searchResults = await hybridSearch(
    {
      notebookId,
      query,
      limit: rerankTopK, // traer más para rerank
      vectorLimit,
      textLimit,
      ...searchOpts,
    }
  );

  let finalResults = searchResults;
  let reranked = false;

  // 2. Reranker (opcional)
  if (useReranker && searchResults.length > 0) {
    try {
      const rerankedResults = await rerankSearchResults(query, searchResults);
      finalResults = rerankedResults;
      reranked = true;
    } catch (error) {
      console.warn('Reranker falló, usando hybrid search:', error);
    }
  }

  // 3. Limitar a finalTopK
  finalResults = finalResults.slice(0, finalTopK);

  const latencyMs = Date.now() - startTime;

  return {
    chunks: finalResults,
    query,
    totalCandidates: searchResults.length,
    reranked,
    latencyMs,
  };
}

/**
 * Retrieval optimizado para chat (menos logs, más velocidad)
 */
export async function retrieveForChat(
  notebookId: string,
  query: string,
  options: Partial<RetrieveOptions> = {}
): Promise<SearchResult[]> {
  const result = await retrieve({
    notebookId,
    query,
    useReranker: true,
    finalTopK: 8,
    ...options,
  });
  return result.chunks;
}

/**
 * Retrieval para generar material de estudio (más contexto)
 */
export async function retrieveForStudyTool(
  notebookId: string,
  query: string,
  options: Partial<RetrieveOptions> = {}
): Promise<SearchResult[]> {
  const result = await retrieve({
    notebookId,
    query,
    useReranker: true,
    finalTopK: 15, // más contexto para generar flashcards, resúmenes, etc.
    ...options,
  });
  return result.chunks;
}

/**
 * Formatear chunks para inyección en prompt LLM
 */
export function formatChunksForPrompt(chunks: SearchResult[]): string {
  if (chunks.length === 0) return 'No se encontró información relevante en tus documentos.';

  return chunks
    .map((chunk, i) => {
      const docLabel = `doc_${i + 1}`;
      const pageInfo = chunk.pageNumber ? ` (p. ${chunk.pageNumber})` : '';
      const sectionInfo = chunk.sectionTitle ? ` [${chunk.sectionTitle}]` : '';
      return `[${docLabel}]${pageInfo}${sectionInfo}\n${chunk.content}`;
    })
    .join('\n\n---\n\n');
}

/**
 * Generar citas para respuesta del asistente
 */
export function generateCitations(chunks: SearchResult[]): Array<{
  id: string;
  docId: string;
  docName: string;
  page: number | null;
  snippet: string;
  score: number;
}> {
  return chunks.map((chunk, i) => ({
    id: `doc_${i + 1}`,
    docId: chunk.documentId,
    docName: chunk.documentName,
    page: chunk.pageNumber,
    snippet: chunk.content.slice(0, 200) + (chunk.content.length > 200 ? '...' : ''),
    score: chunk.combinedScore || chunk.vectorScore,
  }));
}