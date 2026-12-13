'use client';

import { useState, useEffect } from 'react';
import { Upload, FileText, Trash2, RefreshCw, Loader2, CheckCircle, XCircle, AlertCircle, Clock, Download, Eye, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface Document {
  id: string;
  filename: string;
  originalName: string;
  sourceType: string;
  mimeType: string | null;
  sizeBytes: number | null;
  pageCount: number | null;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  errorMessage: string | null;
  metadata: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

interface DocumentListProps {
  notebookId: string;
  onUploadComplete?: () => void;
}

const STATUS_CONFIG = {
  pending: { icon: Clock, color: 'text-yellow-500', label: 'Pendiente', bg: 'bg-yellow-500/10' },
  processing: { icon: Loader2, color: 'text-blue-500', label: 'Procesando', bg: 'bg-blue-500/10' },
  completed: { icon: CheckCircle, color: 'text-green-500', label: 'Completado', bg: 'bg-green-500/10' },
  failed: { icon: XCircle, color: 'text-red-500', label: 'Error', bg: 'bg-red-500/10' },
};

const SOURCE_TYPE_ICONS: Record<string, any> = {
  pdf: FileText,
  docx: FileText,
  txt: FileText,
  md: FileText,
  url: 'Globe',
  youtube: 'Youtube',
  audio: 'Music',
};

export function DocumentList({ notebookId, onUploadComplete }: DocumentListProps) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  useEffect(() => {
    fetchDocuments();
  }, [notebookId]);

  const fetchDocuments = async () => {
    try {
      const res = await fetch(`/api/documents?notebookId=${notebookId}`);
      const data = await res.json();
      if (data.success) {
        setDocuments(data.data.items || []);
      }
    } catch {
      toast.error('Error cargando documentos');
    } finally {
      setLoading(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files);
      handleFiles(files);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFiles(Array.from(e.target.files));
    }
  };

  const handleFiles = (files: File[]) => {
    const validFiles = files.filter((file) => {
      const validTypes = [
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain',
        'text/markdown',
      ];
      if (!validTypes.includes(file.type)) {
        toast.error(`${file.name}: tipo no soportado`);
        return false;
      }
      if (file.size > 50 * 1024 * 1024) {
        toast.error(`${file.name}: muy grande (máx 50MB)`);
        return false;
      }
      return true;
    });

    if (validFiles.length > 0) {
      setSelectedFiles(validFiles);
      uploadFiles(validFiles);
    }
  };

  const uploadFiles = async (files: File[]) => {
    setUploading(true);

    for (const file of files) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('notebookId', notebookId);
      formData.append('sourceType', getSourceType(file.type));

      try {
        const res = await fetch('/api/documents', {
          method: 'POST',
          body: formData,
        });

        const data = await res.json();
        if (data.success) {
          toast.success(`${file.name}: subido, procesando...`);
          // Poll para estado
          pollDocumentStatus(data.data.documentId);
        } else {
          toast.error(`${file.name}: ${data.error}`);
        }
      } catch {
        toast.error(`${file.name}: error de conexión`);
      }
    }

    setSelectedFiles([]);
    setUploading(false);
    onUploadComplete?.();
  };

  const pollDocumentStatus = async (documentId: string) => {
    const maxAttempts = 60; // 5 min max
    let attempts = 0;

    const check = async () => {
      try {
        const res = await fetch(`/api/documents?notebookId=${notebookId}`);
        const data = await res.json();
        if (data.success) {
          const doc = data.data.items.find((d: Document) => d.id === documentId);
          if (doc) {
            setDocuments((prev) =>
              prev.map((d) => (d.id === documentId ? doc : d))
            );
            if (doc.status === 'completed' || doc.status === 'failed') {
              if (doc.status === 'completed') toast.success('Documento procesado');
              else toast.error(`Error: ${doc.errorMessage}`);
              onUploadComplete?.();
              return;
            }
          }
        }
      } catch {
        // ignore
      }

      attempts++;
      if (attempts < maxAttempts) {
        setTimeout(check, 5000);
      }
    };

    check();
  };

  const deleteDocument = async (id: string) => {
    if (!confirm('¿Eliminar este documento?')) return;

    try {
      const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast.success('Documento eliminado');
        fetchDocuments();
        onUploadComplete?.();
      } else {
        toast.error(data.error);
      }
    } catch {
      toast.error('Error de conexión');
    }
  };

  const retryDocument = async (doc: Document) => {
    // Re-subir el archivo - necesitaríamos el archivo original
    toast.error('Reintentar requiere volver a subir el archivo');
  };

  const formatSize = (bytes: number | null) => {
    if (!bytes) return 'Desconocido';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getSourceType = (mimeType: string): string => {
    if (mimeType === 'application/pdf') return 'pdf';
    if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
    if (mimeType === 'text/plain') return 'txt';
    if (mimeType === 'text/markdown') return 'md';
    return 'pdf';
  };

  if (loading) {
    return (
      <div className="flex-1 p-4">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="animate-pulse mb-4">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-muted rounded" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-muted rounded w-1/3" />
                  <div className="h-3 bg-muted rounded w-1/4" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="flex-1 p-4 overflow-y-auto">
      {/* Drop Zone */}
      <div
        className={cn(
          'border-2 border-dashed rounded-xl p-8 text-center transition-colors',
          dragActive
            ? 'border-primary bg-primary/5'
            : 'border-muted hover:border-primary/50'
        )}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <input
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md"
          onChange={handleFileSelect}
          className="hidden"
          id="file-upload"
          ref={(el) => {
            if (el && selectedFiles.length === 0 && !uploading) {
              // Click handler below
            }
          }}
        />
        <Upload className="h-12 w-12 mx-auto text-muted-foreground/50 mb-4" />
        <h3 className="text-lg font-medium mb-1">
          {dragActive ? 'Suelta los archivos aquí' : 'Arrastra y suelta archivos'}
        </h3>
        <p className="text-muted-foreground text-sm mb-4">
          PDF, DOCX, TXT, MD • Máx 50MB por archivo
        </p>
        <Button
          variant="outline"
          onClick={() => document.getElementById('file-upload')?.click()}
          disabled={uploading}
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Subiendo...
            </>
          ) : (
            'Seleccionar archivos'
          )}
        </Button>
      </div>

      {/* Upload Progress */}
      {selectedFiles.length > 0 && (
        <div className="mt-4 space-y-2">
          {selectedFiles.map((file, i) => (
            <div key={i} className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
              <FileText className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{file.name}</p>
                <p className="text-xs text-muted-foreground">{formatSize(file.size)}</p>
              </div>
              <Loader2 className="h-5 w-5 text-primary animate-spin" />
            </div>
          ))}
        </div>
      )}

      {/* Documents List */}
      {documents.length === 0 && !loading && !selectedFiles.length && (
        <div className="mt-8 text-center">
          <FileText className="h-16 w-16 mx-auto text-muted-foreground/50 mb-4" />
          <h3 className="text-lg font-medium mb-2">No hay documentos aún</h3>
          <p className="text-muted-foreground">
            Sube tus apuntes, PDFs, papers o documentos de clase para empezar a chatear con ellos.
          </p>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {documents.map((doc) => {
          const statusConfig = STATUS_CONFIG[doc.status];
          const StatusIcon = statusConfig.icon;

          return (
            <Card key={doc.id} className="overflow-hidden">
              <CardContent className="p-4">
                <div className="flex items-start gap-4">
                  <div
                    className={cn(
                      'w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0',
                      statusConfig.bg
                    )}
                  >
                    <StatusIcon className={cn('h-6 w-6', statusConfig.color)} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="font-medium truncate">{doc.originalName}</h4>
                      <Badge variant="secondary" className="text-xs">
                        {doc.sourceType.toUpperCase()}
                      </Badge>
                      {doc.pageCount && (
                        <Badge variant="outline" className="text-xs">
                          {doc.pageCount} págs
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                      <span>{formatSize(doc.sizeBytes)}</span>
                      <span>{new Date(doc.createdAt).toLocaleDateString('es-AR')}</span>
                      {doc.metadata?.author && <span>{doc.metadata.author}</span>}
                    </div>

                    {doc.errorMessage && (
                      <div className="mt-2 p-2 bg-red-500/10 border border-red-500/20 rounded text-sm text-red-600">
                        Error: {doc.errorMessage}
                      </div>
                    )}
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => { /* view doc */ }}>
                        <Eye className="h-4 w-4 mr-2" /> Ver contenido
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => { /* download */ }}>
                        <Download className="h-4 w-4 mr-2" /> Descargar
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {doc.status === 'failed' && (
                        <DropdownMenuItem onClick={() => retryDocument(doc)}>
                          <RefreshCw className="h-4 w-4 mr-2" /> Reintentar
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onClick={() => deleteDocument(doc.id)}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="h-4 w-4 mr-2" /> Eliminar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Progress bar for processing */}
                {doc.status === 'processing' && (
                  <div className="mt-3">
                    <Progress value={50} className="h-1" />
                    <p className="text-xs text-muted-foreground mt-1 text-center">
                      Procesando: extrayendo texto, generando embeddings...
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}