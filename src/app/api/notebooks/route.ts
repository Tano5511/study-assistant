import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { notebooks } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';
import { validateInput, createNotebookSchema, updateNotebookSchema, apiResponseSchema } from '@/lib/utils/validators';

// GET /api/notebooks - Listar notebooks
export async function GET() {
  try {
    const db = getDb();
    const allNotebooks = await db
      .select()
      .from(notebooks)
      .orderBy(desc(notebooks.updatedAt));

    return NextResponse.json(
      apiResponseSchema(z.array(notebooks.$inferSelect)).parse({
        success: true,
        data: allNotebooks,
      })
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/notebooks - Crear notebook
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const input = validateInput(createNotebookSchema, body);

    const db = getDb();
    const [notebook] = await db
      .insert(notebooks)
      .values({
        id: uuidv4(),
        ...input,
        color: input.color || '#3B82F6',
      })
      .returning();

    return NextResponse.json(
      { success: true, data: notebook },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 400 }
    );
  }
}

// Importar Zod al final para evitar error de referencia circular
import { z } from 'zod';