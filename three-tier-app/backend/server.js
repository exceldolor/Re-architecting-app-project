require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'appuser',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'notesdb',
  // RDS: set DB_SSL=true (use the RDS CA bundle in production)
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

const app = express();
app.use(express.json());

app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok' }); }
  catch (e) { res.status(500).json({ status: 'db_error' }); }
});

app.get('/api/notes', async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, text, created_at FROM notes ORDER BY id DESC');
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Failed to fetch notes' }); }
});

app.post('/api/notes', async (req, res) => {
  const text = (req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'text is required' });
  try {
    const { rows } = await pool.query('INSERT INTO notes (text) VALUES ($1) RETURNING *', [text]);
    res.status(201).json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Failed to save note' }); }
});

(async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS notes (
    id SERIAL PRIMARY KEY, text TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`);
  const port = process.env.PORT || 3000;
  app.listen(port, '0.0.0.0', () => console.log(`API listening on ${port}`));
})().catch(err => { console.error('Startup failed:', err); process.exit(1); });
