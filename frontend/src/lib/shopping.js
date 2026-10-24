/**
 * Lista de compras: una categoría principal (el súper) cuyas subcategorías son
 * pasillos (Aseo, Lácteos…) y cuyas tareas son productos.
 *
 * Estado de cada producto en la compra actual:
 *  - pendiente (`not_started`): hay que comprarlo,
 *  - en el carro (`done`),
 *  - «hoy no» (`skip: true`): sigue en la lista para la próxima vez.
 * «Terminar compra» devuelve todo a pendiente (ver workspaceReducer).
 */

// Iconos sueltos (un archivo por icono): no arrastran la biblioteca completa al inicio.
import Baby from 'lucide/dist/esm/icons/baby.mjs';
import Bath from 'lucide/dist/esm/icons/bath.mjs';
import Beef from 'lucide/dist/esm/icons/beef.mjs';
import Carrot from 'lucide/dist/esm/icons/carrot.mjs';
import Coffee from 'lucide/dist/esm/icons/coffee.mjs';
import Cookie from 'lucide/dist/esm/icons/cookie.mjs';
import Croissant from 'lucide/dist/esm/icons/croissant.mjs';
import CupSoda from 'lucide/dist/esm/icons/cup-soda.mjs';
import Milk from 'lucide/dist/esm/icons/milk.mjs';
import Package from 'lucide/dist/esm/icons/package.mjs';
import PawPrint from 'lucide/dist/esm/icons/paw-print.mjs';
import ShoppingCart from 'lucide/dist/esm/icons/shopping-cart.mjs';
import Snowflake from 'lucide/dist/esm/icons/snowflake.mjs';
import SprayCan from 'lucide/dist/esm/icons/spray-can.mjs';
import UtensilsCrossed from 'lucide/dist/esm/icons/utensils-crossed.mjs';
import Wine from 'lucide/dist/esm/icons/wine.mjs';

const strip = (text) => (text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Pasillos: palabras clave → emoji. El primero que coincide gana. */
const AISLES = [
  [/fruta|verdura|feria|vegetal|hortaliza/, '🥦'],
  [/lacteo|leche|queso|yogur|huevo/, '🥛'],
  [/carne|carniceria|pollo|pescado|mariscos|proteina/, '🥩'],
  [/pan|panaderia|bolleria/, '🥖'],
  [/congelad|helado/, '🧊'],
  [/bebida|liquido|jugo|refresco|agua/, '🥤'],
  [/alcohol|vino|cerveza|licor/, '🍷'],
  [/snack|dulce|golosina|picoteo|galleta/, '🍪'],
  [/desayuno|cafe|cereal/, '☕'],
  [/despensa|abarrote|almacen|conserva|seco/, '🥫'],
  [/limpieza|aseo del hogar|hogar|lavado|detergente/, '🧽'],
  [/higiene|personal|bano|cuidado|farmacia|salud/, '🪥'],
  [/aseo/, '🧼'],
  [/bebe|panal/, '🍼'],
  [/mascota|perro|gato/, '🐾'],
  [/comida|alimento|cocina/, '🍽️'],
];

// Icono de línea por pasillo (mismo orden de coincidencia que los emojis).
const AISLE_ICONS = {
  '🥦': ['Carrot', Carrot], '🥛': ['Milk', Milk], '🥩': ['Beef', Beef], '🥖': ['Croissant', Croissant],
  '🧊': ['Snowflake', Snowflake], '🥤': ['CupSoda', CupSoda], '🍷': ['Wine', Wine], '🍪': ['Cookie', Cookie],
  '☕': ['Coffee', Coffee], '🥫': ['Package', Package], '🧽': ['SprayCan', SprayCan], '🪥': ['Bath', Bath],
  '🧼': ['SprayCan', SprayCan], '🍼': ['Baby', Baby], '🐾': ['PawPrint', PawPrint], '🍽️': ['UtensilsCrossed', UtensilsCrossed],
};

/** Icono automático del pasillo ({ name, node }) cuando el usuario no eligió uno. */
export const aisleIcon = (title) => {
  const [name, node] = AISLE_ICONS[aisleEmoji(title)] ?? ['ShoppingCart', ShoppingCart];
  return { name, node };
};

export const LIST_ICON = { name: 'ShoppingCart', node: ShoppingCart };

export const aisleEmoji = (title) => {
  const text = strip(title);
  return AISLES.find(([pattern]) => pattern.test(text))?.[1] ?? '🛒';
};

/** Productos frecuentes → emoji (se busca la palabra dentro del nombre). */
const ITEMS = [
  ['leche', '🥛'], ['queso', '🧀'], ['yogur', '🥣'], ['huevo', '🥚'], ['mantequilla', '🧈'],
  ['pan', '🍞'], ['marraqueta', '🥖'], ['baguette', '🥖'], ['tortilla', '🫓'],
  ['manzana', '🍎'], ['platano', '🍌'], ['banana', '🍌'], ['naranja', '🍊'], ['limon', '🍋'],
  ['uva', '🍇'], ['frutilla', '🍓'], ['fresa', '🍓'], ['pera', '🍐'], ['palta', '🥑'],
  ['aguacate', '🥑'], ['tomate', '🍅'], ['papa', '🥔'], ['patata', '🥔'], ['zanahoria', '🥕'],
  ['cebolla', '🧅'], ['ajo', '🧄'], ['lechuga', '🥬'], ['brocoli', '🥦'], ['pepino', '🥒'],
  ['pimenton', '🫑'], ['choclo', '🌽'], ['maiz', '🌽'], ['champi', '🍄'],
  ['pollo', '🍗'], ['carne', '🥩'], ['vacuno', '🥩'], ['cerdo', '🥓'], ['tocino', '🥓'],
  ['jamon', '🍖'], ['pescado', '🐟'], ['salmon', '🐟'], ['atun', '🐟'], ['camaron', '🦐'],
  ['arroz', '🍚'], ['fideo', '🍝'], ['pasta', '🍝'], ['harina', '🌾'], ['avena', '🥣'],
  ['cereal', '🥣'], ['azucar', '🍬'], ['sal', '🧂'], ['aceite', '🫒'], ['cafe', '☕'],
  ['te', '🍵'], ['chocolate', '🍫'], ['galleta', '🍪'], ['miel', '🍯'], ['mermelada', '🍯'],
  ['agua', '💧'], ['jugo', '🧃'], ['bebida', '🥤'], ['cerveza', '🍺'], ['vino', '🍷'],
  ['helado', '🍨'], ['pizza', '🍕'], ['papas fritas', '🍟'],
  ['papel higienico', '🧻'], ['confort', '🧻'], ['servilleta', '🧻'], ['toalla', '🧻'],
  ['jabon', '🧼'], ['shampoo', '🧴'], ['champu', '🧴'], ['acondicionador', '🧴'],
  ['crema', '🧴'], ['desodorante', '🧴'], ['pasta de dientes', '🪥'], ['cepillo', '🪥'],
  ['detergente', '🧺'], ['suavizante', '🧺'], ['cloro', '🧪'], ['lavaloza', '🧽'],
  ['esponja', '🧽'], ['bolsa', '🛍️'], ['pañal', '🍼'], ['panal', '🍼'],
  ['comida de perro', '🦴'], ['comida de gato', '🐟'], ['arena', '🐈'],
];

export const itemEmoji = (title, fallback = '•') => {
  const text = ` ${strip(title).replace(/[^a-z0-9ñ ]/g, ' ')} `;
  // Al inicio de una palabra (cubre plurales: «tomates»); las muy cortas («té», «sal»),
  // solo como palabra entera. Gana la coincidencia más larga («papel higiénico»).
  const match = ITEMS.filter(([raw]) => {
    const word = raw.trim();
    return text.includes(word.length <= 3 ? ` ${word} ` : ` ${word}`);
  }).sort((a, b) => b[0].length - a[0].length)[0];
  return match?.[1] ?? fallback;
};

const UNITS = '(kg|kilos?|g|gr|grs|gramos?|l|lt|lts|litros?|ml|cc|un|uds?|unidades?|paquetes?|paq|latas?|bolsas?|cajas?|botellas?|docenas?|mallas?|bandejas?|rollos?|frascos?|sobres?|x)';

/**
 * Separa la cantidad del nombre: «2 kg tomates», «leche x6», «3 latas de atún».
 * Solo afecta a cómo se muestra; el título no se modifica.
 */
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const parseQuantity = (title) => {
  const result = splitQuantity(title);
  return { ...result, name: capitalize(result.name) };
};

const splitQuantity = (title) => {
  const text = (title ?? '').trim();
  const leading = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*${UNITS}?\\.?\\s+(?:de\\s+)?(.+)$`, 'i').exec(text);
  if (leading) {
    const unit = leading[2] && leading[2].toLowerCase() !== 'x' ? ` ${leading[2]}` : '';
    return { name: leading[3], quantity: `${leading[1]}${unit}` };
  }
  // Al final solo cuenta con «x» o con unidad («leche x6», «tomates 2 kg»): «Colgate 360» no es cantidad.
  const times = /^(.+?)\s+x\s*(\d+)$/i.exec(text);
  if (times) return { name: times[1], quantity: times[2] };
  const trailing = new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*${UNITS}\\.?$`, 'i').exec(text);
  if (trailing && trailing[3].toLowerCase() !== 'x') {
    return { name: trailing[1], quantity: `${trailing[2]} ${trailing[3]}` };
  }
  return { name: text, quantity: '' };
};

/** Estado de un producto en la compra actual. */
export const itemState = (task) => (task.status === 'done' ? 'cart' : task.skip ? 'skip' : 'needed');

/** Recuento de una lista (todas las tareas directas de los pasillos dados). */
export const shoppingStats = (tasks) => {
  let needed = 0;
  let cart = 0;
  let skip = 0;
  for (const task of tasks) {
    if (task.parentId) continue;
    const state = itemState(task);
    if (state === 'cart') cart += 1;
    else if (state === 'skip') skip += 1;
    else needed += 1;
  }
  const toBuy = needed + cart;
  return { needed, cart, skip, toBuy, progress: toBuy ? Math.round((cart / toBuy) * 100) : 0 };
};

/** Pendientes primero, luego en el carro y al final «hoy no»; dentro, por orden. */
export const sortForShopping = (tasks) => {
  const rank = { needed: 0, cart: 1, skip: 2 };
  return [...tasks].sort((a, b) => rank[itemState(a)] - rank[itemState(b)] || a.order - b.order);
};

/** Pasillos sugeridos para empezar (o completar) una lista. */
export const SUGGESTED_AISLES = [
  'Frutas y verduras',
  'Despensa',
  'Lácteos y huevos',
  'Carnes y pescados',
  'Panadería',
  'Bebidas',
  'Congelados',
  'Limpieza del hogar',
  'Higiene personal',
];

/** Sugerencias que aún no tiene la lista (compara por emoji para no repetir «Aseo» con «Limpieza»). */
export const missingAisles = (existingTitles) => {
  // «Aseo» y «Limpieza» son el mismo pasillo en muchos países.
  const group = (title) => ({ '🧼': '🧽' }[aisleEmoji(title)] ?? aisleEmoji(title));
  const taken = new Set(existingTitles.map(group));
  const names = new Set(existingTitles.map(strip));
  return SUGGESTED_AISLES.filter((title) => !names.has(strip(title)) && !taken.has(group(title)));
};
