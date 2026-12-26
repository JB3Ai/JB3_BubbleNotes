import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const VIDEOS_DIR = path.join(DATA_DIR, 'videos');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const VIDEOS_INDEX_FILE = path.join(DATA_DIR, 'videos.json');

interface PersistedStateFile {
  version: number;
  updatedAt: number;
  notes: unknown[];
  config: Record<string, unknown>;
}

interface PersistedVideoMeta {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  aspectRatio: '16:9' | '9:16';
  prompt: string;
  createdAt: number;
  sizeBytes?: number;
}

interface PendingVideoMeta {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  createdAt: number;
}

// Track prompt/aspectRatio for in-progress async video interactions so we persist metadata on completion
const pendingVideoMeta = new Map<string, PendingVideoMeta>();

// Serialized promise queues prevent overlapping atomic writes from racing on temp files
let stateWriteChain: Promise<void> = Promise.resolve();
let videosWriteChain: Promise<void> = Promise.resolve();

function enqueueStateWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = stateWriteChain.then(task, task);
  stateWriteChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function enqueueVideosWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = videosWriteChain.then(task, task);
  videosWriteChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function sanitizeVideoId(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return null;
  // Allow safe filename chars; disallow traversal sequences
  const safe = trimmed.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!safe || safe === '.' || safe === '..') return null;
  return safe;
}

function mimeToExt(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('quicktime') || lower.includes('mov')) return 'mov';
  return 'mp4';
}

async function ensureStorageDirs(): Promise<void> {
  await fsp.mkdir(VIDEOS_DIR, { recursive: true });
}

async function atomicWriteFile(targetPath: string, content: string | Buffer): Promise<void> {
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  await fsp.writeFile(tmpPath, content);
  await fsp.rename(tmpPath, targetPath);
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fsp.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') return null;
    console.error(`Failed reading JSON store ${filePath}:`, err);
    return null;
  }
}

async function loadVideosIndex(): Promise<PersistedVideoMeta[]> {
  const raw = await readJsonFile<PersistedVideoMeta[]>(VIDEOS_INDEX_FILE);
  if (!Array.isArray(raw)) return [];
  const valid: PersistedVideoMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || !item.id || !item.filename) continue;
    const safeFile = path.basename(item.filename);
    const fullPath = path.join(VIDEOS_DIR, safeFile);
    if (fs.existsSync(fullPath)) {
      valid.push({
        ...item,
        filename: safeFile,
        url: `/api/video/stream/${encodeURIComponent(item.id)}`,
      });
    }
  }
  return valid;
}

async function persistVideoAsset(params: {
  interactionId: string;
  buffer: Buffer;
  mimeType: string;
  aspectRatio: '16:9' | '9:16';
  prompt: string;
  createdAt: number;
}): Promise<PersistedVideoMeta> {
  const safeId = sanitizeVideoId(params.interactionId);
  if (!safeId) {
    throw new Error('Invalid video interaction ID.');
  }

  return enqueueVideosWrite(async () => {
    await ensureStorageDirs();
    const ext = mimeToExt(params.mimeType);
    const filename = `${safeId}.${ext}`;
    const fullPath = path.join(VIDEOS_DIR, filename);

    await atomicWriteFile(fullPath, params.buffer);

    const record: PersistedVideoMeta = {
      id: params.interactionId,
      url: `/api/video/stream/${encodeURIComponent(params.interactionId)}`,
      filename,
      mimeType: params.mimeType || 'video/mp4',
      aspectRatio: params.aspectRatio,
      prompt: params.prompt || '',
      createdAt: params.createdAt || Date.now(),
      sizeBytes: params.buffer.length,
    };

    const existing = await loadVideosIndex();
    const filtered = existing.filter((entry) => entry.id !== params.interactionId);
    const nextIndex = [record, ...filtered];
    await atomicWriteFile(VIDEOS_INDEX_FILE, JSON.stringify(nextIndex, null, 2));
    return record;
  });
}

async function findVideoById(id: string): Promise<PersistedVideoMeta | null> {
  const list = await loadVideosIndex();
  const exact = list.find((entry) => entry.id === id);
  if (exact) return exact;

  // Fallback check if filename matches sanitized ID directly
  const safeId = sanitizeVideoId(id);
  if (!safeId) return null;
  for (const ext of ['mp4', 'webm', 'mov']) {
    const filename = `${safeId}.${ext}`;
    const fullPath = path.join(VIDEOS_DIR, filename);
    if (fs.existsSync(fullPath)) {
      const mimeType =
        ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4';
      return {
        id,
        url: `/api/video/stream/${encodeURIComponent(id)}`,
        filename,
        mimeType,
        aspectRatio: '16:9',
        prompt: '',
        createdAt: Date.now(),
      };
    }
  }
  return null;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add a billing-enabled API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key')
  ) {
    return {
      status: 403,
      message:
        'Video generation with gemini-omni-1.2-flash requires a valid, billing-enabled Gemini API key in Settings > Secrets.',
    };
  }
  if (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('billing')
  ) {
    return {
      status: 429,
      message:
        'Quota or billing limit reached for gemini-omni-1.2-flash. Please select a billing-enabled Gemini API key in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message:
        'Requested video interaction or model was not found. Please verify your Gemini API configuration.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Video generation failed. Please try again.',
  };
}

async function resolveVideoBuffer(
  videoPart: { data?: string; uri?: string; mime_type?: string } | undefined
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!videoPart) return null;
  const mimeType = videoPart.mime_type || 'video/mp4';

  if (videoPart.data) {
    return {
      buffer: Buffer.from(videoPart.data, 'base64'),
      mimeType,
    };
  }

  if (videoPart.uri) {
    const apiKey = process.env.GEMINI_API_KEY || '';
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers['x-goog-api-key'] = apiKey;
    }
    const resp = await fetch(videoPart.uri, { headers });
    if (!resp.ok) {
      throw new Error(`Failed to fetch generated video asset (${resp.status}).`);
    }
    const arrayBuffer = await resp.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: resp.headers.get('content-type') || mimeType,
    };
  }

  return null;
}

async function startServer() {
  await ensureStorageDirs();

  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Load persisted notes + app config
  app.get('/api/state', async (_req, res) => {
    try {
      const saved = await readJsonFile<PersistedStateFile>(STATE_FILE);
      if (!saved || !Array.isArray(saved.notes)) {
        res.json({
          exists: false,
          version: 1,
          updatedAt: null,
          notes: [],
          config: null,
        });
        return;
      }

      res.json({
        exists: true,
        version: saved.version || 1,
        updatedAt: saved.updatedAt || null,
        notes: saved.notes,
        config: saved.config && typeof saved.config === 'object' ? saved.config : null,
      });
    } catch (err) {
      console.error('Error loading persisted state:', err);
      res.status(500).json({ error: 'Unable to read saved workspace state.' });
    }
  });

  // Atomically save notes + app config to server disk
  app.put('/api/state', async (req, res) => {
    try {
      const body = req.body as {
        notes?: unknown;
        config?: unknown;
      };

      if (!Array.isArray(body?.notes)) {
        res.status(400).json({ error: 'Invalid state payload: notes array is required.' });
        return;
      }

      const config =
        body.config && typeof body.config === 'object' && !Array.isArray(body.config)
          ? (body.config as Record<string, unknown>)
          : {};

      const updatedAt = Date.now();
      const payload: PersistedStateFile = {
        version: 1,
        updatedAt,
        notes: body.notes,
        config,
      };

      await enqueueStateWrite(async () => {
        await atomicWriteFile(STATE_FILE, JSON.stringify(payload, null, 2));
      });

      res.json({
        ok: true,
        updatedAt,
        count: body.notes.length,
      });
    } catch (err) {
      console.error('Error saving persisted state:', err);
      res.status(500).json({ error: 'Unable to persist workspace state on server.' });
    }
  });

  // List persisted generated video clips
  app.get('/api/videos', async (_req, res) => {
    try {
      const clips = await loadVideosIndex();
      res.json({
        clips: clips.map((entry) => ({
          url: entry.url,
          aspectRatio: entry.aspectRatio,
          prompt: entry.prompt,
          createdAt: entry.createdAt,
          interactionId: entry.id,
        })),
      });
    } catch (err) {
      console.error('Error listing videos:', err);
      res.status(500).json({ error: 'Unable to load saved video clips.' });
    }
  });

  // Remove a persisted video clip from disk and index
  app.delete('/api/videos/:id', async (req, res) => {
    const rawId = req.params.id;
    if (!rawId) {
      res.status(400).json({ error: 'Missing video ID.' });
      return;
    }

    try {
      const removed = await enqueueVideosWrite(async () => {
        const list = await loadVideosIndex();
        const match = list.find((entry) => entry.id === rawId);
        const nextList = list.filter((entry) => entry.id !== rawId);
        if (match) {
          const fullPath = path.join(VIDEOS_DIR, path.basename(match.filename));
          try {
            await fsp.unlink(fullPath);
          } catch (unlinkErr) {
            if ((unlinkErr as NodeJS.ErrnoException)?.code !== 'ENOENT') {
              throw unlinkErr;
            }
          }
        }
        await atomicWriteFile(VIDEOS_INDEX_FILE, JSON.stringify(nextList, null, 2));
        return Boolean(match);
      });

      res.json({ ok: true, removed });
    } catch (err) {
      console.error('Error deleting video:', err);
      res.status(500).json({ error: 'Unable to delete video clip.' });
    }
  });

  // Start Photo-to-Video generation via Gemini Interactions API (gemini-omni-1.2-flash)
  app.post('/api/video/generate', async (req, res) => {
    try {
      const { imageBase64, mimeType, prompt, aspectRatio } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        prompt?: string;
        aspectRatio?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Please upload a photo to animate.' });
        return;
      }

      const validAspectRatio: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';
      const cleanMime =
        mimeType && /^image\/(png|jpeg|jpg|webp)$/i.test(mimeType)
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/png';
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const motionPrompt =
        prompt && prompt.trim().length > 0
          ? prompt.trim()
          : 'Subtle hypnotic slow motion animation with iridescent ambient lighting and gentle fluid drift.';

      const ai = getGeminiClient();
      const createdAt = Date.now();

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: [
            {
              type: 'image',
              mime_type: cleanMime,
              data: cleanBase64,
            },
            {
              type: 'text',
              text: motionPrompt,
            },
          ],
          background: true,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: validAspectRatio,
          },
        },
        { timeout: 300000 }
      );

      pendingVideoMeta.set(interaction.id, {
        prompt: motionPrompt,
        aspectRatio: validAspectRatio,
        createdAt,
      });

      if (interaction.status === 'completed' && interaction.output_video) {
        const resolved = await resolveVideoBuffer(interaction.output_video);
        if (resolved) {
          const saved = await persistVideoAsset({
            interactionId: interaction.id,
            buffer: resolved.buffer,
            mimeType: resolved.mimeType,
            aspectRatio: validAspectRatio,
            prompt: motionPrompt,
            createdAt,
          });
          pendingVideoMeta.delete(interaction.id);
          res.json({
            interactionId: interaction.id,
            status: 'completed',
            videoUrl: saved.url,
            mimeType: saved.mimeType,
            aspectRatio: validAspectRatio,
          });
          return;
        }
      }

      res.json({
        interactionId: interaction.id,
        status: interaction.status || 'in_progress',
        aspectRatio: validAspectRatio,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Poll Photo-to-Video generation status and persist completed MP4 to disk
  app.get('/api/video/status/:id', async (req, res) => {
    const id = req.params.id;
    if (!id) {
      res.status(400).json({ error: 'Missing interaction ID.' });
      return;
    }

    const existing = await findVideoById(id);
    if (existing) {
      res.json({
        interactionId: id,
        status: 'completed',
        videoUrl: existing.url,
        mimeType: existing.mimeType,
      });
      return;
    }

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.get(id);

      if (interaction.status === 'completed') {
        const resolved = await resolveVideoBuffer(interaction.output_video);
        if (!resolved) {
          res.status(500).json({
            interactionId: id,
            status: 'failed',
            error: 'Video generation completed without a playable video stream.',
          });
          return;
        }

        const pending = pendingVideoMeta.get(id);
        const saved = await persistVideoAsset({
          interactionId: id,
          buffer: resolved.buffer,
          mimeType: resolved.mimeType,
          aspectRatio: pending?.aspectRatio || '16:9',
          prompt: pending?.prompt || '',
          createdAt: pending?.createdAt || Date.now(),
        });
        pendingVideoMeta.delete(id);

        res.json({
          interactionId: id,
          status: 'completed',
          videoUrl: saved.url,
          mimeType: saved.mimeType,
        });
        return;
      }

      if (
        interaction.status === 'failed' ||
        interaction.status === 'cancelled' ||
        interaction.status === 'budget_exceeded'
      ) {
        pendingVideoMeta.delete(id);
        res.json({
          interactionId: id,
          status: interaction.status,
          error: `Video generation ended with status: ${interaction.status}.`,
        });
        return;
      }

      res.json({
        interactionId: id,
        status: interaction.status || 'in_progress',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Stream persisted generated MP4 from disk with HTTP Range support
  app.get('/api/video/stream/:id', async (req, res) => {
    try {
      const entry = await findVideoById(req.params.id);
      if (!entry) {
        res.status(404).json({ error: 'Video clip not found on server.' });
        return;
      }

      const fullPath = path.join(VIDEOS_DIR, path.basename(entry.filename));
      let stat: fs.Stats;
      try {
        stat = await fsp.stat(fullPath);
      } catch {
        res.status(404).json({ error: 'Video file missing on server disk.' });
        return;
      }

      const total = stat.size;
      const range = req.headers.range;

      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? parseInt(match[2], 10) : total - 1;
        if (start >= total || end >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }

        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': entry.mimeType,
          'Cache-Control': 'public, max-age=86400',
        });
        fs.createReadStream(fullPath, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Content-Length': total,
        'Content-Type': entry.mimeType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      console.error('Error streaming video:', err);
      res.status(500).json({ error: 'Unable to stream video clip.' });
    }
  });

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BubbleNote server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BubbleNote server:', err);
  process.exit(1);
});
