'use client';

import { useState } from 'react';
import Link from 'next/navigation';
import { Plus, FolderOpen, BookOpen, Trash2, Edit, Search, Settings, Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';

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

const SUBJECT_COLORS = [
  '#3B82F6', // Azul - Contabilidad
  '#059669', // Verde - Derecho
  '#EA580C', // Naranja - Finanzas
  '#DC2626', // Rojo - Marketing
  '#7C3AED', // Violeta - RRHH
  '#0891B2', // Cyan - Economía
  '#DB2777', // Pink - Emprendedurismo
  '#65A30D', // Lime - Estrategia
];

export default function Dashboard() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newNotebook, setNewNotebook] = useState({ name: '', subject: '', semester: '', color: SUBJECT_COLORS[0] });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: '', subject: '', semester: '', color: SUBJECT_COLORS[0] });

  // Cargar notebooks
  const fetchNotebooks = async () => {
    try {
      const res = await fetch('/api/notebooks');
      const data = await res.json();
      if (data.success) {
        setNotebooks(data.data);
      }
    } catch (error) {
      toast.error('Error cargando notebooks');
    } finally {
      setLoading(false);
    }
  };

  // Crear notebook
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNotebook.name.trim()) return;

    setCreating(true);
    try {
      const res = await fetch('/api/notebooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newNotebook),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Notebook creado');
        setNewNotebook({ name: '', subject: '', semester: '', color: SUBJECT_COLORS[0] });
        fetchNotebooks();
      } else {
        toast.error(data.error || 'Error creando notebook');
      }
    } catch {
      toast.error('Error de conexión');
    } finally {
      setCreating(false);
    }
  };

  // Eliminar notebook
  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este notebook y todo su contenido?')) return;

    try {
      const res = await fetch(`/api/notebooks/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast.success('Notebook eliminado');
        fetchNotebooks();
      } else {
        toast.error(data.error || 'Error eliminando');
      }
    } catch {
      toast.error('Error de conexión');
    }
  };

  // Editar notebook
  const handleEdit = async (id: string) => {
    if (!editForm.name.trim()) return;

    try {
      const res = await fetch(`/api/notebooks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Notebook actualizado');
        setEditingId(null);
        fetchNotebooks();
      } else {
        toast.error(data.error || 'Error actualizando');
      }
    } catch {
      toast.error('Error de conexión');
    }
  };

  // Formatear fecha
  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur sticky top-0 z-40">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BookOpen className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">Study Assistant</h1>
            <span className="text-sm text-muted-foreground px-2 py-0.5 rounded bg-primary/10 text-primary">
              PyMEs
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => fetchNotebooks()}>
              <Search className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon">
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        {/* Crear Notebook */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5" />
              Nuevo Notebook de Estudio
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <Input
                  placeholder="Nombre del notebook (ej: Contabilidad II - 2024)"
                  value={newNotebook.name}
                  onChange={(e) => setNewNotebook({ ...newNotebook, name: e.target.value })}
                  disabled={creating}
                />
              </div>
              <div>
                <Input
                  placeholder="Materia (opcional)"
                  value={newNotebook.subject}
                  onChange={(e) => setNewNotebook({ ...newNotebook, subject: e.target.value })}
                />
              </div>
              <div>
                <Input
                  placeholder="Cuatrimestre (ej: 2024-2)"
                  value={newNotebook.semester}
                  onChange={(e) => setNewNotebook({ ...newNotebook, semester: e.target.value })}
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={creating || !newNotebook.name.trim()}>
                  {creating ? 'Creando...' : 'Crear Notebook'}
                </Button>
              </div>
            </form>

            {/* Selector de color */}
            <div className="mt-4 flex items-center gap-2 flex-wrap">
              <span className="text-sm text-muted-foreground">Color:</span>
              {SUBJECT_COLORS.map((color) => (
                <button
                  key={color}
                  onClick={() => setNewNotebook({ ...newNotebook, color })}
                  className={`w-6 h-6 rounded-full border-2 transition-all ${
                    newNotebook.color === color ? 'border-foreground scale-110' : 'border-transparent hover:border-muted-foreground/50'
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`Color ${color}`}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Lista de Notebooks */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i} className="animate-pulse">
                <CardContent className="pt-6">
                  <div className="h-4 bg-muted rounded w-3/4 mb-3" />
                  <div className="h-3 bg-muted rounded w-1/2 mb-2" />
                  <div className="h-3 bg-muted rounded w-1/3" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : notebooks.length === 0 ? (
          <div className="text-center py-16">
            <BookOpen className="h-16 w-16 mx-auto text-muted-foreground/50 mb-4" />
            <h2 className="text-xl font-semibold mb-2">No hay notebooks aún</h2>
            <p className="text-muted-foreground mb-6">
              Crea tu primer notebook para empezar a subir apuntes, PDFs y documentos de estudio.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {notebooks.map((notebook) => (
              <Card
                key={notebook.id}
                className="relative overflow-hidden transition-shadow hover:shadow-lg"
                style={{
                  borderLeft: `4px solid ${notebook.color}`,
                }}
              >
                <CardContent className="pt-6">
                  {/* Header del card */}
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="h-5 w-5 text-muted-foreground" />
                      <h3 className="font-semibold text-lg truncate max-w-[200px]">
                        {notebook.name}
                      </h3>
                    </div>
                    {editingId === notebook.id ? (
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" onClick={() => handleEdit(notebook.id)}>
                          <Check className="h-4 w-4 text-green-600" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setEditingId(null)}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setEditForm({
                                name: notebook.name,
                                subject: notebook.subject || '',
                                semester: notebook.semester || '',
                                color: notebook.color,
                              });
                              setEditingId(notebook.id);
                            }}
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDelete(notebook.id)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>

                  {/* Formulario de edición */}
                  {editingId === notebook.id && (
                    <form
                      onSubmit={(e) => { e.preventDefault(); handleEdit(notebook.id); }}
                      className="space-y-2 mb-4 p-3 bg-muted/50 rounded-lg"
                    >
                      <Input
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        className="mb-2"
                        autoFocus
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          placeholder="Materia"
                          value={editForm.subject}
                          onChange={(e) => setEditForm({ ...editForm, subject: e.target.value })}
                        />
                        <Input
                          placeholder="Cuatrimestre"
                          value={editForm.semester}
                          onChange={(e) => setEditForm({ ...editForm, semester: e.target.value })}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        {SUBJECT_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setEditForm({ ...editForm, color })}
                            className={`w-5 h-5 rounded-full border-2 ${
                              editForm.color === color ? 'border-foreground scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </form>
                  )}

                  {/* Metadatos */}
                  <div className="flex items-center gap-4 text-sm text-muted-foreground mb-3">
                    {notebook.subject && (
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-primary/10 text-primary">
                        {notebook.subject}
                      </span>
                    )}
                    {notebook.semester && (
                      <span className="px-2 py-0.5 rounded bg-secondary">
                        {notebook.semester}
                      </span>
                    )}
                  </div>

                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-2 text-center py-3 border-t">
                    <div>
                      <div className="text-2xl font-bold text-primary">{notebook.stats?.documents || 0}</div>
                      <div className="text-xs text-muted-foreground">Docs</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-green-600">{notebook.stats?.chunks || 0}</div>
                      <div className="text-xs text-muted-foreground">Chunks</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-orange-500">{notebook.stats?.chats || 0}</div>
                      <div className="text-xs text-muted-foreground">Chats</div>
                    </div>
                  </div>

                  {/* Fecha */}
                  <div className="mt-3 text-xs text-muted-foreground">
                    Actualizado: {formatDate(notebook.updatedAt)}
                  </div>

                  {/* Link al notebook */}
                  <Link href={`/notebook/${notebook.id}`} className="absolute inset-0" />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

// Iconos faltantes
import { MoreHorizontal, Check, X } from 'lucide-react';