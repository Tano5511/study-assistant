import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
import { retrieveForStudyTool, formatChunksForPrompt } from '@/lib/retrieval';
import {
  SYSTEM_PROMPT_STUDY_TOOL,
  PROMPT_FLASHCARDS,
  PROMPT_SUMMARY,
  PROMPT_QUIZ,
  PROMPT_BUSINESS_PLAN,
  PROMPT_AUDIO_SCRIPT,
} from './prompts';

// Tipos
export interface Flashcard {
  type: 'cloze' | 'basic';
  front: string;
  back?: string;
  tags: string[];
  source: string[];
}

export interface FlashcardsResult {
  flashcards: Flashcard[];
  metadata: { totalCards: number; topicsCovered: string[] };
}

export interface SummaryResult {
  title: string;
  executiveSummary: string;
  keyPoints: Array<{ point: string; citations: string[]; importance: 'high' | 'medium' | 'low' }>;
  formulas: Array<{ name: string; formula: string; variables: Record<string, string>; citations: string[] }>;
  legalReferences: Array<{ article: string; content: string; citations: string[] }>;
  kpis: Array<{ name: string; formula: string; interpretation: string; citations: string[] }>;
  studyTips: string[];
  sourceCoverage: Record<string, string>;
}

export interface QuizQuestion {
  id: string;
  type: 'multiple_choice' | 'true_false' | 'short_answer' | 'calculation';
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
  citations: string[];
}

export interface QuizResult {
  quiz: QuizQuestion[];
  metadata: { totalQuestions: number; estimatedTimeMinutes: number };
}

export interface BusinessPlanResult {
  executiveSummary: string;
  companyDescription: { mission: string; vision: string; values: string[]; legalStructure: string; citations: string[] };
  marketAnalysis: { industryOverview: string; targetMarket: string; competition: string; swot: { strengths: string[]; weaknesses: string[]; opportunities: string[]; threats: string[] }; citations: string[] };
  organizationManagement: { orgChart: string; keyRoles: string[]; hrPlan: string; citations: string[] };
  productsServices: { description: string; pricing: string; lifecycle: string; citations: string[] };
  marketingSales: { strategy: string; channels: string[]; promotion: string; salesProcess: string; citations: string[] };
  financialProjections: { assumptions: string[]; incomeStatement: string; cashFlow: string; balanceSheet: string; breakEven: string; npvIrr: string; citations: string[] };
  riskAnalysis: { risks: string[]; mitigation: string[]; citations: string[] };
  appendices: string[];
}

export interface AudioScriptResult {
  title: string;
  durationEstimateMinutes: number;
  speakers: Array<{ id: string; name: string; style: string }>;
  segments: Array<{ speaker: string; text: string; citations: string[] }>;
  metadata: { topics: string[]; sourceDocs: string[] };
}

const MODEL = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';

/**
 * Función genérica para llamar LLM con prompt estructurado y parsear JSON
 */
async function generateStructured<T>(
  systemPrompt: string,
  userPrompt: string,
  schemaDescription: string
): Promise<T> {
  const { text } = await generateText({
    model: openai(MODEL),
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.2,
    maxTokens: 4000,
  });

  // Extraer JSON del response (puede venir con markdown)
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('No se pudo parsear JSON de la respuesta del modelo');
  }

  try {
    return JSON.parse(jsonMatch[0]) as T;
  } catch (e) {
    console.error('Error parseando JSON:', e);
    console.error('Response:', text);
    throw new Error('Respuesta del modelo no es JSON válido');
  }
}

/**
 * Generar Flashcards
 */
export async function generateFlashcards(
  notebookId: string,
  query: string
): Promise<FlashcardsResult> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const userPrompt = `${PROMPT_FLASHCARDS}

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---

Tema solicitado: "${query}"`;

  return generateStructured<FlashcardsResult>(
    SYSTEM_PROMPT_STUDY_TOOL,
    userPrompt,
    'Flashcards schema'
  );
}

/**
 * Generar Resumen Estructurado
 */
export async function generateSummary(
  notebookId: string,
  query: string
): Promise<SummaryResult> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const userPrompt = `${PROMPT_SUMMARY}

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---

Tema solicitado: "${query}"`;

  return generateStructured<SummaryResult>(
    SYSTEM_PROMPT_STUDY_TOOL,
    userPrompt,
    'Summary schema'
  );
}

/**
 * Generar Quiz de Práctica
 */
export async function generateQuiz(
  notebookId: string,
  query: string,
  numQuestions = 10
): Promise<QuizResult> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const userPrompt = `${PROMPT_QUIZ}

Genera ${numQuestions} preguntas variadas.

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---

Tema solicitado: "${query}"`;

  return generateStructured<QuizResult>(
    SYSTEM_PROMPT_STUDY_TOOL,
    userPrompt,
    'Quiz schema'
  );
}

/**
 * Generar Business Plan
 */
export async function generateBusinessPlan(
  notebookId: string,
  query: string
): Promise<BusinessPlanResult> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const userPrompt = `${PROMPT_BUSINESS_PLAN}

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---

Enfoque del plan: "${query}"`;

  return generateStructured<BusinessPlanResult>(
    SYSTEM_PROMPT_STUDY_TOOL,
    userPrompt,
    'Business Plan schema'
  );
}

/**
 * Generar Guión para Audio Overview
 */
export async function generateAudioScript(
  notebookId: string,
  query: string
): Promise<AudioScriptResult> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const userPrompt = `${PROMPT_AUDIO_SCRIPT}

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---

Tema del episodio: "${query}"`;

  return generateStructured<AudioScriptResult>(
    SYSTEM_PROMPT_STUDY_TOOL,
    userPrompt,
    'Audio Script schema'
  );
}

/**
 * Generar Mapa Mental (estructura jerárquica)
 */
export async function generateMindmap(
  notebookId: string,
  query: string
): Promise<{ nodes: Array<{ id: string; label: string; parent?: string; citations: string[] }> }> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const prompt = `Genera un mapa mental jerárquico en JSON.
Salida: { "nodes": [{ "id": "1", "label": "Tema Central", "citations": ["doc_1"] }, { "id": "1.1", "label": "Subtema", "parent": "1", "citations": ["doc_1"] }] }
Máx 3 niveles, 30 nodos. Solo info del contexto.

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---
Tema: "${query}"`;

  return generateStructured<{ nodes: any[] }>(
    SYSTEM_PROMPT_STUDY_TOOL,
    prompt,
    'Mindmap schema'
  );
}

/**
 * Generar Referencia Legal Cruzada
 */
export async function generateLegalReference(
  notebookId: string,
  query: string
): Promise<{ articles: Array<{ code: string; article: string; content: string; citations: string[] }> }> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const prompt = `Extrae referencias legales exactas (leyes, artículos, decretos, resoluciones AFIP/IGJ).
Salida JSON: { "articles": [{ "code": "LGS", "article": "Art. 14", "content": "Texto exacto...", "citations": ["doc_1"] }] }
Solo lo que esté en el contexto.

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---
Consulta: "${query}"`;

  return generateStructured<{ articles: any[] }>(
    SYSTEM_PROMPT_STUDY_TOOL,
    prompt,
    'Legal Reference schema'
  );
}

/**
 * Generar Dashboard KPIs
 */
export async function generateKPIDashboard(
  notebookId: string,
  query: string
): Promise<{ kpis: Array<{ name: string; formula: string; interpretation: string; example?: string; citations: string[] }> }> {
  const chunks = await retrieveForStudyTool(notebookId, query);
  const context = formatChunksForPrompt(chunks);

  const prompt = `Extrae KPIs, ratios financieros, indicadores de gestión de PyMEs.
Salida JSON: { "kpis": [{ "name": "Liquidez Corriente", "formula": "AC/PC", "interpretation": ">1.5 sano", "example": "AC=500, PC=300 → 1.67", "citations": ["doc_1"] }] }

--- CONTEXTO ---
${context}
--- FIN CONTEXTO ---
Consulta: "${query}"`;

  return generateStructured<{ kpis: any[] }>(
    SYSTEM_PROMPT_STUDY_TOOL,
    prompt,
    'KPI Dashboard schema'
  );
}