require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL.split('?')[0],
  ssl: { rejectUnauthorized: false }
});

async function seedAdmin() {
  try {
    const password = 'Admin2026!';
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);

    const query = `
      INSERT INTO admin_usuarios (username, password_hash, rol)
      VALUES ($1, $2, $3)
      ON CONFLICT (username) DO UPDATE 
      SET password_hash = EXCLUDED.password_hash, rol = EXCLUDED.rol
      RETURNING id_admin, username, rol;
    `;

    const res = await pool.query(query, ['admin_comunidad', hash, 'administrador']);
    console.log('Admin user configured successfully:');
    console.log(res.rows[0]);
    console.log('Password set to: Admin2026!');
  } catch (err) {
    console.error('Error seeding admin user:', err);
  } finally {
    await pool.end();
  }
}

seedAdmin();
