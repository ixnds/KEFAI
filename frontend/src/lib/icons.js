/**
 * Iconos de categoría: emojis. El catálogo trae los más útiles agrupados y con
 * palabras clave en español para buscarlos; además se acepta cualquier emoji
 * pegado o escrito con el teclado del sistema, así que la variedad es ilimitada.
 */

// Formato compacto: «emoji palabras clave», separados por «|».
const GROUPS = [
  ['Trabajo y estudio', '💼 trabajo oficina maletín|📚 libros estudio lectura|🎓 universidad graduación título|📝 notas apuntes escribir|📖 libro lectura|✏️ lápiz tarea|🖊️ bolígrafo firma|📐 regla geometría matemáticas|🧮 ábaco cálculo matemáticas|🔬 ciencia laboratorio|🧪 química experimento|💻 computador programación código|🖥️ pantalla escritorio|⌨️ teclado|🖱️ mouse|📊 gráfico estadísticas datos|📈 crecimiento ventas|📉 bajada pérdidas|📋 portapapeles lista|📌 chincheta importante|📎 clip adjunto|🗂️ carpetas archivo|📁 carpeta proyecto|🗃️ archivo fichas|🗓️ calendario agenda|📅 fecha calendario|⏰ alarma recordatorio|🧠 cerebro ideas aprendizaje|💡 idea bombilla|🎯 objetivo meta|🚀 lanzamiento cohete startup|🏆 trofeo logro|🥇 primero medalla|🤝 reunión acuerdo clientes|📞 llamada teléfono|📧 correo email|✉️ carta mensaje|📣 marketing anuncio|📢 comunicación|🧾 factura boleta|🏢 empresa edificio|👔 formal corbata|🗣️ presentación charla|🧑‍💻 desarrollador programador|👩‍🏫 profesora clase|🏫 colegio escuela|🌐 web internet idiomas|🔧 herramienta arreglo|⚙️ ajustes configuración engranaje|🛠️ herramientas taller|🧩 rompecabezas problema|🔍 buscar investigar|🗺️ mapa plan|📦 paquete envío entrega|🏷️ etiqueta precio'],
  ['Hogar', '🏠 casa hogar|🏡 casa jardín|🛋️ sofá living|🛏️ cama dormitorio|🚿 ducha baño|🛁 bañera baño|🧹 escoba limpieza|🧺 ropa lavado canasto|🧼 jabón aseo|🧽 esponja limpieza|🪣 balde limpieza|🧴 crema higiene|🪥 cepillo dientes higiene|🧻 papel higiénico|🗑️ basura reciclaje|♻️ reciclaje|🔑 llave casa|🚪 puerta|🪴 planta maceta|🌿 plantas jardín|🔨 martillo reparación|🪛 destornillador|💡 luz electricidad|🔌 enchufe electricidad|🧯 extintor seguridad|🛒 compras supermercado carro|🛍️ compras bolsas tienda|🐶 perro mascota|🐱 gato mascota|🐾 mascota huellas|👶 bebé|🧸 juguetes niños|👨‍👩‍👧 familia|❤️ amor pareja|🎁 regalo cumpleaños|🕯️ vela|🪟 ventana|🧊 hielo congelados|🍳 cocinar cocina'],
  ['Comida', '🍎 manzana fruta|🍌 plátano banana|🍊 naranja|🍋 limón|🍇 uvas|🍓 frutilla fresa|🥑 palta aguacate|🥦 brócoli verdura|🥕 zanahoria|🍅 tomate|🥔 papa|🧅 cebolla|🧄 ajo|🥬 lechuga|🌽 choclo maíz|🍞 pan|🥖 baguette panadería|🥐 croissant desayuno|🧀 queso|🥚 huevo|🥛 leche lácteos|🧈 mantequilla|🍗 pollo|🥩 carne|🥓 tocino|🐟 pescado|🍤 camarón mariscos|🍚 arroz|🍝 pasta fideos|🍕 pizza|🍔 hamburguesa|🌮 taco|🥗 ensalada saludable|🍲 sopa olla|🍜 ramen|🍣 sushi|🍰 torta pastel|🧁 cupcake|🍪 galleta|🍫 chocolate|🍯 miel|☕ café|🍵 té|🧃 jugo|🥤 bebida|🍺 cerveza|🍷 vino|🥂 brindis celebración|🍽️ comida restaurante|🥫 conserva despensa|🧂 sal|🫒 aceite oliva'],
  ['Salud y deporte', '💪 fuerza gimnasio músculo|🏋️ pesas gimnasio|🏃 correr running|🚴 bicicleta ciclismo|🏊 natación|🧘 yoga meditación|⚽ fútbol|🏀 básquetbol|🎾 tenis|🏐 vóleibol|🥊 boxeo|⛰️ montaña trekking|🥾 senderismo bota|🧗 escalada|🏆 competencia|❤️‍🩹 recuperación salud|🩺 médico doctor|💊 remedio pastilla|🏥 hospital|🦷 dentista diente|👁️ ojo vista|😴 dormir sueño|🧘‍♀️ calma relajación|🥗 dieta nutrición|💧 agua hidratación|🫀 corazón cardio|🧠 mente salud mental|🌡️ temperatura fiebre|🩹 curita herida|⏱️ cronómetro entrenamiento'],
  ['Naturaleza', '🌱 brote crecimiento|🌳 árbol|🌲 bosque pino|🌵 cactus|🌸 flor sakura|🌻 girasol|🌹 rosa|🍀 trébol suerte|🍁 otoño hoja|❄️ invierno nieve|☀️ sol verano|🌙 luna noche|⭐ estrella|🌈 arcoíris|⚡ rayo energía|🔥 fuego racha|💧 gota agua|🌊 ola mar|🏖️ playa|🏔️ montaña nieve|🌋 volcán|🌍 tierra mundo planeta|🦋 mariposa|🐝 abeja|🐞 mariquita|🐢 tortuga lento|🐬 delfín|🦊 zorro|🐼 panda|🦁 león|🐉 dragón|🍄 hongo'],
  ['Viajes y transporte', '✈️ avión viaje vuelo|🧳 maleta viaje equipaje|🗺️ mapa ruta|🧭 brújula orientación|🏨 hotel alojamiento|🏕️ camping|⛺ carpa|🚗 auto coche|🚙 camioneta|🚕 taxi|🚌 bus|🚆 tren|🚇 metro|🚲 bicicleta|🛵 moto|⛽ bencina gasolina|🚢 barco crucero|⛵ velero|🛫 despegue|🌎 américa mundo|🗽 nueva york|🗼 parís torre|🏛️ museo historia|🎢 parque diversiones|📸 foto cámara recuerdos|🎫 entrada ticket|🛂 pasaporte|🏝️ isla vacaciones'],
  ['Dinero', '💰 dinero ahorro|💵 billete efectivo|💳 tarjeta crédito pago|🏦 banco|🪙 moneda|📈 inversión|💸 gastos pagos|🧾 boleta cuentas|🏷️ precio oferta|🐷 alcancía ahorro|📊 presupuesto finanzas|💎 lujo diamante|🧮 contabilidad|🏠 hipoteca arriendo|📉 deuda'],
  ['Ocio y creatividad', '🎮 videojuegos|🎲 juegos de mesa|🎬 cine película|🎥 video grabar|📺 televisión serie|🎵 música|🎸 guitarra|🎹 piano|🎤 cantar karaoke|🎧 audífonos podcast|🎨 arte pintura diseño|🖌️ pincel|✂️ manualidades|🧶 tejido lana|📷 fotografía|📱 celular redes|✍️ escribir blog|📰 noticias|🎭 teatro|🎉 fiesta celebración|🎂 cumpleaños|🎄 navidad|🎃 halloween|🪄 magia|🃏 cartas|♟️ ajedrez estrategia|🎯 dardos|🎳 bolos'],
  ['Símbolos', '✅ hecho listo|☑️ check|❗ importante urgente|❓ pregunta duda|⚠️ alerta cuidado|🚫 prohibido|⭐ favorito|💯 cien perfecto|🔴 rojo|🟠 naranja|🟡 amarillo|🟢 verde|🔵 azul|🟣 morado|⚫ negro|⚪ blanco|🟥 cuadrado rojo|🟦 cuadrado azul|🟩 cuadrado verde|🔺 triángulo|🔷 diamante azul|➕ más sumar|🔁 repetir rutina|🔄 sincronizar|⏳ reloj de arena tiempo|⌛ tiempo espera|🔒 privado candado|🔓 abierto|🔔 notificación campana|📍 ubicación pin|🏁 meta final|🚩 bandera|💬 conversación chat|❤️ corazón|💛 corazón amarillo|💚 corazón verde|💙 corazón azul|💜 corazón morado|🖤 corazón negro|✨ brillo especial|🌟 estrella brillante'],
];

export const ICON_GROUPS = GROUPS.map(([label, data]) => ({
  label,
  icons: data.split('|').map((entry) => {
    const [emoji, ...words] = entry.trim().split(' ');
    return { emoji, keywords: words.join(' ') };
  }),
}));

const strip = (text) => (text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Busca por palabra clave en todo el catálogo (sin duplicados). */
export const searchIcons = (query) => {
  const words = strip(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const seen = new Set();
  const results = [];
  for (const group of ICON_GROUPS) {
    for (const icon of group.icons) {
      const haystack = strip(icon.keywords);
      if (!seen.has(icon.emoji) && words.every((word) => haystack.includes(word))) {
        seen.add(icon.emoji);
        results.push(icon);
      }
    }
  }
  return results;
};

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/**
 * Primer emoji de un texto (con sus modificadores: tono de piel, ZWJ, banderas).
 * Permite pegar cualquier emoji del teclado del sistema.
 */
export const firstEmoji = (text) => {
  if (!text || !EMOJI.test(text)) return '';
  const segments = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(text)].map((part) => part.segment)
    : Array.from(text);
  return segments.find((segment) => EMOJI.test(segment)) ?? '';
};

/** Icono guardado y saneado: un solo grafema con emoji. */
export const normalizeIcon = (value) => (typeof value === 'string' ? firstEmoji(value).slice(0, 16) : '');
