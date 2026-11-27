// ============================================================================
// LÓGICA DE AUTENTICACIÓN - FRONTEND (auth.js)
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('login-form');
  const alertBox = document.getElementById('alert-box');
  const btnLogin = document.getElementById('btn-login');
  const btnSpinner = document.getElementById('btn-spinner');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const togglePasswordBtn = document.getElementById('toggle-password');
  const eyeOpen = document.getElementById('eye-icon-open');
  const eyeClosed = document.getElementById('eye-icon-closed');

  if (!loginForm) return;

  const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;

  function showAlert(message, type = 'error') {
    alertBox.textContent = message;
    alertBox.className = `alert-box ${type}`;
    alertBox.classList.remove('hidden');
  }

  function hideAlert() {
    alertBox.classList.add('hidden');
  }

  // Botón para mostrar u ocultar contraseña
  if (togglePasswordBtn && passwordInput) {
    togglePasswordBtn.addEventListener('click', () => {
      const isPassword = passwordInput.type === 'password';
      passwordInput.type = isPassword ? 'text' : 'password';
      if (eyeOpen && eyeClosed) {
        eyeOpen.classList.toggle('hidden', isPassword);
        eyeClosed.classList.toggle('hidden', !isPassword);
      }
    });
  }

  // Bloqueo en tiempo real de caracteres no permitidos en el usuario
  if (usernameInput) {
    usernameInput.addEventListener('input', () => {
      const original = usernameInput.value;
      const sanitized = original.replace(/[^a-zA-Z0-9._-]/g, '');
      if (original !== sanitized) {
        usernameInput.value = sanitized;
        showAlert('Caracteres no permitidos eliminados. Use solo letras, números, ".", "_" o "-".', 'error');
      }
    });
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      showAlert('Por favor ingrese su usuario y contraseña.');
      return;
    }

    if (!USERNAME_REGEX.test(username)) {
      showAlert('El usuario debe tener entre 3 y 50 caracteres y solo contener letras, números, puntos, guiones o guion bajo.');
      usernameInput.focus();
      return;
    }

    if (password.length < 6 || password.length > 100) {
      showAlert('La contraseña debe tener entre 6 y 100 caracteres.');
      passwordInput.focus();
      return;
    }

    if (/^\s|\s$/.test(password)) {
      showAlert('La contraseña no debe contener espacios al inicio ni al final.');
      passwordInput.focus();
      return;
    }

    // Estado cargando en el botón
    btnLogin.disabled = true;
    if (btnSpinner) btnSpinner.classList.remove('hidden');

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ username, password })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        showAlert(data.message || 'Error al autenticar. Verifique sus credenciales.', 'error');
        btnLogin.disabled = false;
        if (btnSpinner) btnSpinner.classList.add('hidden');
        return;
      }

      // Guardar token y datos del usuario en localStorage
      localStorage.setItem('c360_token', data.token);
      localStorage.setItem('c360_user', JSON.stringify(data.user));

      showAlert('¡Autenticación exitosa! Redirigiendo...', 'success');

      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 700);

    } catch (error) {
      console.error('Error de red al intentar iniciar sesión:', error);
      showAlert('No se pudo conectar con el servidor backend. Asegúrese de que esté activo.', 'error');
      btnLogin.disabled = false;
      if (btnSpinner) btnSpinner.classList.add('hidden');
    }
  });
});
