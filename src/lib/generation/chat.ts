import { streamText, CoreMessage } from 'ai';
import { openai } from '@ai-sdk/openai';
import { retrieveForChat, formatChunksForPrompt, generateCitations } from '@/lib/retrieval';
import { SYSTEM_PROMPT_CHAT } from './prompts';

// Tipos
export interface ChatOptions {
  notebookId: string;
  messages: CoreMessage[]; // historial completo
  model?: string;
  temperature?: number;
  maxTokens?: number;
  onChunk?: (chunk: string) => void;
  onCitations?: (citations: any[]) => void;
  onDone?: (fullResponse: string) => void;
}

export interface ChatResult {
  response: string;
  citations: Array<{
    id: string;
    docId: string;
    docName: string;
    page: number | null;
    snippet: string;
    score: number;
  }>;
  chunksUsed: number;
  latencyMs: number;
}

// Modelo por defecto desde env
const DEFAULT_MODEL = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';
const DEFAULT_TEMP = 0.1; // Baja para factualidad
const DEFAULT_MAX_TOKENS = 2000;

/**
 * Chat streaming con RAG estricto
 */
export async function chatWithRAG(options: ChatOptions): Promise<ChatResult> {
  const startTime = Date.now();
  const {
    notebookId,
    messages,
    model = DEFAULT_MODEL,
    temperature = DEFAULT_TEMP,
    maxTokens = DEFAULT_MAX_TOKENS,
    onChunk,
    onCitations,
    onDone,
  } = options;

  // 1. Último mensaje del usuario
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUserMsg) {
    throw new Error('No hay mensaje de usuario');
  }
  const userQuery = typeof lastUserMsg.content === 'string'
    ? lastUserMsg.content
    : lastUserMsg.content.map((c) => c.text).join('');

  // 2. Retrieval
  const retrievedChunks = await retrieveForChat(notebookId, userQuery);
  const context = formatChunksForPrompt(retrievedChunks);
  const citations = generateCitations(retrievedChunks);

  // 3. Construir mensajes para LLM
  const systemPrompt = `${SYSTEM_PROMPT_CHAT}

--- CONTEXTO (tus documentos) ---
${context}
--- FIN CONTEXTO ---`;

  const llmMessages: CoreMessage[] = [
    { role: 'system', content: systemPrompt },
    ...messages.slice(-10), // Últimos 10 mensajes para contexto conversacional
  ];

  // 4. Streaming
  let fullResponse = '';
  const { textStream } = streamText({
    model: openai(model),
    messages: llmMessages,
    temperature,
    maxTokens,
    onFinish: ({ text }) => {
      fullResponse = text;
      onDone?.(text);
    },
  });

  for await (const chunk of textStream) {
    fullResponse += chunk;
    onChunk?.(chunk);
  }

  // 5. Enviar citas al final
  onCitations?.(citations);

  const latencyMs = Date.now() - startTime;

  return {
    response: fullResponse,
    citations,
    chunksUsed: retrievedChunks.length,
    latencyMs,
  };
}

/**
 * Chat no-streaming (para server actions, testing)
 */
export async function chatWithRAGSimple(
  notebookId: string,
  userQuery: string,
  history: CoreMessage[] = [],
  options: Partial<ChatOptions> = {}
): Promise<ChatResult> {
  let fullResponse = '';
  const citations: any[] = [];

  await chatWithRAG({
    notebookId,
    messages: [...history, { role: 'user', content: userQuery }],
    onChunk: (c) => { fullResponse += c; },
    onCitations: (c) => { citations.push(...c); },
    ...options,
  });

  return {
    response: fullResponse,
    citations,
    chunksUsed: citations.length,
    latencyMs: 0,
  };
}

/**
 * Generar título automático para chat basado en primera pregunta
 */
export async function generateChatTitle(userQuery: string): Promise<string> {
  const { text } = await streamText({
    model: openai(DEFAULT_MODEL),
    messages: [
      { role: 'system', content: 'Genera un título corto (máx 60 chars) para una conversación de estudio. Solo el título, sin comillas ni formato.' },
      { role: 'user', content: userQuery },
    ],
    temperature: 0.3,
    maxTokens: 20,
  });

  let title = '';
  for await (const chunk of text) title += chunk;
  return title.trim().slice(0, 60);
}