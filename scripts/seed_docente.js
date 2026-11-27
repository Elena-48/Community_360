require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL.split('?')[0],
  ssl: { rejectUnauthorized: false }
});

async function seedDocente() {
  try {
    const username = 'lizandro.reyes';
    const password = 'lizandr0_reye$';
    const rol = 'docente';

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);

    const query = `
      INSERT INTO admin_usuarios (username, password_hash, rol)
      VALUES ($1, $2, $3)
      ON CONFLICT (username) DO UPDATE 
      SET password_hash = EXCLUDED.password_hash, rol = EXCLUDED.rol
      RETURNING id_admin, username, rol;
    `;

    const res = await pool.query(query, [username, hash, rol]);
    console.log('✓ Usuario docente registrado/actualizado exitosamente:');
    console.log(res.rows[0]);

    // Verificar login
    const check = await pool.query('SELECT password_hash FROM admin_usuarios WHERE username = $1;', [username]);
    const matches = await bcrypt.compare(password, check.rows[0].password_hash);
    console.log('✓ Verificación de contraseña (' + password + '):', matches ? 'CORRECTA' : 'FALLIDA');
  } catch (err) {
    console.error('Error al registrar usuario docente:', err);
  } finally {
    await pool.end();
  }
}

seedDocente();
