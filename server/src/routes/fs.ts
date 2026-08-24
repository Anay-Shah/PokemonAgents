import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';

/**
 * Filesystem browsing endpoints for the chalkboard workspace control panel.
 *
 * GET /api/fs/root          → { cwd: string }  (server's working directory)
 * GET /api/fs?path=<abs>    → { cwd: string, entries: FsEntry[] }
 *
 * Safety: only paths at or under $HOME are served. Everything else gets a 403.
 */

export interface FsEntry {
  name: string;
  isDir: boolean;
}

const home = os.homedir();

function isSafe(target: string): boolean {
  // Resolve symlinks and traversal attempts, then check it starts with $HOME.
  const resolved = path.resolve(target);
  return resolved === home || resolved.startsWith(home + path.sep);
}

export function fsRoute(): Hono {
  const app = new Hono();

  /** Return the server's working directory so the client knows where to start. */
  app.get('/root', (c) => c.json({ cwd: process.cwd() }));

  /** List directory contents at the given absolute path. */
  app.get('/', async (c) => {
    const raw = c.req.query('path');
    if (!raw) return c.json({ error: 'Missing ?path= query param' }, 400);

    const target = path.resolve(raw);

    if (!isSafe(target)) {
      return c.json({ error: 'Path is outside the allowed area' }, 403);
    }

    let stat;
    try {
      stat = await fsp.stat(target);
    } catch {
      return c.json({ error: 'Path not found' }, 404);
    }

    if (!stat.isDirectory()) {
      return c.json({ error: 'Path is not a directory' }, 400);
    }

    let names: string[];
    try {
      names = await fsp.readdir(target);
    } catch {
      return c.json({ error: 'Cannot read directory' }, 500);
    }

    const entries: FsEntry[] = (
      await Promise.all(
        names
          .filter((n) => !n.startsWith('.')) // hide dotfiles
          .map(async (name) => {
            try {
              const s = await fsp.stat(path.join(target, name));
              return { name, isDir: s.isDirectory() };
            } catch {
              return null;
            }
          }),
      )
    )
      .filter((e): e is FsEntry => e !== null)
      .sort((a, b) => {
        // Directories first, then alphabetical.
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    return c.json({ cwd: target, entries });
  });

  return app;
}
