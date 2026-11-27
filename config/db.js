const { Pool } = require('pg');
require('dotenv').config();

const connectionString = process.env.DATABASE_URL
  ? process.env.DATABASE_URL.split('?')[0]
  : '';

if (!connectionString) {
  console.error('ERROR: No se encontró la variable DATABASE_URL en el archivo .env');
}

const pool = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false
  },
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on('error', (err) => {
  console.error('Error inesperado en el pool de PostgreSQL:', err);
});

module.exports = pool;
