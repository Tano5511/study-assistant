import { generateAudioScript, AudioScriptResult } from './study-tools';
import { getDb } from '@/db';
import { audioGenerations } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'crypto';

// Tipos
export interface AudioGenerationOptions {
  notebookId: string;
  query: string;
  studyMaterialId?: string;
  voiceConfig?: {
    hostVoice?: string;
    expertVoice?: string;
    speed?: number;
  };
}

export interface TTSProvider {
  name: 'elevenlabs' | 'kokoro' | 'openai';
  generate(script: AudioScriptResult, options: AudioGenerationOptions): Promise<Buffer>;
}

// ElevenLabs TTS (cloud)
export class ElevenLabsTTS implements TTSProvider {
  name = 'elevenlabs' as const;
  private apiKey: string;
  private baseUrl = 'https://api.elevenlabs.io/v1';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async generate(script: AudioScriptResult, options: AudioGenerationOptions): Promise<Buffer> {
    const { hostVoice = '21m00Tcm4TlvDq8ikWAM', expertVoice = 'AZnzlk1XvdvUeBnXmlld' } = options.voiceConfig || {};

    const audioChunks: Buffer[] = [];

    for (const segment of script.segments) {
      const voiceId = segment.speaker === 'host' ? hostVoice : expertVoice;
      const response = await fetch(`${this.baseUrl}/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': this.apiKey,
          'Content-Type': 'application/json',
          'Accept': 'audio/mpeg',
        },
        body: JSON.stringify({
          text: segment.text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            style: 0.2,
            use_speaker_boost: true,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`ElevenLabs error: ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      audioChunks.push(Buffer.from(arrayBuffer));
    }

    // Concatenar MP3s (simple concat funciona para MP3 CBR)
    return Buffer.concat(audioChunks);
  }
}

// Kokoro TTS (local, ONNX)
// Requiere modelo kokoro-v0_19.onnx y vocab
export class KokoroTTS implements TTSProvider {
  name = 'kokoro' as const;
  private modelPath: string;

  constructor(modelPath: string) {
    this.modelPath = modelPath;
  }

  async generate(script: AudioScriptResult, options: AudioGenerationOptions): Promise<Buffer> {
    // Placeholder - implementar con onnxruntime-node + kokoro tokenizer
    // Ver: https://github.com/hexgrad/kokoro
    throw new Error('Kokoro TTS no implementado aún. Usar ElevenLabs o implementar local.');
  }
}

// OpenAI TTS (cloud)
export class OpenAITTS implements TTSProvider {
  name = 'openai' as const;
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async generate(script: AudioScriptResult, options: AudioGenerationOptions): Promise<Buffer> {
    const { hostVoice = 'alloy', expertVoice = 'echo' } = options.voiceConfig || {};

    const audioChunks: Buffer[] = [];

    for (const segment of script.segments) {
      const voice = segment.speaker === 'host' ? hostVoice : expertVoice;
      const response = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'tts-1-hd',
          input: segment.text,
          voice,
          speed: options.voiceConfig?.speed || 1.0,
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI TTS error: ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      audioChunks.push(Buffer.from(arrayBuffer));
    }

    return Buffer.concat(audioChunks);
  }
}

// Factory para obtener provider
export function getTTSProvider(): TTSProvider | null {
  if (process.env.ELEVENLABS_API_KEY) {
    return new ElevenLabsTTS(process.env.ELEVENLABS_API_KEY);
  }
  if (process.env.OPENAI_API_KEY) {
    return new OpenAITTS(process.env.OPENAI_API_KEY);
  }
  // if (process.env.KOKORO_MODEL_PATH) {
  //   return new KokoroTTS(process.env.KOKORO_MODEL_PATH);
  // }
  return null;
}

/**
 * Pipeline completo: Script → TTS → Guardar
 */
export async function generateAudioOverview(
  options: AudioGenerationOptions
): Promise<{ audioId: string; audioUrl: string; durationSeconds: number }> {
  const db = getDb();
  const audioId = uuidv4();

  // 1. Crear registro en BD (pending)
  await db.insert(audioGenerations).values({
    id: audioId,
    notebookId: options.notebookId,
    studyMaterialId: options.studyMaterialId,
    title: `Audio: ${options.query}`,
    script: '', // se llena después
    status: 'processing',
    voiceConfig: options.voiceConfig || {},
  });

  try {
    // 2. Generar script
    const script = await generateAudioScript(options.notebookId, options.query);

    // 3. Obtener TTS provider
    const tts = getTTSProvider();
    if (!tts) {
      throw new Error('No hay proveedor TTS configurado. Configura ELEVENLABS_API_KEY u OPENAI_API_KEY');
    }

    // 4. Generar audio
    const audioBuffer = await tts.generate(script, options);

    // 5. Guardar archivo (en producción: subir a S3/R2, devolver URL)
    // Por ahora: guardar en filesystem público
    const fs = await import('fs/promises');
    const path = await import('path');
    const publicDir = path.join(process.cwd(), 'public', 'audio');
    await fs.mkdir(publicDir, { recursive: true });
    const filename = `${audioId}.mp3`;
    const filepath = path.join(publicDir, filename);
    await fs.writeFile(filepath, audioBuffer);

    const audioUrl = `/audio/${filename}`;

    // 6. Estimar duración (aprox: 150 palabras/minuto)
    const wordCount = script.segments.reduce((sum, s) => sum + s.text.split(/\s+/).length, 0);
    const durationSeconds = Math.round((wordCount / 150) * 60);

    // 7. Actualizar BD
    await db
      .update(audioGenerations)
      .set({
        script: JSON.stringify(script),
        audioUrl,
        durationSeconds,
        status: 'completed',
      })
      .where(eq(audioGenerations.id, audioId));

    return { audioId, audioUrl, durationSeconds };
  } catch (error) {
    await db
      .update(audioGenerations)
      .set({ status: 'failed', script: String(error) })
      .where(eq(audioGenerations.id, audioId));
    throw error;
  }
}

/**
 * Obtener audios de un notebook
 */
export async function getNotebookAudios(notebookId: string) {
  const db = getDb();
  return db
    .select()
    .from(audioGenerations)
    .where(eq(audioGenerations.notebookId, notebookId))
    .orderBy(audioGenerations.createdAt);
}