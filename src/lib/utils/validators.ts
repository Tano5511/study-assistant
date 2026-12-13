import { z } from 'zod';

// Esquemas para validación de entrada API

export const createNotebookSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  subject: z.string().max(100).optional(),
  semester: z.string().max(50).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

export const updateNotebookSchema = createNotebookSchema.partial();

export const ingestDocumentSchema = z.object({
  notebookId: z.string().uuid(),
  filename: z.string().min(1).max(500),
  originalName: z.string().min(1).max(500),
  sourceType: z.enum(['pdf', 'docx', 'txt', 'md', 'url', 'youtube', 'audio']),
  sourceUrl: z.string().url().optional(),
  mimeType: z.string().max(100),
  sizeBytes: z.number().positive().max(100 * 1024 * 1024), // 100MB max
  metadata: z.record(z.any()).optional(),
});

export const chatMessageSchema = z.object({
  notebookId: z.string().uuid(),
  chatId: z.string().uuid().optional(),
  message: z.string().min(1).max(8000),
  model: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  filterDocIds: z.array(z.string().uuid()).optional(),
});

export const studyToolSchema = z.object({
  notebookId: z.string().uuid(),
  type: z.enum([
    'flashcards',
    'summary',
    'quiz',
    'mindmap',
    'business_plan',
    'financial_calc',
    'legal_ref',
    'kpi_dashboard',
    'audio_script',
  ]),
  query: z.string().min(1).max(2000),
  options: z.record(z.any()).optional(), // parámetros específicos por tipo
});

export const audioGenerationSchema = z.object({
  notebookId: z.string().uuid(),
  query: z.string().min(1).max(2000),
  studyMaterialId: z.string().uuid().optional(),
  voiceConfig: z
    .object({
      hostVoice: z.string().optional(),
      expertVoice: z.string().optional(),
      speed: z.number().min(0.5).max(2).optional(),
    })
    .optional(),
});

export const searchSchema = z.object({
  notebookId: z.string().uuid(),
  query: z.string().min(1).max(1000),
  limit: z.number().min(1).max(50).optional(),
  vectorLimit: z.number().min(1).max(200).optional(),
  textLimit: z.number().min(1).max(200).optional(),
  minScore: z.number().min(0).max(1).optional(),
  filterDocIds: z.array(z.string().uuid()).optional(),
  useReranker: z.boolean().optional(),
});

// Tipos inferidos
export type CreateNotebookInput = z.infer<typeof createNotebookSchema>;
export type UpdateNotebookInput = z.infer<typeof updateNotebookSchema>;
export type IngestDocumentInput = z.infer<typeof ingestDocumentSchema>;
export type ChatMessageInput = z.infer<typeof chatMessageSchema>;
export type StudyToolInput = z.infer<typeof studyToolSchema>;
export type AudioGenerationInput = z.infer<typeof audioGenerationSchema>;
export type SearchInput = z.infer<typeof searchSchema>;

// Validación helper
export function validateInput<T>(schema: z.ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const errors = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Validación fallida: ${errors}`);
  }
  return result.data;
}

// Schemas para respuesta API
export const apiResponseSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.boolean(),
    data: dataSchema.optional(),
    error: z.string().optional(),
    meta: z.record(z.any()).optional(),
  });

export const paginatedResponseSchema = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    total: z.number(),
    page: z.number(),
    pageSize: z.number(),
    totalPages: z.number(),
  });