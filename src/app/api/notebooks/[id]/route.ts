import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { notebooks, documents, chunks, embeddings, chats } from '@/db/schema';
import { eq, desc, and, count } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';
import { validateInput, updateNotebookSchema, apiResponseSchema } from '@/lib/utils/validators';
import { z } from 'zod';

// GET /api/notebooks/[id] - Obtener notebook con stats
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const db = getDb();

    const [notebook] = await db
      .select()
      .from(notebooks)
      .where(eq(notebooks.id, id))
      .limit(1);

    if (!notebook) {
      return NextResponse.json(
        { success: false, error: 'Notebook no encontrado' },
        { status: 404 }
      );
    }

    // Stats
    const [docCount] = await db
      .select({ count: count() })
      .from(documents)
      .where(eq(documents.notebookId, id));

    const [chunkCount] = await db
      .select({ count: count() })
      .from(chunks)
      .where(eq(chunks.notebookId, id));

    const [chatCount] = await db
      .select({ count: count() })
      .from(chats)
      .where(eq(chats.notebookId, id));

    return NextResponse.json({
      success: true,
      data: {
        ...notebook,
        stats: {
          documents: docCount.count,
          chunks: chunkCount.count,
          chats: chatCount.count,
        },
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}

// PATCH /api/notebooks/[id] - Actualizar notebook
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const input = validateInput(updateNotebookSchema, body);

    const db = getDb();
    const [notebook] = await db
      .update(notebooks)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(notebooks.id, id))
      .returning();

    if (!notebook) {
      return NextResponse.json(
        { success: false, error: 'Notebook no encontrado' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: notebook });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 400 }
    );
  }
}

// DELETE /api/notebooks/[id] - Eliminar notebook (cascada a docs, chunks, chats)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const db = getDb();

    // Verificar existencia
    const [notebook] = await db
      .select({ id: notebooks.id })
      .from(notebooks)
      .where(eq(notebooks.id, id))
      .limit(1);

    if (!notebook) {
      return NextResponse.json(
        { success: false, error: 'Notebook no encontrado' },
        { status: 404 }
      );
    }

    // Borrar (cascada via FK en BD)
    await db.delete(notebooks).where(eq(notebooks.id, id));

    return NextResponse.json({ success: true, data: { id } });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}