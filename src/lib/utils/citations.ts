// Utilidades para manejo de citas en UI

export interface CitationData {
  id: string;           // "doc_1", "doc_2"...
  docId: string;        // UUID del documento
  docName: string;      // nombre archivo
  page: number | null;  // número de página
  snippet: string;      // preview 200 chars
  score: number;        // relevancia
  chunkId: string;      // UUID del chunk
}

export interface CitationMap {
  [citationId: string]: CitationData;
}

/**
 * Convertir array de citas del LLM a mapa buscable
 */
export function buildCitationMap(citations: CitationData[]): CitationMap {
  const map: CitationMap = {};
  for (const c of citations) {
    map[c.id] = c;
  }
  return map;
}

/**
 * Extraer IDs de cita de texto [doc_1], [doc_2, doc_3], etc.
 */
export function extractCitationIds(text: string): string[] {
  const matches = text.match(/\[doc_(\d+)\]/g);
  if (!matches) return [];
  return [...new Set(matches.map((m) => m.slice(1, -1)))]; // unique
}

/**
 * Reemplazar [doc_N] en texto por componentes de cita clickeables
 * Retorna array de segmentos: { type: 'text'|'citation', content: string, citationId?: string }
 */
export function parseTextWithCitations(text: string, citationMap: CitationMap): Array<{
  type: 'text' | 'citation';
  content: string;
  citationId?: string;
  citationData?: CitationData;
}> {
  const segments: Array<{
    type: 'text' | 'citation';
    content: string;
    citationId?: string;
    citationData?: CitationData;
  }> = [];

  let lastIndex = 0;
  const regex = /\[doc_(\d+)\]/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // Texto antes de la cita
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: text.slice(lastIndex, match.index),
      });
    }

    // La cita
    const citationId = `doc_${match[1]}`;
    segments.push({
      type: 'citation',
      content: citationId,
      citationId,
      citationData: citationMap[citationId],
    });

    lastIndex = regex.lastIndex;
  }

  // Texto restante
  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      content: text.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Formatear cita para tooltip/popover
 */
export function formatCitationTooltip(citation: CitationData): string {
  const parts = [];
  parts.push(`📄 ${citation.docName}`);
  if (citation.page) parts.push(`p. ${citation.page}`);
  parts.push(`Relevancia: ${Math.round(citation.score * 100)}%`);
  parts.push(`"${citation.snippet}"`);
  return parts.join(' • ');
}

/**
 * Generar ID único para cita en UI (para keys de React)
 */
export function citationKey(citation: CitationData): string {
  return `${citation.docId}-${citation.chunkId}-${citation.page || 'np'}`;
}