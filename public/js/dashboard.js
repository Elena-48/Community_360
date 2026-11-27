// ============================================================================
// DASHBOARD ANALÍTICO EN TIEMPO REAL (FASES 5 Y 6)
// ============================================================================

let chartCanalesInstance = null;
let chartTemasInstance = null;
let chartTiposInstance = null;
let chartEtiquetasInstance = null;
let socket = null;

document.addEventListener('DOMContentLoaded', () => {
  const token = localStorage.getItem('c360_token');
  const userJson = localStorage.getItem('c360_user');

  if (!token) {
    window.location.href = 'index.html';
    return;
  }

  // Cargar usuario en barra superior
  if (userJson) {
    try {
      const user = JSON.parse(userJson);
      document.getElementById('user-name').textContent = user.username || 'Usuario';
      document.getElementById('user-role').textContent = `Rol: ${user.rol || 'docente'}`;
    } catch (e) {
      console.error('Error parseando usuario:', e);
    }
  }

  // Logout
  const btnLogout = document.getElementById('btn-logout');
  if (btnLogout) {
    btnLogout.addEventListener('click', async () => {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } catch (err) {
        console.warn('Error en logout:', err);
      }
      localStorage.removeItem('c360_token');
      localStorage.removeItem('c360_user');
      window.location.href = 'index.html';
    });
  }

  // Botón Sincronizar REST
  const btnRefresh = document.getElementById('btn-refresh');
  if (btnRefresh) {
    btnRefresh.addEventListener('click', () => {
      cargarDatosInicialesREST();
      mostrarToast('Sincronización manual', 'Datos actualizados desde PostgreSQL en Aiven.');
    });
  }

  // 1. Iniciar conexión WebSockets (Fase 5)
  iniciarWebSockets();

  // 2. Carga inicial de datos históricos vía REST (Fase 6)
  cargarDatosInicialesREST();
});

// ============================================================================
// FASE 5: COMUNICACIÓN BIDIRECCIONAL WEBSOCKETS (SOCKET.IO)
// ============================================================================
function iniciarWebSockets() {
  const statusBadge = document.getElementById('ws-status');
  const statusText = document.getElementById('ws-status-text');

  if (typeof io === 'undefined') {
    console.error('Socket.io client library not loaded.');
    if (statusText) statusText.textContent = 'WebSockets no disponible';
    return;
  }

  socket = io();

  socket.on('connect', () => {
    console.log('[WebSocket] Conectado exitosamente con ID:', socket.id);
    if (statusBadge) {
      statusBadge.className = 'ws-status-badge online';
      statusText.textContent = '🟢 WebSockets: Conectado en Tiempo Real';
    }
  });

  socket.on('disconnect', () => {
    console.warn('[WebSocket] Desconectado del servidor.');
    if (statusBadge) {
      statusBadge.className = 'ws-status-badge offline';
      statusText.textContent = '🔴 WebSockets: Desconectado';
    }
  });

  // Evento reactivo: Interacción Creada desde Postman
  socket.on('interaccion_creada', (nuevaInteraccion) => {
    console.log('[WebSocket Event] interaccion_creada:', nuevaInteraccion);
    mostrarToast('⚡ [Postman] Nueva Interacción Creada', `ID: ${nuevaInteraccion.id_interaccion} en ${nuevaInteraccion.canal}`);
    
    // 1. Agregar fila al inicio de la tabla
    agregarFilaTabla(nuevaInteraccion, 'created');

    // 2. Recalcular métricas dinámicas
    actualizarKpisEnTiempoReal(+1, parseFloat(nuevaInteraccion.sentimiento));

    // 3. Refrescar gráficas
    refrescarGraficasREST();
  });

  // Evento reactivo: Interacción Actualizada desde Postman
  socket.on('interaccion_actualizada', (interaccionModificada) => {
    console.log('[WebSocket Event] interaccion_actualizada:', interaccionModificada);
    mostrarToast('✏️ [Postman] Interacción Modificada', `ID: ${interaccionModificada.id_interaccion} actualizada.`);
    actualizarFilaTabla(interaccionModificada);
    refrescarGraficasREST();
  });

  // Evento reactivo: Interacción Eliminada desde Postman
  socket.on('interaccion_eliminada', ({ id_interaccion }) => {
    console.log('[WebSocket Event] interaccion_eliminada:', id_interaccion);
    mostrarToast('🗑️ [Postman] Interacción Eliminada', `ID: ${id_interaccion} fue removida.`);
    removerFilaTabla(id_interaccion);
    actualizarKpisEnTiempoReal(-1);
    refrescarGraficasREST();
  });
}

// Toast de notificación en pantalla
function mostrarToast(titulo, mensaje) {
  const toast = document.getElementById('ws-toast');
  const toastTitle = document.getElementById('toast-title');
  const toastMsg = document.getElementById('toast-msg');

  if (!toast) return;

  toastTitle.textContent = titulo;
  toastMsg.textContent = mensaje;
  toast.classList.remove('hidden');
  toast.classList.add('visible');

  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.classList.add('hidden'), 300);
  }, 4000);
}

// ============================================================================
// FASE 6: CARGA HISTÓRICA REST & CHART.JS
// ============================================================================
async function cargarDatosInicialesREST() {
  const token = localStorage.getItem('c360_token');
  const headers = { 'Authorization': `Bearer ${token}` };

  try {
    // 1. Cargar KPIs
    const kpiRes = await fetch('/api/stats/kpis', { headers });
    if (kpiRes.status === 401 || kpiRes.status === 403) {
      cerrarSesionPorInvalidez();
      return;
    }
    const kpiJson = await kpiRes.json();
    if (kpiJson.success) {
      renderKpis(kpiJson.data);
    }

    // 2. Cargar Gráfico de Canales
    const canalesRes = await fetch('/api/stats/canales', { headers });
    const canalesJson = await canalesRes.json();
    if (canalesJson.success) {
      renderChartCanales(canalesJson.data);
    }

    // 3. Cargar Gráfico de Temas
    const temasRes = await fetch('/api/stats/temas', { headers });
    const temasJson = await temasRes.json();
    if (temasJson.success) {
      renderChartTemas(temasJson.data);
    }

    // 4. Cargar Gráfico de Tipos
    const tiposRes = await fetch('/api/stats/tipos', { headers });
    const tiposJson = await tiposRes.json();
    if (tiposJson.success) {
      renderChartTipos(tiposJson.data);
    }

    // 5. Cargar Gráfico de Etiquetas
    const etiquetasRes = await fetch('/api/stats/etiquetas', { headers });
    const etiquetasJson = await etiquetasRes.json();
    if (etiquetasJson.success) {
      renderChartEtiquetas(etiquetasJson.data);
    }

    // 6. Cargar Tabla de Interacciones
    const interRes = await fetch('/api/interacciones?limit=15', { headers });
    const interJson = await interRes.json();
    if (interJson.success) {
      renderTabla(interJson.data);
    }

  } catch (error) {
    console.error('Error cargando datos analíticos:', error);
  }
}

// Actualiza silenciosamente los gráficos tras un evento de WebSocket
async function refrescarGraficasREST() {
  const token = localStorage.getItem('c360_token');
  const headers = { 'Authorization': `Bearer ${token}` };

  try {
    const [canalesRes, temasRes, tiposRes, etiquetasRes] = await Promise.all([
      fetch('/api/stats/canales', { headers }),
      fetch('/api/stats/temas', { headers }),
      fetch('/api/stats/tipos', { headers }),
      fetch('/api/stats/etiquetas', { headers })
    ]);

    const [canalesData, temasData, tiposData, etiquetasData] = await Promise.all([
      canalesRes.json(),
      temasRes.json(),
      tiposRes.json(),
      etiquetasRes.json()
    ]);

    if (canalesData.success) updateChartData(chartCanalesInstance, canalesData.data.map(d => d.canal), canalesData.data.map(d => d.total));
    if (temasData.success) updateChartData(chartTemasInstance, temasData.data.map(d => formatearTema(d.tema)), temasData.data.map(d => d.total));
    if (tiposData.success) updateChartData(chartTiposInstance, tiposData.data.map(d => formatearTema(d.tipo)), tiposData.data.map(d => d.total));
    if (etiquetasData.success) updateChartData(chartEtiquetasInstance, etiquetasData.data.map(d => d.etiqueta), etiquetasData.data.map(d => d.total));

  } catch (err) {
    console.warn('Error refrescando gráficas tras evento WebSocket:', err);
  }
}

function updateChartData(chart, labels, data) {
  if (!chart) return;
  chart.data.labels = labels;
  chart.data.datasets[0].data = data;
  chart.update('active');
}

// ============================================================================
// RENDERIZADO DE KPIS Y GRÁFICOS (CHART.JS)
// ============================================================================
function renderKpis(data) {
  const { total_usuarios, total_interacciones, total_cuarentena, sentimiento_promedio } = data;
  document.getElementById('kpi-usuarios').textContent = Number(total_usuarios).toLocaleString();
  document.getElementById('kpi-interacciones').textContent = Number(total_interacciones).toLocaleString();
  document.getElementById('kpi-cuarentena').textContent = Number(total_cuarentena).toLocaleString();

  const sentElem = document.getElementById('kpi-sentimiento');
  sentElem.textContent = (sentimiento_promedio > 0 ? '+' : '') + sentimiento_promedio;
  sentElem.style.color = sentimiento_promedio >= 0 ? '#10b981' : '#ef4444';
}

function actualizarKpisEnTiempoReal(deltaInteracciones, nuevoSentimiento = null) {
  const elem = document.getElementById('kpi-interacciones');
  if (elem) {
    let current = parseInt(elem.textContent.replace(/,/g, ''), 10) || 0;
    elem.textContent = Number(current + deltaInteracciones).toLocaleString();
    
    // Efecto visual de pulso reactivo
    const card = document.getElementById('card-interacciones');
    if (card) {
      card.classList.add('pulse-green');
      setTimeout(() => card.classList.remove('pulse-green'), 1200);
    }
  }
}

// 1. Gráfico de Barras: Canales
function renderChartCanales(data) {
  const ctx = document.getElementById('chart-canales');
  if (!ctx) return;

  if (chartCanalesInstance) chartCanalesInstance.destroy();

  const labels = data.map(d => d.canal);
  const values = data.map(d => d.total);

  chartCanalesInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Total de Interacciones',
        data: values,
        backgroundColor: [
          'rgba(59, 130, 246, 0.85)',
          'rgba(168, 85, 247, 0.85)',
          'rgba(16, 185, 129, 0.85)',
          'rgba(245, 158, 11, 0.85)',
          'rgba(239, 68, 68, 0.85)',
          'rgba(14, 165, 233, 0.85)'
        ],
        borderColor: '#1e293b',
        borderWidth: 2,
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { family: 'Inter', size: 13 },
          bodyFont: { family: 'Inter', size: 12 },
          padding: 10,
          cornerRadius: 8
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(51, 65, 85, 0.4)' },
          ticks: { color: '#94a3b8', font: { family: 'Inter' } }
        },
        x: {
          grid: { display: false },
          ticks: { color: '#cbd5e1', font: { family: 'Inter', weight: 600 } }
        }
      }
    }
  });
}

// 2. Gráfico de Dona: Temas
function renderChartTemas(data) {
  const ctx = document.getElementById('chart-temas');
  if (!ctx) return;

  if (chartTemasInstance) chartTemasInstance.destroy();

  const labels = data.map(d => formatearTema(d.tema));
  const values = data.map(d => d.total);

  chartTemasInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: [
          '#3b82f6',
          '#10b981',
          '#f59e0b',
          '#8b5cf6',
          '#ec4899',
          '#06b6d4',
          '#f97316',
          '#64748b'
        ],
        borderWidth: 3,
        borderColor: '#1e293b'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: {
            color: '#cbd5e1',
            font: { family: 'Inter', size: 11 },
            boxWidth: 12,
            padding: 10
          }
        }
      },
      cutout: '68%'
    }
  });
}

// 3. Gráfico Polar / Pie: Tipos de Interacción
function renderChartTipos(data) {
  const ctx = document.getElementById('chart-tipos');
  if (!ctx) return;

  if (chartTiposInstance) chartTiposInstance.destroy();

  const labels = data.map(d => formatearTema(d.tipo));
  const values = data.map(d => d.total);

  chartTiposInstance = new Chart(ctx, {
    type: 'polarArea',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: [
          'rgba(59, 130, 246, 0.75)',
          'rgba(16, 185, 129, 0.75)',
          'rgba(245, 158, 11, 0.75)',
          'rgba(139, 92, 246, 0.75)',
          'rgba(239, 68, 68, 0.75)'
        ],
        borderColor: '#1e293b',
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: '#cbd5e1', font: { family: 'Inter', size: 11 } }
        }
      },
      scales: {
        r: {
          grid: { color: 'rgba(51, 65, 85, 0.4)' },
          ticks: { display: false }
        }
      }
    }
  });
}

// 4. Gráfico de Barras Horizontales: Top Etiquetas
function renderChartEtiquetas(data) {
  const ctx = document.getElementById('chart-etiquetas');
  if (!ctx) return;

  if (chartEtiquetasInstance) chartEtiquetasInstance.destroy();

  const labels = data.map(d => '#' + d.etiqueta);
  const values = data.map(d => d.total);

  chartEtiquetasInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        axis: 'y',
        label: 'Apariciones',
        data: values,
        backgroundColor: 'rgba(56, 189, 248, 0.8)',
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: 'rgba(51, 65, 85, 0.4)' },
          ticks: { color: '#94a3b8' }
        },
        y: {
          grid: { display: false },
          ticks: { color: '#f1f5f9', font: { family: 'Inter', weight: 600 } }
        }
      }
    }
  });
}

// ============================================================================
// MANEJO DE TABLA DINÁMICA
// ============================================================================
function renderTabla(data) {
  const tbody = document.getElementById('interacciones-tbody');
  if (!tbody) return;

  if (data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay registros cargados.</td></tr>';
    return;
  }

  tbody.innerHTML = data.map(i => generarFilaHTML(i)).join('');
}

function generarFilaHTML(i) {
  const sentClass = i.sentimiento > 0.1 ? 'pos' : (i.sentimiento < -0.1 ? 'neg' : 'neu');
  const tagsHtml = i.etiquetas 
    ? i.etiquetas.split(',').map(t => `<span class="tag-pill">${t.trim()}</span>`).join('') 
    : '<span class="text-muted">-</span>';

  return `
    <tr id="row-${i.id_interaccion}">
      <td><code>${i.id_interaccion}</code></td>
      <td><strong>${i.alias_usuario || i.id_usuario}</strong></td>
      <td><span class="channel-badge">${i.canal}</span></td>
      <td>${i.tipo}</td>
      <td>${formatearTema(i.tema)}</td>
      <td title="${i.texto || ''}">${truncarTexto(i.texto || '<em>[Sin texto]</em>', 42)}</td>
      <td><span class="sentiment-badge ${sentClass}">${i.sentimiento}</span></td>
      <td>${tagsHtml}</td>
    </tr>
  `;
}

function agregarFilaTabla(item) {
  const tbody = document.getElementById('interacciones-tbody');
  if (!tbody) return;

  const temp = document.createElement('tbody');
  temp.innerHTML = generarFilaHTML(item);
  const newRow = temp.firstElementChild;
  newRow.classList.add('row-flash-green');

  if (tbody.firstElementChild && tbody.firstElementChild.id) {
    tbody.insertBefore(newRow, tbody.firstElementChild);
  } else {
    tbody.innerHTML = '';
    tbody.appendChild(newRow);
  }

  // Quitar el brillo verde después de 3 segundos
  setTimeout(() => {
    newRow.classList.remove('row-flash-green');
  }, 3000);
}

function actualizarFilaTabla(item) {
  const row = document.getElementById(`row-${item.id_interaccion}`);
  if (!row) return;

  const temp = document.createElement('tbody');
  temp.innerHTML = generarFilaHTML(item);
  const updatedRow = temp.firstElementChild;
  updatedRow.classList.add('row-flash-yellow');

  row.replaceWith(updatedRow);
  setTimeout(() => {
    updatedRow.classList.remove('row-flash-yellow');
  }, 3000);
}

function removerFilaTabla(id) {
  const row = document.getElementById(`row-${id}`);
  if (!row) return;
  row.classList.add('row-fade-out');
  setTimeout(() => row.remove(), 600);
}

function formatearTema(tema) {
  if (!tema) return 'General';
  return tema.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function truncarTexto(str, max) {
  if (!str) return '';
  return str.length > max ? str.substring(0, max) + '...' : str;
}

function cerrarSesionPorInvalidez() {
  localStorage.removeItem('c360_token');
  localStorage.removeItem('c360_user');
  alert('Su sesión ha expirado o el token es inválido. Inicie sesión nuevamente.');
  window.location.href = 'index.html';
}
