/**
 * Cuentas demo de KEFAI para mockups y publicidad.
 *
 * Cada perfil muestra un uso distinto de la app y un tema de color distinto.
 * Las fechas son relativas al día en que se ejecuta el seed (`d: 3` = dentro de
 * 3 días, `d: -1` = ayer), así los mockups nunca se ven desactualizados.
 *
 * Tarea: { t: título, s: estado, p: prioridad, u: urgente, d: días hasta la
 *          fecha límite, tags: [...], n: notas }
 * Estados: todo | doing | blocked | done   Prioridades: low | medium | high
 */

export const DEMO_PASSWORD = 'KefaiDemo-2026!';

export const PERSONAS = [
  {
    key: 'estudiante',
    username: 'demo.valentina',
    email: 'valentina@demo.kefai.app',
    profile: 'Valentina · Estudiante de Ingeniería',
    pitch: 'Ramos, parciales y proyecto de título en un solo lienzo, con sesiones Pomodoro para estudiar.',
    theme: 'Índigo',
    workspace: 'Semestre de primavera',
    focus: { streak: 12, todaySessions: 3, taskKey: 'calculo:0', scene: 'rocket' },
    selected: 'calculo:0',
    sections: [
      {
        key: 'universidad', title: 'Universidad', color: '#8656ad', col: 0,
        tasks: [
          { t: 'Pedir carta de recomendación al profesor guía', s: 'doing', p: 'medium', d: 5 },
        ],
        children: [
          {
            key: 'calculo', title: 'Cálculo II', color: '#b14d74',
            tasks: [
              { t: 'Estudiar integrales dobles para el parcial', s: 'doing', p: 'high', u: true, d: 2, tags: ['parcial'], n: 'Guía 4, ejercicios 1 al 18. Repasar cambio a coordenadas polares.' },
              { t: 'Resolver guía de series de potencias', s: 'todo', p: 'medium', d: 6, tags: ['guía'] },
              { t: 'Entregar control 3', s: 'done', p: 'high' },
            ],
          },
        ],
      },
      {
        key: 'programacion', title: 'Programación', color: '#3a78c2', col: 1,
        tasks: [
          { t: 'Implementar árbol AVL en Python', s: 'doing', p: 'high', d: 4, tags: ['tarea'] },
          { t: 'Leer capítulo de grafos (Cormen)', s: 'todo', p: 'low', d: 9 },
          { t: 'Subir laboratorio 5 a GitHub', s: 'done', p: 'medium' },
        ],
      },
      {
        key: 'titulo', title: 'Proyecto de título', color: '#4b8f63', col: 2,
        tasks: [
          { t: 'Definir pregunta de investigación', s: 'done', p: 'high' },
          { t: 'Revisión bibliográfica: 15 papers', s: 'doing', p: 'high', d: 10, tags: ['tesis'], n: 'Usar Zotero. Llevo 9 de 15.' },
          { t: 'Agendar reunión con la profesora guía', s: 'todo', p: 'medium', d: 3 },
          { t: 'Borrador del capítulo 1', s: 'todo', p: 'medium', d: 18 },
        ],
      },
      {
        key: 'vida', title: 'Vida personal', color: '#bf6f22', col: 1,
        tasks: [
          { t: 'Entrenamiento de vóleibol (martes y jueves)', s: 'doing', p: 'low' },
          { t: 'Cumpleaños de mamá: comprar regalo', s: 'todo', p: 'medium', d: 7 },
          { t: 'Renovar el pase escolar', s: 'done', p: 'low' },
        ],
      },
    ],
  },
  {
    key: 'freelance',
    username: 'demo.mateo',
    email: 'mateo@demo.kefai.app',
    profile: 'Mateo · Diseñador freelance',
    pitch: 'Cada cliente en su tarjeta, entregas con fecha y la administración del estudio bajo control.',
    theme: 'Terracota',
    workspace: 'Estudio Mateo Design',
    focus: { streak: 6, todaySessions: 4, taskKey: 'aroma:0', scene: 'apple' },
    selected: 'aroma:0',
    sections: [
      {
        key: 'clientes', title: 'Clientes', color: '#c0583a', col: 0,
        tasks: [
          { t: 'Enviar propuesta a 3 nuevos prospectos', s: 'doing', p: 'medium', d: 4, tags: ['ventas'] },
        ],
        children: [
          {
            key: 'aroma', title: 'Café Aroma', color: '#c0583a',
            tasks: [
              { t: 'Rebranding: presentar 3 propuestas de logotipo', s: 'doing', p: 'high', u: true, d: 1, tags: ['entrega'], n: 'Llevar mockups en taza, bolsa y fachada. Reunión a las 10:00.' },
              { t: 'Paleta de color y tipografías', s: 'done', p: 'medium' },
              { t: 'Manual de marca en PDF', s: 'todo', p: 'medium', d: 12 },
            ],
          },
          {
            key: 'lumen', title: 'Fintech Lumen', color: '#5a5fcf',
            tasks: [
              { t: 'Wireframes del onboarding', s: 'done', p: 'high' },
              { t: 'Prototipo en Figma del flujo de pagos', s: 'doing', p: 'high', d: 4, tags: ['ux'] },
              { t: 'Esperando textos legales del cliente', s: 'blocked', p: 'medium', tags: ['cliente'] },
            ],
          },
        ],
      },
      {
        key: 'portafolio', title: 'Portafolio', color: '#b14d74', col: 1,
        tasks: [
          { t: 'Publicar caso de estudio en Behance', s: 'todo', p: 'medium', d: 8, tags: ['marca personal'] },
          { t: 'Actualizar la web con 4 proyectos nuevos', s: 'doing', p: 'low', d: 15 },
          { t: 'Post en LinkedIn sobre el rebranding', s: 'todo', p: 'low', d: 5 },
        ],
      },
      {
        key: 'admin', title: 'Administración', color: '#a87d16', col: 2,
        tasks: [
          { t: 'Emitir factura a Fintech Lumen', s: 'todo', p: 'high', d: 2, tags: ['finanzas'] },
          { t: 'Pagar impuestos mensuales', s: 'todo', p: 'high', d: 6 },
          { t: 'Renovar licencia de Adobe', s: 'done', p: 'medium' },
        ],
      },
    ],
  },
  {
    key: 'startup',
    username: 'demo.camila',
    email: 'camila@demo.kefai.app',
    profile: 'Camila · Fundadora de una startup',
    pitch: 'Producto, marketing e inversionistas: la visión completa del mes en un vistazo.',
    theme: 'Océano',
    workspace: 'Nimbus · Q4',
    focus: { streak: 9, todaySessions: 2, taskKey: 'roadmap:0', scene: 'plane' },
    selected: 'roadmap:0',
    sections: [
      {
        key: 'producto', title: 'Producto', color: '#3a78c2', col: 0,
        tasks: [{ t: 'Demo day interno', s: 'todo', p: 'medium', d: 9 }],
        children: [
          {
            key: 'roadmap', title: 'Roadmap Q4', color: '#1d8a8a',
            tasks: [
              { t: 'Lanzar versión 2.0 con modo offline', s: 'doing', p: 'high', u: true, d: 3, tags: ['lanzamiento'], n: 'Checklist: QA en iOS, notas de versión, aviso a la lista de espera.' },
              { t: 'Integración con Google Calendar', s: 'todo', p: 'medium', d: 14 },
              { t: 'Encuesta de satisfacción a 200 usuarios', s: 'done', p: 'medium' },
            ],
          },
          {
            key: 'bugs', title: 'Calidad', color: '#c0583a',
            tasks: [
              { t: 'Corregir sincronización en Android', s: 'doing', p: 'high', d: 1, tags: ['bug'] },
              { t: 'Pruebas de carga del backend', s: 'blocked', p: 'medium', tags: ['infra'] },
            ],
          },
        ],
      },
      {
        key: 'marketing', title: 'Marketing', color: '#a78bfa', col: 1,
        tasks: [
          { t: 'Campaña de lanzamiento en redes', s: 'doing', p: 'high', d: 4, tags: ['lanzamiento'] },
          { t: 'Newsletter de octubre', s: 'done', p: 'medium' },
          { t: 'Alianza con comunidad de estudiantes', s: 'todo', p: 'medium', d: 11 },
        ],
      },
      {
        key: 'inversion', title: 'Inversionistas', color: '#4b8f63', col: 2,
        tasks: [
          { t: 'Actualizar el pitch deck con métricas', s: 'doing', p: 'high', d: 5, n: 'MRR +38% trimestral, retención 72% a 90 días.' },
          { t: 'Reunión con fondo Andes Ventures', s: 'todo', p: 'high', d: 8 },
          { t: 'Enviar reporte mensual', s: 'done', p: 'medium' },
        ],
      },
    ],
  },
  {
    key: 'creadora',
    username: 'demo.sofia',
    email: 'sofia@demo.kefai.app',
    profile: 'Sofía · Creadora de contenido',
    pitch: 'Calendario editorial, colaboraciones con marcas y redes, organizado por semana.',
    theme: 'Ciruela',
    workspace: 'Contenido · Sofía Makes',
    focus: { streak: 4, todaySessions: 2, taskKey: 'youtube:0', scene: 'hourglass' },
    selected: 'youtube:0',
    sections: [
      {
        key: 'youtube', title: 'YouTube', color: '#c0583a', col: 0,
        tasks: [
          { t: 'Grabar video: rutina de estudio con Pomodoro', s: 'doing', p: 'high', d: 2, tags: ['video'], n: 'Guion listo. Grabar con luz de la tarde. B-roll del escritorio.' },
          { t: 'Editar vlog de viaje a Valparaíso', s: 'todo', p: 'medium', d: 6 },
          { t: 'Miniatura y título con prueba A/B', s: 'todo', p: 'medium', d: 3 },
          { t: 'Publicar video de setup de escritorio', s: 'done', p: 'high' },
        ],
      },
      {
        key: 'redes', title: 'Instagram y TikTok', color: '#b14d74', col: 1,
        tasks: [
          { t: 'Carrusel: 5 apps de productividad', s: 'doing', p: 'medium', d: 1, tags: ['post'] },
          { t: '3 reels de la semana', s: 'todo', p: 'medium', d: 4 },
          { t: 'Responder comentarios y mensajes', s: 'done', p: 'low' },
        ],
      },
      {
        key: 'marcas', title: 'Colaboraciones', color: '#8656ad', col: 2,
        tasks: [
          { t: 'Propuesta para marca de audífonos', s: 'doing', p: 'high', u: true, d: 2, tags: ['contrato'] },
          { t: 'Media kit actualizado', s: 'done', p: 'medium' },
          { t: 'Esperando brief de la marca de café', s: 'blocked', p: 'low' },
        ],
      },
    ],
  },
  {
    key: 'desarrollador',
    username: 'demo.diego',
    email: 'diego@demo.kefai.app',
    profile: 'Diego · Desarrollador remoto',
    pitch: 'Sprint, aprendizaje y bienestar con el tema oscuro Noche para trabajar de noche.',
    theme: 'Noche',
    workspace: 'Diego · Trabajo remoto',
    focus: { streak: 21, todaySessions: 5, taskKey: 'sprint:0', scene: 'apple' },
    selected: 'sprint:0',
    sections: [
      {
        key: 'trabajo', title: 'Trabajo', color: '#5a5fcf', col: 0,
        tasks: [{ t: 'Daily a las 9:30', s: 'done', p: 'low' }],
        children: [
          {
            key: 'sprint', title: 'Sprint 42', color: '#8656ad',
            tasks: [
              { t: 'Migrar endpoints de pagos a la v2', s: 'doing', p: 'high', d: 2, tags: ['backend'], n: 'Feature flag: payments_v2. Revisar idempotencia de los webhooks.' },
              { t: 'Code review del PR #318', s: 'todo', p: 'medium', d: 1, tags: ['review'] },
              { t: 'Escribir tests de integración', s: 'todo', p: 'medium', d: 4 },
              { t: 'Desplegar hotfix de sesiones', s: 'done', p: 'high' },
            ],
          },
        ],
      },
      {
        key: 'aprendizaje', title: 'Aprendizaje', color: '#24879f', col: 1,
        behavior: { mode: 'sequence', note: 'Ruta de aprendizaje: una lección a la vez' },
        tasks: [
          { t: 'Curso de Rust: módulo de ownership', s: 'doing', p: 'medium', d: 7, tags: ['rust'] },
          { t: 'Leer "Designing Data-Intensive Applications"', s: 'doing', p: 'low' },
          { t: 'Charla técnica para el equipo', s: 'todo', p: 'medium', d: 12 },
        ],
      },
      {
        key: 'salud', title: 'Bienestar', color: '#4b8f63', col: 2,
        behavior: { mode: 'weekly', weekday: 0, hour: 12, minute: 0, note: 'Que se reinicien todos los domingos después de las 12' },
        behaviorHistory: [0.67, 1, 1, 1],
        tasks: [
          { t: 'Gimnasio 3 veces por semana', s: 'doing', p: 'medium' },
          { t: 'Meditación de 10 minutos', s: 'done', p: 'low' },
          { t: 'Preparar las comidas de la semana', s: 'todo', p: 'medium' },
        ],
      },
    ],
  },
  {
    key: 'hogar',
    username: 'demo.isabel',
    email: 'isabel@demo.kefai.app',
    profile: 'Isabel · Hogar y familia',
    pitch: 'Casa, finanzas familiares y el próximo viaje, con una plantilla que se repite cada mes.',
    theme: 'Bosque',
    workspace: 'Familia Ortega',
    focus: { streak: 3, todaySessions: 1, taskKey: 'viaje:0', scene: 'plane' },
    selected: 'viaje:0',
    sections: [
      {
        key: 'casa', title: 'Casa', color: '#4b8f63', col: 0,
        tasks: [
          { t: 'Pagar cuentas de luz y agua', s: 'done', p: 'high' },
          { t: 'Lista del supermercado semanal', s: 'doing', p: 'medium', d: 1, tags: ['compras'] },
          { t: 'Llamar al técnico de la lavadora', s: 'todo', p: 'medium', d: 3 },
          { t: 'Ordenar la bodega', s: 'todo', p: 'low', d: 10 },
        ],
      },
      {
        key: 'viaje', title: 'Viaje a Cusco', color: '#3a78c2', col: 1,
        tasks: [
          { t: 'Comprar pasajes para 4 personas', s: 'doing', p: 'high', u: true, d: 2, tags: ['viaje'], n: 'Comparar vuelos del jueves y viernes. Presupuesto: 1.200 USD.' },
          { t: 'Reservar alojamiento en San Blas', s: 'todo', p: 'high', d: 5 },
          { t: 'Pasaportes de los niños', s: 'done', p: 'high' },
        ],
      },
      {
        key: 'finanzas', title: 'Finanzas familiares', color: '#738536', col: 2,
        tasks: [
          { t: 'Presupuesto de noviembre', s: 'todo', p: 'medium', d: 8, tags: ['finanzas'] },
          { t: 'Ahorro para el viaje: 80 %', s: 'doing', p: 'medium' },
        ],
      },
    ],
  },
];
