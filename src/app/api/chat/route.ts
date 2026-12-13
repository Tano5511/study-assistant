import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';
import { chats, messages, notebooks } from '@/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';
import { validateInput, chatMessageSchema, apiResponseSchema } from '@/lib/utils/validators';
import { z } from 'zod';
import { chatWithRAG, generateChatTitle } from '@/lib/generation/chat';
import { CoreMessage } from 'ai';

// GET /api/chat?notebookId=xxx&chatId=xxx
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const notebookId = searchParams.get('notebookId');
    const chatId = searchParams.get('chatId');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100);

    if (!notebookId) {
      return NextResponse.json(
        { success: false, error: 'notebookId requerido' },
        { status: 400 }
      );
    }

    const db = getDb();

    if (chatId) {
      // Obtener mensajes de un chat específico
      const chatMessages = await db
        .select()
        .from(messages)
        .where(eq(messages.chatId, chatId))
        .orderBy(messages.createdAt)
        .limit(limit);

      return NextResponse.json({ success: true, data: chatMessages });
    }

    // Listar chats del notebook
    const notebookChats = await db
      .select()
      .from(chats)
      .where(eq(chats.notebookId, notebookId))
      .orderBy(desc(chats.updatedAt))
      .limit(limit);

    return NextResponse.json({ success: true, data: notebookChats });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/chat - Nueva conversación o mensaje en chat existente
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const input = validateInput(chatMessageSchema, body);

    const db = getDb();
    const { notebookId, chatId, message: userMessage, model, temperature, filterDocIds } = input;

    // Verificar notebook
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

    let currentChatId = chatId;

    // Si no hay chatId, crear nuevo chat
    if (!currentChatId) {
      const title = await generateChatTitle(userMessage);
      const [newChat] = await db
        .insert(chats)
        .values({
          id: uuidv4(),
          notebookId,
          title,
        })
        .returning();
      currentChatId = newChat.id;
    }

    // Guardar mensaje del usuario
    const [userMsg] = await db
      .insert(messages)
      .values({
        id: uuidv4(),
        chatId: currentChatId,
        role: 'user',
        content: userMessage,
      })
      .returning();

    // Obtener historial para contexto (últimos 10)
    const history = await db
      .select()
      .from(messages)
      .where(eq(messages.chatId, currentChatId))
      .orderBy(messages.createdAt)
      .limit(10);

    const coreMessages: CoreMessage[] = history.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    // Streaming response
    const encoder = new TextEncoder();
    let fullResponse = '';
    let citations: any[] = [];

    const stream = new ReadableStream({
      async start(controller) {
        try {
          await chatWithRAG({
            notebookId,
            messages: [...coreMessages, { role: 'user', content: userMessage }],
            model,
            temperature,
            onChunk: (chunk) => {
              fullResponse += chunk;
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'chunk', content: chunk })}\n\n`));
            },
            onCitations: (cits) => {
              citations = cits;
            },
            onDone: async () => {
              // Guardar mensaje del asistente
              await db.insert(messages).values({
                id: uuidv4(),
                chatId: currentChatId!,
                role: 'assistant',
                content: fullResponse,
                citations: citations,
                metadata: { model, temperature, chunksUsed: citations.length },
              });

              // Actualizar chat updatedAt
              await db
                .update(chats)
                .set({ updatedAt: new Date() })
                .where(eq(chats.id, currentChatId!));

              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'done', citations, chatId: currentChatId })}\n\n`));
              controller.close();
            },
          });
        } catch (error) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'error', error: String(error) })}\n\n`));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 400 }
    );
  }
}