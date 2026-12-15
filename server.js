import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import OpenAI from 'openai';
import { GoogleGenAI } from '@google/genai';
import RunwayML from '@runwayml/sdk';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 8080);
// Vercel functions have an ephemeral writable /tmp directory. Use a local folder in development.
const storage = process.env.VERCEL ? '/tmp/ai-short-film-studio' : path.join(__dirname, 'storage');

app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan('combined'));
app.use(express.json({ limit: '18mb' }));
app.use('/media', express.static(storage));
app.use(express.static(path.join(__dirname, 'public')));

const jobs = new Map();
const openai = () => {
  if (!process.env.OPENAI_API_KEY) throw new Error('ยังไม่ได้ตั้งค่า OPENAI_API_KEY บนเซิร์ฟเวอร์');
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
};
const google = () => {
  if (!process.env.GEMINI_API_KEY) throw new Error('ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์');
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
};
const meta = () => {
  if (!process.env.META_MODEL_API_KEY) throw new Error('ยังไม่ได้ตั้งค่า META_MODEL_API_KEY บนเซิร์ฟเวอร์');
  return new OpenAI({ apiKey: process.env.META_MODEL_API_KEY, baseURL: 'https://api.meta.ai/v1' });
};
const runway = () => {
  if (!process.env.RUNWAYML_API_SECRET) throw new Error('ยังไม่ได้ตั้งค่า RUNWAYML_API_SECRET บนเซิร์ฟเวอร์');
  return new RunwayML({ apiKey: process.env.RUNWAYML_API_SECRET });
};
const safeName = (ext) => `${Date.now()}-${randomUUID()}.${ext}`;
const dataUri = (raw, mime = 'image/png') => {
  if (!raw) return null;
  if (raw.startsWith('data:')) return raw;
  return `data:${mime};base64,${raw}`;
};

app.get('/api/meta/models', async (_req, res) => {
  try {
    const client = meta();
    const result = await client.models.list();
    res.json({ status: 'connected', models: result.data.map(m => ({ id: m.id, created: m.created })) });
  } catch (err) {
    console.error('Meta models:', err);
    res.status(502).json({ status: 'error', error: err.message || 'เชื่อมต่อ Meta Model API ไม่สำเร็จ' });
  }
});

app.post('/api/meta/chat', async (req, res) => {
  try {
    const { prompt, model = 'muse-spark-1.3' } = req.body || {};
    if (!prompt?.trim()) return res.status(400).json({ error: 'กรุณาระบุคำสั่ง' });
    const client = meta();
    const response = await client.responses.create({ model, input: prompt.trim() });
    res.json({ status: 'completed', model, output: response.output_text || '' });
  } catch (err) {
    console.error('Meta chat:', err);
    res.status(502).json({ error: err.message || 'Meta Model API request failed' });
  }
});

app.post('/api/meta/image/generate', async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt?.trim()) return res.status(400).json({ error: 'กรุณาระบุ Image Prompt' });
    const client = meta();
    const result = await client.images.generate({
      model: 'muse-image-1.0',
      prompt: prompt.trim(),
      n: 1
    });
    const item = result.data?.[0];
    let buffer;
    if (item?.b64_json) buffer = Buffer.from(item.b64_json, 'base64');
    else if (item?.url) {
      const downloaded = await fetch(item.url);
      if (!downloaded.ok) throw new Error('ดาวน์โหลดภาพจาก Meta ไม่สำเร็จ');
      buffer = Buffer.from(await downloaded.arrayBuffer());
    } else throw new Error('Meta API ไม่ส่งข้อมูลภาพกลับมา');
    const filename = safeName('png');
    await mkdir(path.join(storage, 'images'), { recursive: true });
    await writeFile(path.join(storage, 'images', filename), buffer);
    res.json({ status: 'completed', provider: 'meta', model: 'muse-image-1.0', url: `/media/images/${filename}` });
  } catch (err) {
    console.error('Meta image generation:', err);
    res.status(502).json({ error: err.message || 'Meta Muse Image generation failed' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    providers: {
      metaModelApi: Boolean(process.env.META_MODEL_API_KEY),
      metaImage: Boolean(process.env.META_MODEL_API_KEY),
      openaiImage: Boolean(process.env.OPENAI_API_KEY),
      googleVideo: Boolean(process.env.GEMINI_API_KEY),
      runwayVideo: Boolean(process.env.RUNWAYML_API_SECRET)
    }
  });
});

app.post('/api/image/generate', async (req, res) => {
  try {
    const { prompt, size = '1024x1536', quality = 'high', model } = req.body || {};
    if (!prompt?.trim()) return res.status(400).json({ error: 'กรุณาระบุ Image Prompt' });
    const client = openai();
    const result = await client.images.generate({
      model: model || process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-flare',
      prompt: prompt.trim(),
      size,
      quality,
      n: 1,
      output_format: 'png'
    });
    const b64 = result.data?.[0]?.b64_json;
    if (!b64) throw new Error('ผู้ให้บริการไม่ส่งไฟล์ภาพกลับมา');
    const filename = safeName('png');
    await writeFile(path.join(storage, 'images', filename), Buffer.from(b64, 'base64'));
    res.json({ status: 'completed', provider: 'openai', url: `/media/images/${filename}` });
  } catch (err) {
    console.error('image generation:', err);
    res.status(502).json({ error: err.message || 'สร้างภาพไม่สำเร็จ' });
  }
});

app.post('/api/video/generate', async (req, res) => {
  const { provider = 'runway', prompt, imageData, imageMime = 'image/png', aspectRatio = '9:16', duration = 5 } = req.body || {};
  if (!prompt?.trim()) return res.status(400).json({ error: 'กรุณาระบุ Video Prompt' });
  if (!['google', 'runway'].includes(provider)) return res.status(400).json({ error: 'ไม่รองรับผู้ให้บริการนี้' });
  if (provider === 'google' && !imageData) return res.status(400).json({ error: 'Google image-to-video ต้องมีภาพต้นฉบับ' });
  if (provider === 'runway' && !imageData) return res.status(400).json({ error: 'Runway image-to-video ต้องมีภาพต้นฉบับ' });

  const id = randomUUID();
  jobs.set(id, { id, status: 'processing', provider, createdAt: new Date().toISOString() });
  res.status(202).json({ jobId: id, status: 'processing' });

  (async () => {
    try {
      let videoBuffer;
      if (provider === 'google') {
        // Gemini Omni EAP: image + prompt -> video. Availability is account/region/program dependent.
        const ai = google();
        const base64Image = imageData.replace(/^data:[^,]+,/, '');
        const mime = imageData.match(/^data:([^;]+);base64,/)?.[1] || imageMime;
        const interaction = await ai.interactions.create({
          model: process.env.GEMINI_VIDEO_MODEL || 'gemini-omni-1.1-eap',
          input: [
            { type: 'image', data: base64Image, mime_type: mime },
            { type: 'text', text: prompt.trim() }
          ],
          generationConfig: { videoConfig: { task: 'image_to_video' } },
          response_format: { type: 'video', aspect_ratio: aspectRatio }
        });
        if (!interaction.output_video?.data) throw new Error('Google API ไม่ส่งข้อมูลวิดีโอกลับมา หรือบัญชียังไม่มีสิทธิ์ใช้งานโมเดลนี้');
        videoBuffer = Buffer.from(interaction.output_video.data, 'base64');
      } else {
        const client = runway();
        const image = dataUri(imageData, imageMime);
        const ratio = aspectRatio === '9:16' ? '720:1280' : aspectRatio === '1:1' ? '960:960' : '1280:720';
        const task = await client.imageToVideo.create({
          model: process.env.RUNWAY_VIDEO_MODEL || 'seedance2_5',
          promptImage: image,
          promptText: prompt.trim().slice(0, 2500),
          ratio,
          duration: Math.min(10, Math.max(5, Number(duration) || 5))
        }).waitForTaskOutput();
        const outputUrl = task.output?.[0] || task.video?.url || task.output_url;
        if (!outputUrl) throw new Error('Runway task สำเร็จแต่ไม่พบ URL ของวิดีโอในผลลัพธ์');
        const downloaded = await fetch(outputUrl);
        if (!downloaded.ok) throw new Error(`ดาวน์โหลดวิดีโอจาก Runway ไม่สำเร็จ (${downloaded.status})`);
        videoBuffer = Buffer.from(await downloaded.arrayBuffer());
      }

      const filename = safeName('mp4');
      await mkdir(path.join(storage, 'videos'), { recursive: true });
      await writeFile(path.join(storage, 'videos', filename), videoBuffer);
      jobs.set(id, { ...jobs.get(id), status: 'completed', url: `/media/videos/${filename}`, completedAt: new Date().toISOString() });
    } catch (err) {
      console.error('video generation:', err);
      jobs.set(id, { ...jobs.get(id), status: 'failed', error: err.message || 'สร้างวิดีโอไม่สำเร็จ' });
    }
  })();
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'ไม่พบงานนี้' });
  res.json(job);
});

app.get('/api/config/status', (_req, res) => {
  res.json({
    image: [{ id: 'meta', label: 'Meta Muse Image', ready: Boolean(process.env.META_MODEL_API_KEY) }, { id: 'openai', label: 'OpenAI GPT Image', ready: Boolean(process.env.OPENAI_API_KEY) }],
    video: [
      { id: 'google', label: 'Google Gemini Omni', ready: Boolean(process.env.GEMINI_API_KEY) },
      { id: 'runway', label: 'Runway', ready: Boolean(process.env.RUNWAYML_API_SECRET) }
    ]
  });
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
// Vercel detects the exported Express app; local development still starts a listener.
if (!process.env.VERCEL) app.listen(PORT, () => console.log(`AI SHORT FILM STUDIO listening on :${PORT}`));

export default app;
