'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Upload, FileText, MessageSquare, Bot, Mic, Download, ChevronDown, X, Search, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { ChatInterface } from '@/components/chat/ChatInterface';
import { DocumentList } from '@/components/documents/DocumentList';
import { StudyToolsPanel } from '@/components/study/StudyToolsPanel';

interface Notebook {
  id: string;
  name: string;
  description: string | null;
  subject: string | null;
  semester: string | null;
  color: string;
  createdAt: string;
  updatedAt: string;
  stats?: {
    documents: number;
    chunks: number;
    chats: number;
  };
}

export default function NotebookPage() {
  const params = useParams();
  const router = useRouter();
  const notebookId = params.id as string;

  const [notebook, setNotebook] = useState<Notebook | null>(null);
  const [activeTab, setActiveTab] = useState<'chat' | 'documents' | 'study'>('chat');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchNotebook();
  }, [notebookId]);

  const fetchNotebook = async () => {
    try {
      const res = await fetch(`/api/notebooks/${notebookId}`);
      const data = await res.json();
      if (data.success) {
        setNotebook(data.data);
      } else {
        toast.error('Notebook no encontrado');
        router.push('/');
      }
    } catch {
      toast.error('Error de conexión');
      router.push('/');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!notebook) return null;

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      <aside className="w-72 border-r bg-card flex flex-col hidden lg:flex">
        <div className="p-4 border-b flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold"
            style={{ backgroundColor: notebook.color }}
          >
            {notebook.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold truncate">{notebook.name}</h2>
            <p className="text-sm text-muted-foreground truncate">
              {notebook.subject || 'Sin materia'} • {notebook.semester || 'Sin cuatrimestre'}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          <Button
            variant={activeTab === 'chat' ? 'default' : 'ghost'}
            className="w-full justify-start gap-2"
            onClick={() => setActiveTab('chat')}
          >
            <MessageSquare className="h-4 w-4" />
            Chat
            {notebook.stats && notebook.stats.chats > 0 && (
              <span className="ml-auto px-2 py-0.5 text-xs bg-primary/10 text-primary rounded">
                {notebook.stats.chats}
              </span>
            )}
          </Button>
          <Button
            variant={activeTab === 'documents' ? 'default' : 'ghost'}
            className="w-full justify-start gap-2"
            onClick={() => setActiveTab('documents')}
          >
            <FileText className="h-4 w-4" />
            Documentos
            {notebook.stats && (
              <span className="ml-auto px-2 py-0.5 text-xs bg-green-500/10 text-green-600 rounded">
                {notebook.stats.documents}
              </span>
            )}
          </Button>
          <Button
            variant={activeTab === 'study' ? 'default' : 'ghost'}
            className="w-full justify-start gap-2"
            onClick={() => setActiveTab('study')}
          >
            <Sparkles className="h-4 w-4" />
            Herramientas de Estudio
          </Button>
        </nav>

        <div className="p-3 border-t">
          <Link href="/" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
            Volver al Dashboard
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Mobile Header */}
        <header className="lg:hidden border-b bg-card/50 backdrop-blur sticky top-0 z-40">
          <div className="px-4 py-3 flex items-center justify-between">
            <Link href="/" className="p-2">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="flex-1 text-center">
              <h1 className="font-semibold truncate">{notebook.name}</h1>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-10 w-10">
                  <ChevronDown className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setActiveTab('chat')}>
                  <MessageSquare className="h-4 w-4 mr-2" /> Chat
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab('documents')}>
                  <FileText className="h-4 w-4 mr-2" /> Documentos
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab('study')}>
                  <Sparkles className="h-4 w-4 mr-2" /> Herramientas
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Tab Content */}
        <div className="flex-1 overflow-hidden">
          {activeTab === 'chat' && (
            <ChatInterface notebookId={notebookId} notebookColor={notebook.color} />
          )}
          {activeTab === 'documents' && (
            <DocumentList notebookId={notebookId} onUploadComplete={fetchNotebook} />
          )}
          {activeTab === 'study' && (
            <StudyToolsPanel notebookId={notebookId} />
          )}
        </div>
      </main>
    </div>
  );
}