const bcrypt = require('bcryptjs');
const pool = require('../config/db');
require('dotenv').config();

async function seedElena() {
  const username  = 'elena.canul';
  const plainPass = 'Scooby_123';
  const rol       = 'admin';
  const hash      = await bcrypt.hash(plainPass, 10);

  await pool.query(`
    INSERT INTO admin_usuarios (username, password_hash, rol)
    VALUES ($1, $2, $3)
    ON CONFLICT (username) DO UPDATE
      SET password_hash = EXCLUDED.password_hash,
          rol = EXCLUDED.rol;
  `, [username, hash, rol]);

  console.log('✓ Usuario elena.canul creado en Aiven.');
  await pool.end();
}
seedElena().catch(e => { console.error(e); process.exit(1); });
