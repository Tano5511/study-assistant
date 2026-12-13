-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Enable full-text search extensions
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

-- Create custom types
CREATE TYPE document_status AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE chunk_source_type AS ENUM ('pdf', 'docx', 'txt', 'md', 'url', 'youtube', 'audio');

-- Notebooks (cada materia / proyecto de estudio)
CREATE TABLE notebooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    subject VARCHAR(100), -- ej: "Contabilidad II", "Derecho Societario"
    semester VARCHAR(50), -- ej: "2024-2", "2025-1"
    color VARCHAR(7) DEFAULT '#3B82F6', -- hex para UI
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Documents (archivos subidos al notebook)
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notebook_id UUID NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    filename VARCHAR(500) NOT NULL,
    original_name VARCHAR(500) NOT NULL,
    source_type chunk_source_type NOT NULL,
    source_url TEXT, -- para URLs/YouTube
    mime_type VARCHAR(100),
    size_bytes BIGINT,
    page_count INTEGER,
    status document_status DEFAULT 'pending',
    error_message TEXT,
    metadata JSONB DEFAULT '{}', -- autor, fecha, tags, etc.
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Chunks (fragmentos de texto con embeddings)
CREATE TABLE chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    notebook_id UUID NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    token_count INTEGER NOT NULL,
    page_number INTEGER, -- para PDFs
    section_title VARCHAR(500), -- header detectado (## Título)
    position INTEGER NOT NULL, -- orden en el documento
    metadata JSONB DEFAULT '{}', -- keywords, entities, etc.
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Embeddings (vector + metadata para búsqueda híbrida)
CREATE TABLE embeddings (
    chunk_id UUID PRIMARY KEY REFERENCES chunks(id) ON DELETE CASCADE,
    embedding VECTOR(1536), -- text-embedding-3-small = 1536 dims
    -- Para búsqueda full-text (BM25)
    content_tsv TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('spanish', chunks.content)
    ) STORED,
    created_at TIMESTAMPTZ DEFAULT NOW()
) WITH (fillfactor = 90);

-- Chat sessions
CREATE TABLE chats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notebook_id UUID NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    title VARCHAR(500) DEFAULT 'Nueva conversación',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Messages
CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_id UUID NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
    content TEXT NOT NULL,
    citations JSONB DEFAULT '[]', -- [{chunk_id, doc_id, page, snippet, score}]
    metadata JSONB DEFAULT '{}', -- tokens, model, latency, tools_used
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Study tools generated content
CREATE TABLE study_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notebook_id UUID NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    chat_id UUID REFERENCES chats(id) ON DELETE SET NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN (
        'flashcards', 'summary', 'quiz', 'mindmap', 'business_plan',
        'financial_calc', 'legal_ref', 'kpi_dashboard', 'audio_script'
    )),
    title VARCHAR(500) NOT NULL,
    content JSONB NOT NULL, -- estructura según type
    source_chunks UUID[] DEFAULT '{}', -- chunks usados para generar
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audio generations
CREATE TABLE audio_generations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notebook_id UUID NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    study_material_id UUID REFERENCES study_materials(id) ON DELETE SET NULL,
    title VARCHAR(500) NOT NULL,
    script TEXT NOT NULL,
    audio_url TEXT, -- path to generated MP3
    duration_seconds INTEGER,
    voice_config JSONB DEFAULT '{}', -- speaker config
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes para performance
CREATE INDEX idx_documents_notebook ON documents(notebook_id);
CREATE INDEX idx_chunks_document ON chunks(document_id);
CREATE INDEX idx_chunks_notebook ON chunks(notebook_id);
CREATE INDEX idx_embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);
CREATE INDEX idx_embeddings_fts ON embeddings USING GIN (content_tsv);
CREATE INDEX idx_chats_notebook ON chats(notebook_id);
CREATE INDEX idx_messages_chat ON messages(chat_id);
CREATE INDEX idx_study_materials_notebook ON study_materials(notebook_id);
CREATE INDEX idx_audio_notebook ON audio_generations(notebook_id);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER update_notebooks_updated_at BEFORE UPDATE ON notebooks FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_documents_updated_at BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER update_chats_updated_at BEFORE UPDATE ON chats FOR EACH ROW EXECUTE FUNCTION update_updated_at();