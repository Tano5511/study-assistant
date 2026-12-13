import { openai } from '@ai-sdk/openai';
import { embed, embedMany } from 'ai';

// Configuración desde env
const USE_OLLAMA = !!process.env.OLLAMA_BASE_URL;
const OLLAMA_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const OLLAMA_EMBED_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const OPENAI_EMBED_MODEL = process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';

// Tipos
export interface EmbeddingResult {
  embedding: number[];
  tokens: number;
}

export interface BatchEmbeddingResult {
  embeddings: number[][];
  tokens: number[];
}

// Generar embedding único (OpenAI)
async function embedOpenAI(text: string): Promise<EmbeddingResult> {
  const { embedding, usage } = await embed({
    model: openai.embedding(OPENAI_EMBED_MODEL),
    value: text,
  });
  return {
    embedding,
    tokens: usage?.tokens || 0,
  };
}

// Generar embedding único (Ollama)
async function embedOllama(text: string): Promise<EmbeddingResult> {
  const response = await fetch(`${OLLAMA_URL}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_EMBED_MODEL,
      prompt: text,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Ollama embedding error: ${error}`);
  }

  const data = await response.json();
  return {
    embedding: data.embedding,
    tokens: 0, // Ollama no devuelve token count
  };
}

// Batch embeddings (OpenAI)
async function embedManyOpenAI(texts: string[]): Promise<BatchEmbeddingResult> {
  const { embeddings, usage } = await embedMany({
    model: openai.embedding(OPENAI_EMBED_MODEL),
    values: texts,
  });
  return {
    embeddings,
    tokens: usage?.tokens ? [usage.tokens / texts.length] : texts.map(() => 0),
  };
}

// Batch embeddings (Ollama - secuencial por simplicidad)
async function embedManyOllama(texts: string[]): Promise<BatchEmbeddingResult> {
  const embeddings: number[][] = [];
  const tokens: number[] = [];

  for (const text of texts) {
    const result = await embedOllama(text);
    embeddings.push(result.embedding);
    tokens.push(result.tokens);
  }

  return { embeddings, tokens };
}

// API pública
export async function generateEmbedding(text: string): Promise<EmbeddingResult> {
  if (USE_OLLAMA) {
    return embedOllama(text);
  }
  return embedOpenAI(text);
}

export async function generateEmbeddings(texts: string[]): Promise<BatchEmbeddingResult> {
  if (USE_OLLAMA) {
    return embedManyOllama(texts);
  }
  return embedManyOpenAI(texts);
}

// Utilidad: normalizar vector (para cosine similarity)
export function normalizeVector(vec: number[]): number[] {
  const magnitude = Math.sqrt(vec.reduce((sum, val) => sum + val * val, 0));
  if (magnitude === 0) return vec;
  return vec.map((val) => val / magnitude);
}

// Utilidad: cosine similarity
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB)) || 0;
}

// Utilidad: convertir array a string para pgvector
export function vectorToPgVector(vec: number[]): string {
  return `[${vec.join(',')}]`;
}

// Utilidad: parsear pgvector string a array
export function pgVectorToArray(str: string): number[] {
  return str.slice(1, -1).split(',').map(Number);
}