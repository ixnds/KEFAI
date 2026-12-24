/**
 * Iconos de categoría: iconos de línea monocromos (Lucide, más de 2.000).
 *
 * La categoría guarda el nombre y el trazo del icono ({ name, node }), así las
 * tarjetas se dibujan sin cargar la biblioteca; esta solo se descarga al abrir
 * el selector. El color (blanco o negro) lo decide el CSS según el contraste
 * con el color de la categoría.
 */

/* --------------------------------------------------------- saneado */

const SAFE_TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);
const SAFE_ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points']);

/** Solo formas SVG y atributos geométricos: nada ejecutable ni enlaces. */
export const sanitizeIconNode = (node) => {
  if (!Array.isArray(node) || node.length > 40) return null;
  const clean = [];
  for (const entry of node) {
    if (!Array.isArray(entry) || !SAFE_TAGS.has(entry[0]) || !entry[1] || typeof entry[1] !== 'object') return null;
    const attrs = {};
    for (const [key, value] of Object.entries(entry[1])) {
      if (SAFE_ATTRS.has(key) && (typeof value === 'string' || typeof value === 'number') && String(value).length < 2000
        && /^[\d\s.,\-+a-zA-Z]*$/.test(String(value))) {
        attrs[key] = String(value);
      }
    }
    clean.push([entry[0], attrs]);
  }
  return clean.length ? clean : null;
};

/** Icono guardado: { name, node } válido o '' (los emojis antiguos se descartan). */
export const normalizeIcon = (raw) => {
  if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') return '';
  const node = sanitizeIconNode(raw.node);
  return node ? { name: raw.name.slice(0, 64), node } : '';
};

/* -------------------------------------------------------- biblioteca */

let libraryPromise = null;

/** Carga diferida del catálogo curado tree-shaken (reemplaza el bundle completo de 767 KB). */
export const loadIconLibrary = () => {
  libraryPromise = libraryPromise ?? import('./iconCatalog').then((module) => module.CURATED_ICONS);
  return libraryPromise;
};

export const iconFromLibrary = (library, name) => {
  const node = library?.[name];
  return node ? { name, node: sanitizeIconNode(node) } : null;
};

/* ------------------------------------------------- catálogo en español */

// «NombreLucide palabras clave», separados por «|».
const GROUPS = [
  ['Trabajo y estudio', 'Briefcase trabajo oficina maletín|BookOpen libro lectura estudio|GraduationCap universidad graduación título|NotebookPen apuntes cuaderno notas|PenLine escribir tarea|Pencil lápiz|Ruler regla|Calculator calculadora matemáticas|FlaskConical química laboratorio ciencia|Microscope ciencia biología|Laptop computador notebook programación|Monitor pantalla escritorio|Code código programación|Terminal consola desarrollo|ChartColumn gráfico estadísticas|TrendingUp crecimiento ventas|ClipboardList lista portapapeles|Pin chincheta importante|Paperclip adjunto clip|Folder carpeta proyecto|FolderKanban proyectos tablero|Archive archivo|CalendarDays calendario agenda|Clock reloj hora|AlarmClock alarma recordatorio|Brain cerebro aprendizaje mente|Lightbulb idea|Target objetivo meta|Rocket lanzamiento startup cohete|Trophy trofeo logro|Medal medalla|Handshake acuerdo clientes reunión|Phone teléfono llamada|Mail correo email|Megaphone marketing anuncio|Presentation presentación charla|Building2 empresa edificio|School colegio escuela|Languages idiomas|Globe mundo web internet|Wrench herramienta arreglo|Settings ajustes configuración|Puzzle rompecabezas problema|Search buscar investigar|Package paquete envío|Tag etiqueta precio|Users equipo personas|UserRound persona perfil|FileText documento archivo|Printer impresora'],
  ['Hogar', 'House casa hogar|Sofa sofá living|BedDouble cama dormitorio|ShowerHead ducha baño|Bath bañera baño|Brush cepillo limpieza|WashingMachine lavadora ropa|SprayCan limpieza aseo|Trash2 basura|Recycle reciclaje|Key llave|DoorOpen puerta|Sprout planta brote|Flower2 flor jardín|Hammer martillo reparación|Lamp lámpara luz|Plug enchufe electricidad|ShoppingCart supermercado compras carro|ShoppingBag compras bolsa tienda|ShoppingBasket canasta compras|Dog perro mascota|Cat gato mascota|PawPrint mascota huellas|Baby bebé|ToyBrick juguetes niños|Heart amor pareja|Gift regalo cumpleaños|Flame vela fuego|CookingPot cocinar cocina olla|Refrigerator refrigerador|Armchair sillón'],
  ['Comida', 'Apple manzana fruta|Banana plátano|Citrus limón naranja cítricos|Grape uvas|Cherry cereza|Carrot zanahoria verdura|Salad ensalada saludable|Wheat trigo harina|Croissant panadería croissant|Sandwich sándwich|Pizza pizza|Beef carne|Drumstick pollo|Fish pescado|Egg huevo|Milk leche lácteos|Cookie galleta|Cake torta pastel|IceCreamCone helado|Candy dulces|Coffee café|CupSoda bebida|Wine vino|Beer cerveza|Martini cóctel|UtensilsCrossed comida restaurante|Soup sopa|Popcorn cabritas palomitas'],
  ['Salud y deporte', 'Dumbbell gimnasio pesas|BicepsFlexed fuerza músculo|Footprints caminar pasos|Bike bicicleta ciclismo|Waves natación agua|Volleyball vóleibol|Mountain montaña trekking|Activity actividad cardio|HeartPulse salud corazón|Stethoscope médico doctor|Pill remedio pastilla|Hospital hospital|Syringe vacuna inyección|Eye vista ojo|Moon dormir sueño|Droplet agua hidratación|Apple dieta nutrición|Smile ánimo bienestar|Timer cronómetro entrenamiento|Trophy competencia'],
  ['Naturaleza', 'Leaf hoja|TreePine árbol bosque|TreePalm palmera playa|Flower flor|Sun sol verano|CloudSun clima|CloudRain lluvia|Snowflake nieve invierno|Moon luna noche|Star estrella|Rainbow arcoíris|Zap rayo energía|Flame fuego racha|Droplets gotas agua|Waves mar olas|MountainSnow montaña nieve|Earth tierra planeta mundo|Bird pájaro|Bug insecto|Turtle tortuga|Rabbit conejo|Fish pez'],
  ['Viajes y transporte', 'Plane avión viaje vuelo|Luggage maleta equipaje|Map mapa ruta|Compass brújula|MapPin ubicación lugar|Hotel hotel alojamiento|Tent camping carpa|Car auto coche|Bus bus|TrainFront tren|TramFront metro tranvía|Bike bicicleta|Fuel bencina gasolina|Ship barco|Sailboat velero|Camera fotografía cámara recuerdos|Ticket entrada boleto|Landmark museo monumento|Palmtree vacaciones isla|Navigation navegación'],
  ['Dinero', 'Wallet billetera|Banknote billete efectivo|CreditCard tarjeta pago|Landmark banco|Coins monedas ahorro|PiggyBank alcancía ahorro|ChartPie presupuesto finanzas|Receipt boleta cuentas factura|BadgeDollarSign dinero|TrendingDown gastos deuda|HandCoins pago préstamo|Gem lujo diamante|Calculator contabilidad'],
  ['Ocio y creatividad', 'Gamepad2 videojuegos|Dices juegos de mesa dados|Clapperboard cine película|Film película|Tv televisión serie|Music música|Guitar guitarra|Piano piano|Mic cantar micrófono podcast|Headphones audífonos|Palette arte pintura diseño|Brush pincel|Scissors manualidades tijeras|Camera foto|Smartphone celular redes|PenTool diseño dibujo|Newspaper noticias|Drama teatro|PartyPopper fiesta celebración|Cake cumpleaños|Sparkles magia especial|Spade cartas|Crown ajedrez rey'],
  ['Símbolos', 'Check hecho listo|CircleCheck completado|CircleAlert importante urgente|CircleHelp pregunta duda|TriangleAlert alerta cuidado|Ban prohibido|Star favorito|Heart corazón|Bookmark marcador|Flag bandera|Bell notificación campana|Lock privado candado|Repeat rutina repetir|RefreshCw sincronizar|Hourglass tiempo espera|Infinity infinito|Hash número|AtSign arroba|Circle círculo|Square cuadrado|Triangle triángulo|Hexagon hexágono|Diamond rombo|Shield protección seguridad|Sparkle brillo|Zap rápido'],
];

export const ICON_GROUPS = GROUPS.map(([label, data]) => ({
  label,
  icons: data.split('|').map((entry) => {
    const [name, ...words] = entry.trim().split(' ');
    return { name, keywords: words.join(' ') };
  }),
}));

const strip = (text) => (text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Palabras frecuentes en español → nombre en inglés, para buscar en toda la biblioteca.
const ES_EN = {
  casa: 'house home', hogar: 'house home', libro: 'book', libros: 'book', estudio: 'book school', trabajo: 'briefcase work',
  dinero: 'money coins wallet dollar', auto: 'car', coche: 'car', comida: 'utensils food', bebida: 'cup drink', agua: 'droplet water',
  musica: 'music', foto: 'camera image', fotos: 'camera image', video: 'video film', mapa: 'map', viaje: 'plane luggage map',
  salud: 'heart pulse stethoscope', deporte: 'dumbbell trophy', gimnasio: 'dumbbell', correr: 'footprints', perro: 'dog',
  gato: 'cat', mascota: 'paw', flor: 'flower', arbol: 'tree', sol: 'sun', luna: 'moon', estrella: 'star', nube: 'cloud',
  lluvia: 'rain', nieve: 'snow', fuego: 'flame fire', corazon: 'heart', usuario: 'user', persona: 'user', personas: 'users',
  equipo: 'users', mensaje: 'message', chat: 'message', correo: 'mail', telefono: 'phone', celular: 'smartphone',
  computador: 'laptop monitor', pantalla: 'monitor', codigo: 'code', reloj: 'clock watch', tiempo: 'clock timer hourglass',
  calendario: 'calendar', fecha: 'calendar', lista: 'list', nota: 'note sticky', notas: 'notebook note', idea: 'lightbulb',
  meta: 'target goal', objetivo: 'target', bandera: 'flag', candado: 'lock', llave: 'key', herramienta: 'wrench hammer tool',
  ajustes: 'settings', compras: 'shopping cart bag', tienda: 'store shop', regalo: 'gift', fiesta: 'party', juego: 'gamepad dice',
  pelicula: 'film clapperboard', libreta: 'notebook', escuela: 'school', universidad: 'graduation', ciencia: 'flask microscope atom',
  avion: 'plane', tren: 'train', barco: 'ship', bicicleta: 'bike', bus: 'bus', edificio: 'building', banco: 'landmark bank',
  tarjeta: 'credit card', pago: 'credit card wallet', ahorro: 'piggy', grafico: 'chart', estadistica: 'chart', archivo: 'file folder archive',
  carpeta: 'folder', documento: 'file', impresora: 'printer', bebe: 'baby', ropa: 'shirt', zapato: 'footprints', cama: 'bed',
  cocina: 'cooking chef utensils', cafe: 'coffee', vino: 'wine', cerveza: 'beer', pan: 'croissant wheat', fruta: 'apple citrus',
  verdura: 'carrot salad', pescado: 'fish', carne: 'beef', pollo: 'drumstick', huevo: 'egg', leche: 'milk', helado: 'ice cream',
  pastel: 'cake', torta: 'cake', limpieza: 'spray brush', basura: 'trash', reciclaje: 'recycle', planta: 'sprout leaf',
  montana: 'mountain', playa: 'palm umbrella', mar: 'waves', mundo: 'globe earth', ubicacion: 'map pin', casco: 'hard hat',
  seguridad: 'shield', alerta: 'alert', importante: 'alert star', favorito: 'star heart', check: 'check', hecho: 'check',
  buscar: 'search', camara: 'camera', microfono: 'mic', audifonos: 'headphones', guitarra: 'guitar', arte: 'palette brush',
  diseno: 'pen tool palette', dibujo: 'pencil pen', escribir: 'pen pencil', lectura: 'book', rutina: 'repeat', medico: 'stethoscope',
  remedio: 'pill', hospital: 'hospital', energia: 'zap battery', bateria: 'battery', wifi: 'wifi', nubes: 'cloud', clima: 'cloud sun',
};

const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase();

/**
 * Busca en el catálogo en español y en toda la biblioteca (por nombre en
 * inglés, traduciendo las palabras comunes). Devuelve nombres de Lucide.
 */
export const searchIcons = (library, query, limit = 120) => {
  const words = strip(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found = new Set();
  for (const group of ICON_GROUPS) {
    for (const icon of group.icons) {
      const haystack = strip(icon.keywords);
      if (words.every((word) => haystack.includes(word))) found.add(icon.name);
    }
  }
  if (library) {
    const terms = words.flatMap((word) => [word, ...(ES_EN[word]?.split(' ') ?? [])]);
    for (const name of Object.keys(library)) {
      if (found.size >= limit) break;
      const key = kebab(name);
      if (terms.some((term) => term.length > 1 && key.includes(term))) found.add(name);
    }
  }
  return [...found].slice(0, limit);
};

/** Todos los nombres de la biblioteca (para explorar sin buscar). */
export const allIconNames = (library) => (library ? Object.keys(library) : []);
