/**
 * ファイル I/O ユーティリティ
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'fs';
import { dirname, isAbsolute, join, relative, resolve, win32 } from 'path';
import { createHash } from 'crypto';

/**
 * push する markdown 本文を読み込む。
 * - CRLF を LF に正規化する
 * - 先頭の YAML frontmatter を除去する。frontmatter はツール向けのメタデータであり、
 *   ページ本文には含めない。
 */
export function readMarkdown(filePath: string): string {
  return stripFrontmatter(readFileSync(filePath, 'utf-8').replace(/\r\n/g, '\n'));
}

/**
 * 先頭の YAML frontmatter を除去する。
 * ファイルの 1 行目が `---` で、それ以降に閉じの `---` 単独行がある場合のみ除去
 * (本文中の水平線 `---` とは区別される。閉じが無い場合は frontmatter とみなさない)。
 */
export function stripFrontmatter(md: string): string {
  if (!md.startsWith('---\n')) return md;
  const lines = md.split('\n');
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      return lines
        .slice(i + 1)
        .join('\n')
        .replace(/^\n+/, '');
    }
  }
  return md;
}

export function writeMarkdown(filePath: string, content: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(filePath, content, 'utf-8');
}

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
};

/** Resolve an image path while ensuring existing symlinked ancestors stay under basePath. */
export function resolveImagePath(basePath: string, localPath: string): string {
  if (!localPath || localPath.includes('\0') || isAbsolute(localPath) || win32.isAbsolute(localPath) || /^[a-zA-Z]:/.test(localPath)) {
    throw new Error('画像パスが作業ディレクトリ内の相対パスではありません');
  }
  const base = realpathSync(resolve(basePath));
  const target = resolve(base, localPath);
  const inside = (path: string) => {
    const rel = relative(base, path);
    return rel === '' || (rel !== '..' && !rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(rel));
  };
  if (!inside(target)) throw new Error('画像パスが作業ディレクトリ外を指しています');

  // A target may not exist yet. Resolve the nearest existing ancestor to detect symlinks.
  let ancestor = target;
  while (!existsSync(ancestor)) {
    const parent = dirname(ancestor);
    if (parent === ancestor) throw new Error('画像パスを解決できません');
    ancestor = parent;
  }
  const realAncestor = realpathSync(ancestor);
  if (!inside(realAncestor)) throw new Error('画像パスが作業ディレクトリ外を指しています');
  return target;
}

export function readImageAsBase64(
  basePath: string,
  localPath: string,
): { data: string; mimeType: string } | null {
  let fullPath: string;
  try { fullPath = resolveImagePath(basePath, localPath); } catch { return null; }
  if (!existsSync(fullPath)) return null;
  const ext = localPath.slice(localPath.lastIndexOf('.')).toLowerCase();
  return {
    data: readFileSync(fullPath).toString('base64'),
    mimeType: MIME_MAP[ext] ?? 'application/octet-stream',
  };
}

export function saveImage(basePath: string, localPath: string, buffer: Buffer): void {
  const fullPath = resolveImagePath(basePath, localPath);
  const dir = dirname(fullPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(fullPath, buffer);
}

export function computeFileHash(basePath: string, localPath: string): string | null {
  let fullPath: string;
  try { fullPath = resolveImagePath(basePath, localPath); } catch { return null; }
  if (!existsSync(fullPath)) return null;
  const data = readFileSync(fullPath);
  return createHash('sha256').update(data).digest('hex');
}
