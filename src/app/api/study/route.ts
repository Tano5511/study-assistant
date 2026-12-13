import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { studyMaterials, notebooks } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';
import { validateInput, studyToolSchema, audioGenerationSchema, apiResponseSchema } from '@/lib/utils/validators';
import { z } from 'zod';
import {
  generateFlashcards,
  generateSummary,
  generateQuiz,
  generateBusinessPlan,
  generateMindmap,
  generateLegalReference,
  generateKPIDashboard,
} from '@/lib/generation/study-tools';
import { generateAudioOverview } from '@/lib/generation/audio';

// POST /api/study - Generar material de estudio
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { type, ...rest } = body;

    // Validar tipo
    const validTypes = [
      'flashcards', 'summary', 'quiz', 'mindmap',
      'business_plan', 'financial_calc', 'legal_ref',
      'kpi_dashboard', 'audio_script', 'audio_overview'
    ];

    if (!validTypes.includes(type)) {
      return NextResponse.json(
        { success: false, error: `Tipo inválido. Válidos: ${validTypes.join(', ')}` },
        { status: 400 }
      );
    }

    let result: any;
    let materialId: string | undefined;

    const db = getDb();

    switch (type) {
      case 'flashcards': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('flashcards') }), body);
        result = await generateFlashcards(input.notebookId, input.query);
        break;
      }
      case 'summary': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('summary') }), body);
        result = await generateSummary(input.notebookId, input.query);
        break;
      }
      case 'quiz': {
        const input = validateInput(
          studyToolSchema.extend({ type: z.literal('quiz'), options: z.object({ numQuestions: z.number().min(1).max(30).optional() }).optional() }),
          body
        );
        result = await generateQuiz(input.notebookId, input.query, input.options?.numQuestions || 10);
        break;
      }
      case 'business_plan': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('business_plan') }), body);
        result = await generateBusinessPlan(input.notebookId, input.query);
        break;
      }
      case 'mindmap': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('mindmap') }), body);
        result = await generateMindmap(input.notebookId, input.query);
        break;
      }
      case 'legal_ref': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('legal_ref') }), body);
        result = await generateLegalReference(input.notebookId, input.query);
        break;
      }
      case 'kpi_dashboard': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('kpi_dashboard') }), body);
        result = await generateKPIDashboard(input.notebookId, input.query);
        break;
      }
      case 'audio_script': {
        const input = validateInput(studyToolSchema.extend({ type: z.literal('audio_script') }), body);
        result = await generateAudioScript(input.notebookId, input.query);
        break;
      }
      case 'audio_overview': {
        // Generar script + audio completo
        const input = validateInput(audioGenerationSchema, body);
        const audioResult = await generateAudioOverview(input);
        return NextResponse.json({ success: true, data: audioResult });
      }
      case 'financial_calc': {
        // Placeholder para calculadoras financieras
        const input = validateInput(studyToolSchema.extend({ type: z.literal('financial_calc') }), body);
        result = { message: 'Calculadora financiera en desarrollo', query: input.query };
        break;
      }
    }

    // Guardar en BD
    const input = validateInput(studyToolSchema, body); // re-validar para notebookId
    materialId = uuidv4();
    await db.insert(studyMaterials).values({
      id: materialId,
      notebookId: input.notebookId,
      type: type as any,
      title: `${type}: ${input.query.slice(0, 100)}`,
      content: result,
      sourceChunks: [], // TODO: pasar chunks usados
    });

    return NextResponse.json({
      success: true,
      data: { ...result, materialId },
    });
  } catch (error) {
    console.error('Study tool error:', error);
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}

// GET /api/study?notebookId=xxx&type=flashcards
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const notebookId = searchParams.get('notebookId');
    const type = searchParams.get('type');
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50);

    if (!notebookId) {
      return NextResponse.json(
        { success: false, error: 'notebookId requerido' },
        { status: 400 }
      );
    }

    const db = getDb();

    let query = db
      .select()
      .from(studyMaterials)
      .where(eq(studyMaterials.notebookId, notebookId))
      .orderBy(desc(studyMaterials.createdAt))
      .limit(limit);

    if (type) {
      query = query.where(eq(studyMaterials.type, type as any));
    }

    const items = await query;

    return NextResponse.json({ success: true, data: items });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}