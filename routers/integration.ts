import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, type Request, type Response, type NextFunction } from 'express';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.dirname(__dirname);
const INTEGRATION_DIR = path.join(path.dirname(ROOT_DIR), 'integration');

const BUNDLE_INCLUDE = [
  'server.ts',
  'package.json',
  'tsconfig.json',
  'lib',
  'models',
  'routers',
  'Dockerfile',
  'render.yaml',
  '.env.example',
  'README.md',
];
const BUNDLE_SKIP_DIRS = new Set(['node_modules', 'dist', 'generated', '.git', '__pycache__']);
const BUNDLE_SKIP_FILES = new Set(['.env']);

interface IntegrationFile {
  key: string;
  filename: string;
  target_path: string;
  language: string;
  title: string;
  description: string;
  replaces: string;
  content: string;
  lines: number;
}

const CATALOG = [
  {
    key: 'component',
    filename: 'Newsletter.tsx',
    target_path: 'src/components/Newsletter.tsx',
    language: 'tsx',
    title: 'Newsletter-Komponente (Drop-in-Ersatz)',
    description:
      'Ersetzt deine bestehende Newsletter-Komponente. Behält dein Design und deine brand-Klassen, schickt die Anmeldung aber an die Newsletter-API (Double-Opt-In) und verlinkt das immer frische PDF.',
    replaces: 'Formspree-POST auf https://formspree.io/f/xqejpyol',
  },
  {
    key: 'workflow',
    filename: 'newsletter-pdf.yml',
    target_path: '.github/workflows/newsletter-pdf.yml',
    language: 'yaml',
    title: 'GitHub Action: PDF monatlich neu erzeugen',
    description:
      'Baut die Ausgabe zum Monatsanfang neu, committet public/newsletter-latest.pdf in dein Repo und kann die Ausgabe optional an alle Abonnenten senden.',
    replaces: '',
  },
  {
    key: 'readme',
    filename: 'README.md',
    target_path: 'NEWSLETTER-INTEGRATION.md',
    language: 'markdown',
    title: 'Anleitung & Checkliste',
    description: 'Alle Schritte am Stück: Secrets, VITE_NEWSLETTER_API, Resend-Domain-Verify.',
    replaces: '',
  },
];

function collectMembers(): Array<[string, string]> {
  const members: Array<[string, string]> = [];

  const walk = (absDir: string) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!BUNDLE_SKIP_DIRS.has(entry.name)) {
          walk(path.join(absDir, entry.name));
        }
      } else if (entry.isFile()) {
        if (BUNDLE_SKIP_FILES.has(entry.name) || entry.name.endsWith('.pyc')) continue;
        const absPath = path.join(absDir, entry.name);
        members.push([absPath, path.relative(ROOT_DIR, absPath)]);
      }
    }
  };

  for (const rel of BUNDLE_INCLUDE) {
    const target = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(target)) continue;
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      members.push([target, rel]);
    } else if (stat.isDirectory()) {
      walk(target);
    }
  }

  return members;
}

export const integrationRouter = Router();

integrationRouter.get('/files', (_req: Request, res: Response) => {
  const files: IntegrationFile[] = [];
  for (const entry of CATALOG) {
    const filePath = path.join(INTEGRATION_DIR, entry.filename);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf-8');
    files.push({
      ...entry,
      content,
      lines: content.split('\n').length,
    });
  }

  if (files.length === 0) {
    res.status(404).json({ detail: 'Keine Integrationsdateien gefunden.' });
    return;
  }

  res.json({
    api_base: (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    cors_open: (process.env.CORS_ORIGINS || '*').trim() === '*',
    files,
    backend_bundle_files: collectMembers().length,
  });
});

integrationRouter.get(
  '/backend-bundle',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const members = collectMembers();
      if (members.length === 0) {
        res.status(404).json({ detail: 'Backend-Quellcode nicht gefunden.' });
        return;
      }

      const zip = new JSZip();
      for (const [absPath, relPath] of members) {
        zip.file(`bvm-newsletter-api/${relPath}`, fs.readFileSync(absPath));
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="bvm-newsletter-api.zip"');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
