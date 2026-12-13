import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { documents, notebooks } from '@/db/schema';
import { eq, desc, and, count } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';
import { validateInput, ingestDocumentSchema, apiResponseSchema, paginatedResponseSchema } from '@/lib/utils/validators';
import { z } from 'zod';
import { createDocumentRecord, ingestDocument } from '@/lib/ingestion/pipeline';

// GET /api/documents?notebookId=xxx&page=1&limit=20
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const notebookId = searchParams.get('notebookId');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100);
    const status = searchParams.get('status');

    if (!notebookId) {
      return NextResponse.json(
        { success: false, error: 'notebookId requerido' },
        { status: 400 }
      );
    }

    const db = getDb();

    // Verificar notebook existe
    const [notebook] = await db
      .select({ id: notebooks.id })
      .from(notebooks)
      .where(eq(notebooks.id, notebookId))
      .limit(1);

    if (!notebook) {
      return NextResponse.json(
        { success: false, error: 'Notebook no encontrado' },
        { status: 404 }
      );
    }

    // Construir query
    let query = db
      .select()
      .from(documents)
      .where(eq(documents.notebookId, notebookId))
      .orderBy(desc(documents.createdAt));

    if (status) {
      query = query.where(and(eq(documents.notebookId, notebookId), eq(documents.status, status as any)));
    }

    // Total count
    const [{ count: total }] = await db
      .select({ count: count() })
      .from(documents)
      .where(eq(documents.notebookId, notebookId));

    // Paginación
    const offset = (page - 1) * limit;
    const items = await query.limit(limit).offset(offset);

    return NextResponse.json({
      success: true,
      data: {
        items,
        total,
        page,
        pageSize: limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/documents - Subir documento (multipart/form-data)
export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || '';

    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { success: false, error: 'Content-Type debe ser multipart/form-data' },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const notebookId = formData.get('notebookId') as string;
    const sourceType = (formData.get('sourceType') as string) || 'pdf';
    const sourceUrl = formData.get('sourceUrl') as string | null;
    const metadataStr = formData.get('metadata') as string | null;

    if (!file && !sourceUrl) {
      return NextResponse.json(
        { success: false, error: 'Archivo o sourceUrl requerido' },
        { status: 400 }
      );
    }

    if (!notebookId) {
      return NextResponse.json(
        { success: false, error: 'notebookId requerido' },
        { status: 400 }
      );
    }

    let buffer: Buffer;
    let filename: string;
    let mimeType: string;
    let sizeBytes: number;

    if (file) {
      // Validar tamaño (50MB default)
      const maxSize = 50 * 1024 * 1024;
      if (file.size > maxSize) {
        return NextResponse.json(
          { success: false, error: `Archivo muy grande. Máx ${maxSize / 1024 / 1024}MB` },
          { status: 400 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
      filename = `${uuidv4()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
      mimeType = file.type || 'application/octet-stream';
      sizeBytes = file.size;
    } else {
      // URL - fetch remoto
      const response = await fetch(sourceUrl!, {
        headers: { 'User-Agent': 'StudyAssistant/1.0' },
      });
      if (!response.ok) {
        return NextResponse.json(
          { success: false, error: `Error descargando URL: ${response.status}` },
          { status: 400 }
        );
      }
      const arrayBuffer = await response.arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
      filename = `${uuidv4()}-${sourceUrl!.split('/').pop() || 'document'}`;
      mimeType = response.headers.get('content-type') || 'application/octet-stream';
      sizeBytes = buffer.length;
    }

    // Validar input
    const input = validateInput(ingestDocumentSchema, {
      notebookId,
      filename,
      originalName: file?.name || sourceUrl!,
      sourceType,
      sourceUrl: sourceUrl || undefined,
      mimeType,
      sizeBytes,
      metadata: metadataStr ? JSON.parse(metadataStr) : undefined,
    });

    // 1. Crear registro en BD
    const documentId = await createDocumentRecord(
      input.notebookId,
      input.filename,
      input.originalName,
      input.sourceType,
      input.mimeType,
      input.sizeBytes,
      input.sourceUrl,
      input.metadata
    );

    // 2. Iniciar ingesta async (no await para respuesta rápida)
    // En producción: usar queue (BullMQ, Redis) o background job
    ingestDocument({
      notebookId: input.notebookId,
      documentId,
      filename: input.filename,
      originalName: input.originalName,
      sourceType: input.sourceType,
      sourceUrl: input.sourceUrl,
      mimeType: input.mimeType,
      buffer,
      metadata: input.metadata,
    }).catch((err) => console.error('Ingestion error:', err));

    return NextResponse.json(
      { success: true, data: { documentId, status: 'processing' } },
      { status: 202 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 400 }
    );
  }
}