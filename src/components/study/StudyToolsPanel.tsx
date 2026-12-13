'use client';

import { useState } from 'react';
import { Sparkles, Loader2, Download, Copy, FileText, Mic, Brain, HelpCircle, BookOpen, BarChart, FileSpreadsheet, Gavel, Zap, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface StudyMaterial {
  id: string;
  type: string;
  title: string;
  content: any;
  createdAt: string;
}

const TOOL_TYPES = [
  { id: 'flashcards', label: 'Flashcards', icon: Brain, desc: 'Tarjetas de estudio (cloze + basic)', color: 'bg-purple-500/10 text-purple-600' },
  { id: 'summary', label: 'Resumen', icon: FileText, desc: 'Resumen estructurado con fórmulas y leyes', color: 'bg-blue-500/10 text-blue-600' },
  { id: 'quiz', label: 'Quiz Práctica', icon: HelpCircle, desc: 'Preguntas tipo examen con explicaciones', color: 'bg-green-500/10 text-green-600' },
  { id: 'business_plan', label: 'Business Plan', icon: Briefcase, desc: 'Estructura completa de plan de negocios', color: 'bg-orange-500/10 text-orange-600' },
  { id: 'mindmap', label: 'Mapa Mental', icon: BookOpen, desc: 'Estructura jerárquica de conceptos', color: 'bg-pink-500/10 text-pink-600' },
  { id: 'legal_ref', label: 'Referencia Legal', icon: Gavel, desc: 'Artículos de ley, decretos, resoluciones', color: 'bg-red-500/10 text-red-600' },
  { id: 'kpi_dashboard', label: 'KPIs Dashboard', icon: BarChart, desc: 'Ratios financieros e indicadores', color: 'bg-teal-500/10 text-teal-600' },
  { id: 'audio_overview', label: 'Audio Overview', icon: Volume2, desc: 'Podcast 10 min con tus apuntes', color: 'bg-indigo-500/10 text-indigo-600' },
] as const;

import { Briefcase } from 'lucide-react';

export function StudyToolsPanel({ notebookId }: { notebookId: string }) {
  const [activeTool, setActiveTool] = useState<string>('flashcards');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [history, setHistory] = useState<StudyMaterial[]>([]);

  // Cargar historial
  const loadHistory = async () => {
    try {
      const res = await fetch(`/api/study?notebookId=${notebookId}&limit=20`);
      const data = await res.json();
      if (data.success) setHistory(data.data);
    } catch {
      console.error('Error loading history');
    }
  };

  const handleGenerate = async (toolType: string) => {
    if (!query.trim()) {
      toast.error('Escribe un tema o pregunta');
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notebookId,
          type: toolType,
          query,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setResult(data.data);
        toast.success(`${TOOL_TYPES.find(t => t.id === toolType)?.label} generado`);
        loadHistory();
      } else {
        toast.error(data.error || 'Error generando');
      }
    } catch {
      toast.error('Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  const copyResult = () => {
    if (result) {
      navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      toast.success('Copiado al portapapeles');
    }
  };

  const downloadResult = () => {
    if (result) {
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeTool}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const getToolConfig = (id: string) => TOOL_TYPES.find(t => t.id === id);

  return (
    <div className="flex-1 p-6 overflow-y-auto">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Sparkles className="text-primary" />
          Herramientas de Estudio
        </h2>
        <p className="text-muted-foreground mt-1">
          Genera material de estudio basado <strong>solo en tus documentos</strong> con citas exactas.
        </p>
      </div>

      {/* Tool Selector */}
      <div className="mb-6">
        <div className="flex flex-wrap gap-2">
          {TOOL_TYPES.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeTool === tool.id;
            return (
              <Button
                key={tool.id}
                variant={isActive ? 'default' : 'outline'}
                className={cn(
                  'gap-2',
                  isActive && tool.color.replace('bg-', 'bg-').replace('text-', 'text-')
                )}
                onClick={() => { setActiveTool(tool.id); setResult(null); }}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{tool.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Query Input */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="space-y-4">
            <Textarea
              placeholder={getToolConfig(activeTool)?.desc || 'Escribe tu consulta...'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-[100px]"
              rows={4}
            />
            <div className="flex items-center gap-4">
              <Button
                size="lg"
                onClick={() => handleGenerate(activeTool)}
                disabled={loading || !query.trim()}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Generando...
                  </>
                ) : (
                  `Generar ${getToolConfig(activeTool)?.label}`
                )}
              </Button>
              {result && (
                <>
                  <Button variant="outline" onClick={copyResult}>
                    <Copy className="h-4 w-4 mr-2" /> Copiar JSON
                  </Button>
                  <Button variant="outline" onClick={downloadResult}>
                    <Download className="h-4 w-4 mr-2" /> Descargar
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Result Display */}
      {result && (
        <ResultDisplay
          toolType={activeTool}
          result={result}
          onCopy={copyResult}
          onDownload={downloadResult}
        />
      )}

      {/* History */}
      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5" />
              Historial Reciente
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {history.slice(0, 9).map((item) => (
                <HistoryItem key={item.id} item={item} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// Componentes auxiliares
function ResultDisplay({
  toolType,
  result,
  onCopy,
  onDownload,
}: {
  toolType: string;
  result: any;
  onCopy: () => void;
  onDownload: () => void;
}) {
  const config = TOOL_TYPES.find(t => t.id === toolType);

  return (
    <Card className="border-primary/50">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            {config?.icon && <config.icon className="h-5 w-5 text-primary" />}
            {config?.label} Generado
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={onCopy}>
              <Copy className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onDownload}>
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <pre className="bg-muted p-4 rounded-lg overflow-x-auto text-sm max-h-96">
          {JSON.stringify(result, null, 2)}
        </pre>
      </CardContent>
    </Card>
  );
}

function HistoryItem({ item }: { item: StudyMaterial }) {
  const config = TOOL_TYPES.find(t => t.id === item.type);
  const Icon = config?.icon || FileText;

  return (
    <Button
      variant="outline"
      className="h-auto p-3 text-left gap-2"
      onClick={() => { /* load item */ }}
    >
      <Icon className="h-5 w-5 text-primary flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{item.title}</p>
        <p className="text-xs text-muted-foreground">
          {config?.label} • {new Date(item.createdAt).toLocaleDateString('es-AR')}
        </p>
      </div>
    </Button>
  );
}

import { History } from 'lucide-react';