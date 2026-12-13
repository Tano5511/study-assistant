import { getDb, getSql } from '@/db';
import { chunks, embeddings, documents } from '@/db/schema';
import { eq, and, sql, desc, asc } from 'drizzle-orm';
import { generateEmbedding } from '@/lib/ingestion/embed';

// Tipos
export interface SearchOptions {
  notebookId: string;
  query: string;
  limit?: number;           // resultados finales (default: 10)
  vectorLimit?: number;     // candidatos vectoriales (default: 50)
  textLimit?: number;       // candidatos full-text (default: 50)
  minScore?: number;        // umbral similitud coseno (default: 0.3)
  filterDocIds?: string[];  // filtrar por documentos específicos
  includeMetadata?: boolean;
}

export interface SearchResult {
  chunkId: string;
  documentId: string;
  documentName: string;
  content: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  position: number;
  vectorScore: number;
  textScore: number;
  combinedScore: number;
  metadata: Record<string, any>;
}

export interface HybridSearchConfig {
  vectorWeight: number;  // 0-1 (default: 0.7)
  textWeight: number;    // 0-1 (default: 0.3)
  rrfK: number;          // Reciprocal Rank Fusion k (default: 60)
}

// Config por defecto
const DEFAULT_CONFIG: HybridSearchConfig = {
  vectorWeight: 0.7,
  textWeight: 0.3,
  rrfK: 60,
};

// Búsqueda vectorial (pgvector HNSW)
async function vectorSearch(
  sql: any,
  notebookId: string,
  queryEmbedding: number[],
  limit: number,
  filterDocIds?: string[]
): Promise<Array<{ chunkId: string; score: number }>> {
  const vectorStr = `[${queryEmbedding.join(',')}]`;

  let query = sql`
    SELECT e.chunk_id, 1 - (e.embedding <=> ${vectorStr}::vector) as score
    FROM embeddings e
    JOIN chunks c ON c.id = e.chunk_id
    WHERE c.notebook_id = ${notebookId}
  `;

  if (filterDocIds && filterDocIds.length > 0) {
    query = sql`${query} AND c.document_id = ANY(${filterDocIds})`;
  }

  query = sql`${query} ORDER BY score DESC LIMIT ${limit}`;

  const results = await query;
  return results.map((r: any) => ({
    chunkId: r.chunk_id,
    score: Number(r.score),
  }));
}

// Búsqueda full-text (PostgreSQL tsvector + BM25 via ts_rank_cd)
async function textSearch(
  sql: any,
  notebookId: string,
  query: string,
  limit: number,
  filterDocIds?: string[]
): Promise<Array<{ chunkId: string; score: number }>> {
  // Convertir query a tsquery (spanish)
  const tsQuery = query
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .map((w) => `${w}:*`)
    .join(' & ');

  if (!tsQuery) return [];

  let query_sql = sql`
    SELECT e.chunk_id,
           ts_rank_cd(e.content_tsv, to_tsquery('spanish', ${tsQuery}), 32) as score
    FROM embeddings e
    JOIN chunks c ON c.id = e.chunk_id
    WHERE c.notebook_id = ${notebookId}
      AND e.content_tsv @@ to_tsquery('spanish', ${tsQuery})
  `;

  if (filterDocIds && filterDocIds.length > 0) {
    query_sql = sql`${query_sql} AND c.document_id = ANY(${filterDocIds})`;
  }

  query_sql = sql`${query_sql} ORDER BY score DESC LIMIT ${limit}`;

  const results = await query_sql;
  return results.map((r: any) => ({
    chunkId: r.chunk_id,
    score: Number(r.score),
  }));
}

// Reciprocal Rank Fusion (RRF) para combinar rankings
function reciprocalRankFusion(
  vectorResults: Array<{ chunkId: string; score: number }>,
  textResults: Array<{ chunkId: string; score: number }>,
  config: HybridSearchConfig,
  limit: number
): Array<{ chunkId: string; combinedScore: number; vectorScore: number; textScore: number }> {
  const scores = new Map<string, { vectorScore: number; textScore: number; vectorRank: number; textRank: number }>();

  // Rank vectorial
  vectorResults.forEach((r, i) => {
    const existing = scores.get(r.chunkId) || { vectorScore: 0, textScore: 0, vectorRank: 0, textRank: 0 };
    existing.vectorScore = r.score;
    existing.vectorRank = i + 1;
    scores.set(r.chunkId, existing);
  });

  // Rank textual
  textResults.forEach((r, i) => {
    const existing = scores.get(r.chunkId) || { vectorScore: 0, textScore: 0, vectorRank: 0, textRank: 0 };
    existing.textScore = r.score;
    existing.textRank = i + 1;
    scores.set(r.chunkId, existing);
  });

  // Calcular RRF score
  const fused = Array.from(scores.entries()).map(([chunkId, s]) => {
    const vectorRRF = s.vectorRank > 0 ? 1 / (config.rrfK + s.vectorRank) : 0;
    const textRRF = s.textRank > 0 ? 1 / (config.rrfK + s.textRank) : 0;
    const combinedScore = config.vectorWeight * vectorRRF + config.textWeight * textRRF;
    return { chunkId, combinedScore, vectorScore: s.vectorScore, textScore: s.textScore };
  });

  // Ordenar por combinedScore desc
  fused.sort((a, b) => b.combinedScore - a.combinedScore);

  return fused.slice(0, limit);
}

// Obtener detalles completos de chunks
async function getChunkDetails(
  sql: any,
  chunkIds: string[],
  includeMetadata: boolean
): Promise<Map<string, SearchResult>> {
  if (chunkIds.length === 0) return new Map();

  const placeholders = chunkIds.map((_, i) => `$${i + 1}`).join(',');
  const query = sql`
    SELECT
      c.id as chunk_id,
      c.document_id,
      c.content,
      c.page_number,
      c.section_title,
      c.position,
      c.metadata as chunk_metadata,
      d.filename as document_name
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE c.id IN (${sql.raw(placeholders)})
  `;

  const results = await query(chunkIds);
  const map = new Map<string, SearchResult>();

  for (const r of results) {
    map.set(r.chunk_id, {
      chunkId: r.chunk_id,
      documentId: r.document_id,
      documentName: r.document_name,
      content: r.content,
      pageNumber: r.page_number,
      sectionTitle: r.section_title,
      position: r.position,
      vectorScore: 0, // se llena después
      textScore: 0,
      combinedScore: 0,
      metadata: includeMetadata ? r.chunk_metadata : {},
    });
  }

  return map;
}

// Búsqueda híbrida principal
export async function hybridSearch(
  options: SearchOptions,
  config: Partial<HybridSearchConfig> = {}
): Promise<SearchResult[]> {
  const {
    notebookId,
    query,
    limit = 10,
    vectorLimit = 50,
    textLimit = 50,
    minScore = 0.3,
    filterDocIds,
    includeMetadata = false,
  } = options;

  const finalConfig = { ...DEFAULT_CONFIG, ...config };
  const sql = getSql();

  // 1. Generar embedding de la query
  const { embedding: queryEmbedding } = await generateEmbedding(query);

  // 2. Búsquedas en paralelo
  const [vectorResults, textResults] = await Promise.all([
    vectorSearch(sql, notebookId, queryEmbedding, vectorLimit, filterDocIds),
    textSearch(sql, notebookId, query, textLimit, filterDocIds),
  ]);

  // 3. Fusionar con RRF
  const fused = reciprocalRankFusion(vectorResults, textResults, finalConfig, limit * 2); // traer más para rerank

  // 4. Filtrar por minScore (vectorScore como proxy)
  const filtered = fused.filter((f) => f.vectorScore >= minScore);

  // 5. Obtener detalles de chunks
  const chunkIds = filtered.map((f) => f.chunkId);
  const detailsMap = await getChunkDetails(sql, chunkIds, includeMetadata);

  // 6. Combinar y devolver
  return filtered
    .map((f) => {
      const detail = detailsMap.get(f.chunkId);
      if (!detail) return null;
      return {
        ...detail,
        vectorScore: f.vectorScore,
        textScore: f.textScore,
        combinedScore: f.combinedScore,
      };
    })
    .filter((r): r is SearchResult => r !== null)
    .slice(0, limit);
}

// Búsqueda simple solo vectorial (para cuando no hay FTS index)
export async function vectorOnlySearch(
  notebookId: string,
  query: string,
  limit = 10,
  filterDocIds?: string[]
): Promise<SearchResult[]> {
  const sql = getSql();
  const { embedding: queryEmbedding } = await generateEmbedding(query);
  const vectorStr = `[${queryEmbedding.join(',')}]`;

  let query_sql = sql`
    SELECT
      c.id as chunk_id,
      c.document_id,
      c.content,
      c.page_number,
      c.section_title,
      c.position,
      c.metadata as chunk_metadata,
      d.filename as document_name,
      1 - (e.embedding <=> ${vectorStr}::vector) as score
    FROM embeddings e
    JOIN chunks c ON c.id = e.chunk_id
    JOIN documents d ON d.id = c.document_id
    WHERE c.notebook_id = ${notebookId}
  `;

  if (filterDocIds && filterDocIds.length > 0) {
    query_sql = sql`${query_sql} AND c.document_id = ANY(${filterDocIds})`;
  }

  query_sql = sql`${query_sql} ORDER BY score DESC LIMIT ${limit}`;

  const results = await query_sql;
  return results.map((r: any) => ({
    chunkId: r.chunk_id,
    documentId: r.document_id,
    documentName: r.document_name,
    content: r.content,
    pageNumber: r.page_number,
    sectionTitle: r.section_title,
    position: r.position,
    vectorScore: Number(r.score),
    textScore: 0,
    combinedScore: Number(r.score),
    metadata: r.chunk_metadata || {},
  }));
}