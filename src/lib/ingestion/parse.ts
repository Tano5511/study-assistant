import pdfParse from 'pdf-parse';
import { fileTypeFromBuffer } from 'file-type';
import * as cheerio from 'cheerio';
import { Readable } from 'stream';

// Tipos
export interface ParsedDocument {
  text: string;
  pages: ParsedPage[];
  metadata: DocumentMetadata;
}

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface DocumentMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  creationDate?: Date;
  modificationDate?: Date;
  pageCount: number;
  fileType: string;
}

// Detectar tipo de archivo
export async function detectFileType(buffer: Buffer): Promise<string> {
  const type = await fileTypeFromBuffer(buffer);
  return type?.mime || 'application/octet-stream';
}

// Parsear PDF
export async function parsePDF(buffer: Buffer): Promise<ParsedDocument> {
  const data = await pdfParse(buffer, {
    // Opciones para mejor extracción
    pagerender: (pageData) => pageData.getTextContent().then((tc) =>
      tc.items.map((item: any) => item.str).join(' ')
    ),
  });

  const pages: ParsedPage[] = [];
  // pdf-parse no da páginas individuales fácilmente, usamos el texto completo
  // Para páginas reales, necesitaríamos pdfjs-dist (más pesado)
  const text = data.text;

  // Heurística simple: dividir por saltos de página si existen
  const pageTexts = text.split(/\f|\n\s*\n\s*\n/); // form feed o triple salto
  pageTexts.forEach((pageText, i) => {
    if (pageText.trim()) {
      pages.push({
        pageNumber: i + 1,
        text: pageText.trim(),
      });
    }
  });

  // Si no hay saltos claros, una sola "página"
  if (pages.length === 0 && text.trim()) {
    pages.push({ pageNumber: 1, text: text.trim() });
  }

  return {
    text,
    pages,
    metadata: {
      title: data.info?.Title,
      author: data.info?.Author,
      subject: data.info?.Subject,
      creator: data.info?.Creator,
      producer: data.info?.Producer,
      creationDate: data.info?.CreationDate ? new Date(data.info.CreationDate) : undefined,
      modificationDate: data.info?.ModDate ? new Date(data.info.ModDate) : undefined,
      pageCount: data.numpages || pages.length,
      fileType: 'application/pdf',
    },
  };
}

// Parsear TXT/MD
export async function parseText(buffer: Buffer): Promise<ParsedDocument> {
  const text = buffer.toString('utf-8');
  return {
    text,
    pages: [{ pageNumber: 1, text }],
    metadata: {
      pageCount: 1,
      fileType: 'text/plain',
    },
  };
}

// Parsear HTML/URL
export async function parseHTML(html: string, url?: string): Promise<ParsedDocument> {
  const $ = cheerio.load(html);

  // Remover scripts, styles, nav, footer, etc.
  $('script, style, nav, footer, header, aside, .ads, .advertisement, #comments, .comments').remove();

  // Obtener texto principal
  const mainContent = $('main, article, .content, .post, .entry, #content, #main').first();
  const text = (mainContent.length ? mainContent : $('body')).text().replace(/\s+/g, ' ').trim();

  // Metadata
  const title = $('title').text().trim() || $('h1').first().text().trim();
  const description = $('meta[name="description"]').attr('content') ||
    $('meta[property="og:description"]').attr('content');

  return {
    text,
    pages: [{ pageNumber: 1, text }],
    metadata: {
      title,
      subject: description,
      pageCount: 1,
      fileType: 'text/html',
    },
  };
}

// Parsear YouTube (requiere ytdl-core para transcript)
export async function parseYouTube(videoId: string): Promise<ParsedDocument> {
  // Nota: ytdl-core no saca transcripciones directo.
  // Se usa youtube-transcript o yt-dlp via subprocess.
  // Placeholder - implementar con youtube-transcript package
  throw new Error('YouTube parsing requiere implementación con youtube-transcript o yt-dlp');
}

// Dispatcher principal
export async function parseDocument(
  buffer: Buffer,
  mimeType: string,
  options?: { url?: string; videoId?: string }
): Promise<ParsedDocument> {
  switch (mimeType) {
    case 'application/pdf':
      return parsePDF(buffer);
    case 'text/plain':
    case 'text/markdown':
      return parseText(buffer);
    case 'text/html':
      return parseHTML(buffer.toString('utf-8'), options?.url);
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      // DOCX - requeriría mammoth
      throw new Error('DOCX parsing requiere mammoth package');
    default:
      // Intentar como texto
      try {
        return parseText(buffer);
      } catch {
        throw new Error(`Tipo de archivo no soportado: ${mimeType}`);
      }
  }
}

// Utilidad: leer archivo a buffer (Node)
export async function readFileToBuffer(filePath: string): Promise<Buffer> {
  const { readFile } = await import('fs/promises');
  return readFile(filePath);
}

// Utilidad: fetch URL a buffer
export async function fetchUrlToBuffer(url: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StudyAssistant/1.0)' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const mimeType = response.headers.get('content-type') || 'application/octet-stream';
  return { buffer, mimeType };
}