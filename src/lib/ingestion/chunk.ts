import { Tiktoken } from 'tiktoken/lite';
import cl100k_base from 'tiktoken/encoders/cl100k_base.json';

// Tipos
export interface ChunkOptions {
  chunkSize?: number;      // tokens por chunk (default: 1000)
  chunkOverlap?: number;   // overlap en tokens (default: 200)
  minChunkSize?: number;   // mínimo tokens (default: 100)
}

export interface TextChunk {
  content: string;
  tokenCount: number;
  startChar: number;
  endChar: number;
}

export interface DocumentChunk extends TextChunk {
  pageNumber?: number;
  sectionTitle?: string;
  position: number;
}

// Encoder singleton (lazy)
let encoder: Tiktoken | null = null;
function getEncoder(): Tiktoken {
  if (!encoder) {
    encoder = new Tiktoken(
      cl100k_base.bpe_ranks,
      cl100k_base.special_tokens,
      cl100k_base.pat_str
    );
  }
  return encoder;
}

// Contar tokens
export function countTokens(text: string): number {
  return getEncoder().encode(text).length;
}

// Dividir texto en chunks con overlap (semantic-aware)
export function chunkText(
  text: string,
  options: ChunkOptions = {}
): TextChunk[] {
  const {
    chunkSize = 1000,
    chunkOverlap = 200,
    minChunkSize = 100,
  } = options;

  const enc = getEncoder();
  const tokens = enc.encode(text);

  if (tokens.length <= chunkSize) {
    return [{
      content: text,
      tokenCount: tokens.length,
      startChar: 0,
      endChar: text.length,
    }];
  }

  const chunks: TextChunk[] = [];
  let startToken = 0;
  let position = 0;

  while (startToken < tokens.length) {
    const endToken = Math.min(startToken + chunkSize, tokens.length);
    const chunkTokens = tokens.slice(startToken, endToken);
    const chunkText = enc.decode(chunkTokens);

    // Buscar buen punto de corte (párrafo, oración) cerca del final
    let actualEndToken = endToken;
    if (endToken < tokens.length) {
      // Buscar hacia atrás últimos 100 tokens por separadores
      const searchStart = Math.max(startToken, endToken - 100);
      const searchTokens = tokens.slice(searchStart, endToken);
      const searchText = enc.decode(searchTokens);

      // Prioridad: párrafo > oración > palabra
      const paraIdx = searchText.lastIndexOf('\n\n');
      const sentIdx = Math.max(
        searchText.lastIndexOf('. '),
        searchText.lastIndexOf('! '),
        searchText.lastIndexOf('? ')
      );
      const wordIdx = searchText.lastIndexOf(' ');

      let cutIdx = -1;
      if (paraIdx > 0) cutIdx = paraIdx + 2;
      else if (sentIdx > 0) cutIdx = sentIdx + 2;
      else if (wordIdx > 0) cutIdx = wordIdx + 1;

      if (cutIdx > 0) {
        const cutTokens = enc.encode(searchText.slice(0, cutIdx));
        actualEndToken = searchStart + cutTokens.length;
      }
    }

    const finalChunkTokens = tokens.slice(startToken, actualEndToken);
    const finalChunkText = enc.decode(finalChunkTokens);

    // Calcular posiciones en chars aproximadas
    const startChar = enc.decode(tokens.slice(0, startToken)).length;
    const endChar = startChar + finalChunkText.length;

    if (finalChunkTokens.length >= minChunkSize) {
      chunks.push({
        content: finalChunkText,
        tokenCount: finalChunkTokens.length,
        startChar,
        endChar,
      });
      position++;
    }

    // Avanzar con overlap
    startToken = actualEndToken - chunkOverlap;
    if (startToken >= tokens.length) break;
    if (startToken < 0) startToken = 0;
  }

  return chunks;
}

// Chunking por páginas (para PDFs con páginas detectadas)
export function chunkByPages(
  pages: { pageNumber: number; text: string }[],
  options: ChunkOptions = {}
): DocumentChunk[] {
  const allChunks: DocumentChunk[] = [];
  let globalPosition = 0;

  for (const page of pages) {
    if (!page.text.trim()) continue;

    const pageChunks = chunkText(page.text, options);
    pageChunks.forEach((chunk, i) => {
      allChunks.push({
        ...chunk,
        pageNumber: page.pageNumber,
        position: globalPosition++,
      });
    });
  }

  return allChunks;
}

// Chunking con detección de headers (Markdown/estructurado)
export function chunkWithHeaders(
  text: string,
  options: ChunkOptions = {}
): DocumentChunk[] {
  // Detectar headers tipo markdown (##, ###)
  const headerRegex = /^(#{1,4})\s+(.+)$/gm;
  const headers: { level: number; title: string; index: number }[] = [];
  let match;

  while ((match = headerRegex.exec(text)) !== null) {
    headers.push({
      level: match[1].length,
      title: match[2].trim(),
      index: match.index,
    });
  }

  if (headers.length === 0) {
    // Sin headers, chunking normal
    return chunkText(text, options).map((c, i) => ({ ...c, position: i }));
  }

  // Dividir por secciones
  const sections: { title: string; content: string; start: number; end: number }[] = [];
  for (let i = 0; i < headers.length; i++) {
    const start = headers[i].index;
    const end = i + 1 < headers.length ? headers[i + 1].index : text.length;
    const sectionText = text.slice(start, end).trim();
    if (sectionText) {
      sections.push({
        title: headers[i].title,
        content: sectionText,
        start,
        end,
      });
    }
  }

  // Chunkear cada sección
  const allChunks: DocumentChunk[] = [];
  let position = 0;

  for (const section of sections) {
    const sectionChunks = chunkText(section.content, options);
    sectionChunks.forEach((chunk) => {
      allChunks.push({
        ...chunk,
        sectionTitle: section.title,
        position: position++,
      });
    });
  }

  return allChunks;
}

// Combinado: páginas + headers
export function chunkDocument(
  parsedDoc: { text: string; pages?: { pageNumber: number; text: string }[] },
  options: ChunkOptions = {}
): DocumentChunk[] {
  // Si hay páginas, usar chunkByPages con headers dentro
  if (parsedDoc.pages && parsedDoc.pages.length > 1) {
    const allChunks: DocumentChunk[] = [];
    let position = 0;

    for (const page of parsedDoc.pages) {
      if (!page.text.trim()) continue;
      const pageChunks = chunkWithHeaders(page.text, options);
      pageChunks.forEach((chunk) => {
        allChunks.push({
          ...chunk,
          pageNumber: page.pageNumber,
          position: position++,
        });
      });
    }
    return allChunks;
  }

  // Sino, chunking con headers sobre texto completo
  return chunkWithHeaders(parsedDoc.text, options).map((c, i) => ({ ...c, position: i }));
}