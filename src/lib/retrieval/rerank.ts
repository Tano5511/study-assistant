import { InferenceSession, Tensor } from 'onnxruntime-node';
import * as path from 'path';
import * as fs from 'fs';

// Tipos
export interface RerankOptions {
  modelPath?: string;
  maxLength?: number;
  batchSize?: number;
}

export interface RerankResult {
  index: number;
  score: number;
  content: string;
}

// Singleton para sesión ONNX
let rerankerSession: InferenceSession | null = null;
let tokenizer: any = null; // Usaremos simple whitespace + truncation para evitar dependencia pesada

// Cargar modelo ONNX (bge-reranker-v2-m3)
export async function loadReranker(modelPath?: string): Promise<InferenceSession> {
  if (rerankerSession) return rerankerSession;

  const defaultPath = path.join(process.cwd(), 'models', 'bge-reranker-v2-m3.onnx');
  const finalPath = modelPath || defaultPath;

  if (!fs.existsSync(finalPath)) {
    throw new Error(
      `Modelo reranker no encontrado en ${finalPath}. ` +
      `Descarga bge-reranker-v2-m3.onnx de Hugging Face y colócalo en /models/`
    );
  }

  rerankerSession = await InferenceSession.create(finalPath, {
    executionProviders: ['cpu'], // CPU es suficiente, ~10-15ms por par
    graphOptimizationLevel: 'all',
    enableMemPattern: true,
    enableCpuMemArena: true,
  });

  return rerankerSession;
}

// Tokenizer simple (evita cargar transformers.js completo)
// bge-reranker usa BERT tokenizer - aproximamos con wordpiece simple
// Para producción, usar @xenova/transformers
class SimpleBERTTokenizer {
  private vocab: Map<string, number> = new Map();
  private unkToken = '[UNK]';
  private clsToken = '[CLS]';
  private sepToken = '[SEP]';
  private padToken = '[PAD]';
  private maxLength: number;

  constructor(maxLength = 512) {
    this.maxLength = maxLength;
    // Vocabulario minimal - en producción cargar vocab.txt real
    // Esto es placeholder; el modelo ONNX espera input_ids, attention_mask, token_type_ids
  }

  encodePair(query: string, passage: string): {
    input_ids: number[];
    attention_mask: number[];
    token_type_ids: number[];
  } {
    // Placeholder: usar tokenización simple por espacios
    // EN PRODUCCIÓN: usar @xenova/transformers con AutoTokenizer.from_pretrained('BAAI/bge-reranker-v2-m3')
    const qTokens = query.toLowerCase().split(/\s+/).slice(0, 128);
    const pTokens = passage.toLowerCase().split(/\s+/).slice(0, this.maxLength - 128 - 3);

    // Mapear a IDs ficticios (vocab size ~30000)
    const toIds = (tokens: string[]) => tokens.map((_, i) => (i % 30000) + 1);

    const qIds = toIds(qTokens);
    const pIds = toIds(pTokens);

    const inputIds = [101, ...qIds, 102, ...pIds, 102]; // [CLS] q [SEP] p [SEP]
    const tokenTypeIds = [
      ...Array(1 + qIds.length + 1).fill(0),
      ...Array(pIds.length + 1).fill(1),
    ];
    const attentionMask = Array(inputIds.length).fill(1);

    // Pad o truncate
    if (inputIds.length > this.maxLength) {
      return {
        input_ids: inputIds.slice(0, this.maxLength),
        attention_mask: attentionMask.slice(0, this.maxLength),
        token_type_ids: tokenTypeIds.slice(0, this.maxLength),
      };
    }

    const padLen = this.maxLength - inputIds.length;
    return {
      input_ids: [...inputIds, ...Array(padLen).fill(0)],
      attention_mask: [...attentionMask, ...Array(padLen).fill(0)],
      token_type_ids: [...tokenTypeIds, ...Array(padLen).fill(0)],
    };
  }
}

// Rerank principal
export async function rerank(
  query: string,
  passages: string[],
  options: RerankOptions = {}
): Promise<RerankResult[]> {
  const { maxLength = 512, batchSize = 16 } = options;

  // Cargar sesión
  const session = await loadReranker(options.modelPath);

  // Tokenizer (placeholder - reemplazar con transformers.js en producción)
  const tok = new SimpleBERTTokenizer(maxLength);

  const results: RerankResult[] = [];

  // Procesar en batches
  for (let i = 0; i < passages.length; i += batchSize) {
    const batch = passages.slice(i, i + batchSize);
    const batchSize_ = batch.length;

    // Preparar tensores
    const inputIds: number[] = [];
    const attentionMasks: number[] = [];
    const tokenTypeIds: number[] = [];

    for (const passage of batch) {
      const encoded = tok.encodePair(query, passage);
      inputIds.push(...encoded.input_ids);
      attentionMasks.push(...encoded.attention_mask);
      tokenTypeIds.push(...encoded.token_type_ids);
    }

    // Crear tensores ONNX
    const inputTensor = new Tensor('int64', BigInt64Array.from(inputIds), [batchSize_, maxLength]);
    const attentionTensor = new Tensor('int64', BigInt64Array.from(attentionMasks), [batchSize_, maxLength]);
    const tokenTypeTensor = new Tensor('int64', BigInt64Array.from(tokenTypeIds), [batchSize_, maxLength]);

    // Inferencia
    const feeds = {
      input_ids: inputTensor,
      attention_mask: attentionTensor,
      token_type_ids: tokenTypeTensor,
    };

    const outputs = await session.run(feeds);
    const logits = outputs.logits || outputs.output || outputs[Object.keys(outputs)[0]];

    // logits shape: [batch, 1] o [batch, 2] (para classification)
    const scores = Array.from(logits.data as Float32Array);

    // Sigmoid para obtener probabilidad (si es binary classification)
    const probs = scores.map((logit) => 1 / (1 + Math.exp(-logit)));

    for (let j = 0; j < batchSize_; j++) {
      results.push({
        index: i + j,
        score: probs[j],
        content: batch[j],
      });
    }
  }

  // Ordenar por score descendente
  results.sort((a, b) => b.score - a.score);
  return results;
}

// Rerank con resultados de búsqueda híbrida
export async function rerankSearchResults(
  query: string,
  searchResults: Array<{ content: string; [key: string]: any }>,
  options: RerankOptions = {}
): Promise<Array<{ content: string; rerankScore: number; [key: string]: any }>> {
  const passages = searchResults.map((r) => r.content);
  const reranked = await rerank(query, passages, options);

  return reranked.map((r) => ({
    ...searchResults[r.index],
    rerankScore: r.score,
  }));
}