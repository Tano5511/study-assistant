'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { Send, Mic, Paperclip, Copy, ThumbsUp, ThumbsDown, Flag, RefreshCw, FileText, Bot, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { formatCitationTooltip, parseTextWithCitations, CitationData } from '@/lib/utils/citations';
import { prose } from '@/lib/utils/prose';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: CitationData[];
  isStreaming?: boolean;
}

interface ChatInterfaceProps {
  notebookId: string;
  notebookColor: string;
}

export function ChatInterface({ notebookId, notebookColor }: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [citations, setCitations] = useState<CitationData[]>([]);
  const [showCitations, setShowCitations] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Load chat history
  useEffect(() => {
    loadHistory();
  }, [notebookId]);

  const loadHistory = async () => {
    try {
      const res = await fetch(`/api/chat?notebookId=${notebookId}&limit=50`);
      const data = await res.json();
      if (data.success && data.data.length > 0) {
        const formatted = data.data.map((m: any) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          citations: m.citations || [],
        })).reverse();
        setMessages(formatted);
      }
    } catch {
      console.error('Error loading history');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: input,
    };

    setMessages((prev) => [...prev, userMessage]);
    const currentInput = input;
    setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notebookId,
          message: currentInput,
        }),
      });

      if (!res.ok) throw new Error('Error en la respuesta');

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let assistantContent = '';
      let assistantCitations: CitationData[] = [];

      // Message temporal para streaming
      const assistantId = `assistant-${Date.now()}`;
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== userMessage.id),
        userMessage,
        { id: assistantId, role: 'assistant', content: '', isStreaming: true },
      ]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'chunk') {
              assistantContent += data.content;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: assistantContent } : m
                )
              );
            } else if (data.type === 'done') {
              assistantCitations = data.citations || [];
              setCitations(assistantCitations);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: assistantContent, isStreaming: false, citations: assistantCitations }
                    : m
                )
              );
            } else if (data.type === 'error') {
              throw new Error(data.error);
            }
          } catch {
            // Ignorar líneas inválidas
          }
        }
      }
    } catch (error) {
      toast.error('Error enviando mensaje');
      setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
    } finally {
      setIsLoading(false);
      textareaRef.current?.focus();
    }
  };

  const handleRegenerate = async (messageId: string) => {
    const msgIndex = messages.findIndex((m) => m.id === messageId);
    if (msgIndex <= 0) return;

    const userMsg = messages[msgIndex - 1];
    if (userMsg.role !== 'user') return;

    setMessages((prev) => prev.slice(0, msgIndex));
    setIsLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notebookId, message: userMsg.content }),
      });

      // Similar streaming logic...
    } catch {
      toast.error('Error regenerando');
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copiado');
  };

  return (
    <div className="flex flex-col h-full" style={{ borderLeft: `4px solid ${notebookColor}` }}>
      {/* Messages Area */}
      <ScrollArea className="flex-1 p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <Bot className="h-16 w-16 mb-4 opacity-50" />
            <h3 className="text-lg font-medium mb-2">Bienvenido a tu asistente de estudio</h3>
            <p className="text-sm text-center max-w-md">
              Pregunta sobre tus apuntes, pide resúmenes, flashcards, o genera audio para repasar.
              Todas las respuestas se basan <strong>solo en tus documentos</strong> con citas exactas.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 justify-center">
              {[
                '¿Qué dice el Art. 14 de la LGS?',
                'Resumen de VPN y TIR',
                'Genera flashcards de Contabilidad II',
                'Explica el punto de equilibrio',
              ].map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setInput(suggestion);
                    handleSubmit(new Event('submit'));
                  }}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                onRegenerate={handleRegenerate}
                onCopy={copyToClipboard}
              />
            ))}
            <div ref={messagesEndRef} />
          </>
        )}

        {/* Citations Panel */}
        {showCitations && citations.length > 0 && (
          <Card className="border-primary/50">
            <CardContent className="p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium">Fuentes citadas ({citations.length})</span>
                <Button variant="ghost" size="icon" onClick={() => setShowCitations(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {citations.map((citation, i) => (
                  <CitationCard key={citation.id} citation={citation} index={i + 1} />
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </ScrollArea>

      {/* Input Area */}
      <div className="border-t p-4 bg-card/50">
        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <div className="flex-1 relative">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregunta sobre tus apuntes... (Shift+Enter para nueva línea)"
              className="pr-16 min-h-[44px] max-h-[150px] resize-none"
              rows={1}
              disabled={isLoading}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
            />
            <div className="absolute bottom-2 right-2 flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setShowCitations(!showCitations)}
                disabled={citations.length === 0}
              >
                <FileText className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={isLoading || !input.trim()}
                type="submit"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </form>

        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Respuestas basadas solo en tus documentos •{' '}
            <Button variant="ghost" size="icon" className="h-6 w-6 p-0" onClick={() => setShowCitations(true)}>
              <FileText className="h-3 w-3 mr-1" /> Ver fuentes
            </Button>
          </span>
          <span>Anti-alucinaciones activado</span>
        </div>
      </div>
    </div>
  );
}

// Componentes auxiliares
function MessageBubble({
  message,
  onRegenerate,
  onCopy,
}: {
  message: Message;
  onRegenerate: (id: string) => void;
  onCopy: (text: string) => void;
}) {
  const citationMap = message.citations
    ? Object.fromEntries(message.citations.map((c) => [c.id, c]))
    : {};
  const segments = parseTextWithCitations(message.content, citationMap);

  return (
    <div
      className={cn(
        'flex gap-3',
        message.role === 'user' ? 'justify-end' : 'justify-start'
      )}
    >
      {message.role === 'assistant' && (
        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <Bot className="h-4 w-4 text-primary" />
        </div>
      )}

      <div
        className={cn(
          'max-w-[75%] rounded-2xl px-4 py-3',
          message.role === 'user'
            ? 'bg-primary text-primary-foreground rounded-tr-sm'
            : 'bg-muted rounded-tl-sm'
        )}
      >
        <div className="prose prose-sm dark:prose-invert">
          {segments.map((seg, i) => (
            <span key={i}>
              {seg.type === 'citation' && seg.citationData ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      className="citation-badge"
                      onClick={(e) => e.stopPropagation()}
                    >
                      [{seg.content}]
                    </button>
                  </PopoverTrigger>
                  <PopoverContent side="bottom" align="start" className="w-80">
                    <div className="p-2">
                      <p className="font-medium mb-1">{seg.citationData.docName}</p>
                      {seg.citationData.page && (
                        <p className="text-xs text-muted-foreground">Página {seg.citationData.page}</p>
                      )}
                      <p className="text-sm mt-1 line-clamp-3">{seg.citationData.snippet}</p>
                      <div className="mt-2 flex gap-2">
                        <Badge variant="secondary">Relevancia: {Math.round(seg.citationData.score * 100)}%</div>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              ) : (
                seg.content
              )}
            </span>
          ))}
        </div>

        {/* Actions */}
        {message.role === 'assistant' && !message.isStreaming && (
          <div className="mt-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onCopy(message.content)}
              title="Copiar"
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onRegenerate(message.id)}
              title="Regenerar"
              disabled={message.isStreaming}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Separator className="h-4 mx-1" />
            <Button variant="ghost" size="icon" className="h-7 w-7" title="Útil">
              <ThumbsUp className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" title="No útil">
              <ThumbsDown className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" title="Reportar">
              <Flag className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {message.isStreaming && (
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Generando respuesta...
          </div>
        )}
      </div>

      {message.role === 'user' && (
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0" />
      )}
    </div>
  );
}

function CitationCard({ citation, index }: { citation: CitationData; index: number }) {
  return (
    <div className="p-3 bg-muted/50 rounded-lg border text-sm">
      <div className="flex items-start gap-2">
        <span className="font-mono text-primary text-xs mt-0.5">[doc_{index}]</span>
        <div className="flex-1 min-w-0">
          <p className="font-medium truncate">{citation.docName}</p>
          {citation.page && (
            <p className="text-xs text-muted-foreground">Página {citation.page}</p>
          )}
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{citation.snippet}</p>
        </div>
        <Badge variant="secondary" className="ml-2">
          {Math.round(citation.score * 100)}%
        </Badge>
      </div>
    </div>
  );
}

import { toast } from 'sonner';