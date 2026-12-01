#!/usr/bin/env node
/**
 * Migrate local SQLite data (data/timeline.db) into MongoDB.
 *
 * Usage:
 *   MONGODB_URI="mongodb+srv://..." node scripts/migrate-sqlite-to-mongo.mjs
 *   (or set MONGODB_URI in .env.local / .env and run: npm run migrate:mongo)
 */

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { MongoClient } from 'mongodb';

const DEFAULT_DB_NAME = 'timeline_dashboard';
const DEFAULT_TITLE_BOX = {
  x: 28,
  y: 0.6,
  width: 44,
  fontSize: 18,
  bgColor: '#0F172A',
  textColor: '#FFFFFF',
  align: 'center',
};

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function resolveMongoDbName(uri, envDbName) {
  const override = (envDbName ?? '').trim();
  if (override) return override;

  const trimmedUri = (uri ?? '').trim();
  if (trimmedUri) {
    try {
      const parsed = new URL(trimmedUri);
      const segment = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (segment) {
        const decoded = decodeURIComponent(segment).trim();
        if (decoded) return decoded;
      }
    } catch {
      const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?#]+)/i.exec(trimmedUri);
      if (match?.[1]) {
        const decoded = decodeURIComponent(match[1]).trim();
        if (decoded) return decoded;
      }
    }
  }
  return DEFAULT_DB_NAME;
}

function normalizeItemType(raw) {
  return raw === 'range' || raw === 'meeting' || raw === 'normal' ? raw : 'normal';
}

function normalizeVerticalAlign(raw) {
  return raw === 'top' || raw === 'middle' || raw === 'bottom' ? raw : 'middle';
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function main() {
  const cwd = process.cwd();
  loadEnvFile(path.join(cwd, '.env.local'));
  loadEnvFile(path.join(cwd, '.env'));

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.error(
      'Error: MONGODB_URI is not set.\n\n' +
        'Usage:\n' +
        '  MONGODB_URI="mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/timeline_dashboard?retryWrites=true&w=majority" \\\n' +
        '    node scripts/migrate-sqlite-to-mongo.mjs\n\n' +
        'Or put MONGODB_URI in .env.local and run:\n' +
        '  npm run migrate:mongo'
    );
    process.exit(1);
  }

  const dbPath = path.join(cwd, 'data', 'timeline.db');
  if (!fs.existsSync(dbPath)) {
    console.error(`Error: Local SQLite database not found at ${dbPath}`);
    process.exit(1);
  }

  const sqlite = new Database(dbPath, { readonly: true });
  let boardRow;
  let projectRows;
  let itemRows;

  try {
    boardRow = sqlite.prepare('SELECT * FROM board_settings WHERE id = 1').get();
    if (!boardRow) {
      console.error('Error: board_settings row (id = 1) not found in local SQLite DB.');
      process.exit(1);
    }
    projectRows = sqlite
      .prepare('SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC, id ASC')
      .all();
    itemRows = sqlite
      .prepare(
        'SELECT * FROM timeline_items ORDER BY start_month ASC, sort_order ASC, created_at ASC, id ASC'
      )
      .all();
  } finally {
    sqlite.close();
  }

  const dbName = resolveMongoDbName(uri, process.env.MONGODB_DB_NAME);
  const now = new Date().toISOString();

  const boardDoc = {
    _id: 'default',
    title: boardRow.title ?? '',
    leftHeader: boardRow.left_header ?? 'Timeline',
    rightHeader: boardRow.right_header ?? 'ข้อมูล ณ',
    months: parseJsonSafe(boardRow.months_json, []),
    notes: parseJsonSafe(boardRow.notes_json, []),
    titleBox: {
      ...DEFAULT_TITLE_BOX,
      ...parseJsonSafe(boardRow.title_box_json, {}),
    },
    pageBreaks: Array.from(
      new Set(
        parseJsonSafe(boardRow.page_breaks_json, []).filter(
          (id) => typeof id === 'string' && id.trim().length > 0
        )
      )
    ),
    updatedAt: boardRow.updated_at || now,
  };

  const projectDocs = projectRows.map((p, idx) => ({
    _id: p.id,
    id: p.id,
    sortOrder: typeof p.sort_order === 'number' ? p.sort_order : idx,
    title: p.title,
    color: p.color,
    asOfDate: p.as_of_date ?? '',
    verticalAlign: normalizeVerticalAlign(p.vertical_align),
    createdAt: p.created_at || now,
    updatedAt: p.updated_at || now,
  }));

  const itemDocs = itemRows.map((it, idx) => ({
    _id: it.id,
    id: it.id,
    projectId: it.project_id,
    startMonth: it.start_month,
    endMonth: it.end_month,
    sortOrder: typeof it.sort_order === 'number' ? it.sort_order : idx,
    dateLabel: it.date_label ?? '',
    title: it.title ?? '',
    type: normalizeItemType(it.type),
    customColor: it.custom_color ?? null,
    createdAt: it.created_at || now,
    updatedAt: it.updated_at || now,
  }));

  const client = new MongoClient(uri, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 8000,
  });

  try {
    await client.connect();
    const db = client.db(dbName);
    const boardCol = db.collection('board_settings');
    const projectsCol = db.collection('projects');
    const itemsCol = db.collection('timeline_items');

    await Promise.all([
      projectsCol.createIndex({ sortOrder: 1 }),
      itemsCol.createIndex({ projectId: 1, startMonth: 1, sortOrder: 1 }),
    ]);

    await Promise.all([itemsCol.deleteMany({}), projectsCol.deleteMany({})]);
    await boardCol.replaceOne({ _id: 'default' }, boardDoc, { upsert: true });

    if (projectDocs.length > 0) {
      await projectsCol.insertMany(projectDocs);
    }
    if (itemDocs.length > 0) {
      await itemsCol.insertMany(itemDocs);
    }

    console.log(
      `Migration complete -> MongoDB database "${dbName}": ` +
        `${projectDocs.length} projects, ${itemDocs.length} items, ${boardDoc.notes.length} notes.`
    );
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  const safeMsg = msg
    .replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[redacted-uri]')
    .replace(/\/\/[^@\s]+@/g, '//[redacted]@');
  console.error(`Migration failed: ${safeMsg}`);
  process.exit(1);
});
