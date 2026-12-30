import {
  calculateSandraCommission,
  getOperationConsumedGrams,
  parseDate,
} from './calculations';
import type {
  FilamentSpool,
  FilterOptions,
  Operation,
  ProductCatalogItem,
} from '../types/operation';

const MAX_OPERATIONS = 60;
const MAX_FILAMENT_OPERATIONS = 30;
const MAX_CATALOG_ITEMS = 80;

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const FILAMENT_RE =
  /filamento|bobina|spool|\bpla\b|petg|\basa\b|\btpu\b|\babs\b|nylon|esun|elegoo|prusament|polymaker|winkle|sunlu|bambu/i;

const PENDING_STATUSES = new Set([
  'Pendiente de cobro',
  'Pendiente de envío',
  'Enviado',
  'En producción',
]);

interface CompactOperation {
  fecha: string;
  tipo: string;
  producto: string;
  unidades: number;
  precio: number;
  costes: number;
  beneficio: number;
  estado: string;
  vendedor: string;
  lugarVenta: string;
  material?: string;
  fechaLimite?: string;
  comentarios?: string;
}

function cleanText(value: unknown, maxLength: number): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function compactOperation(op: Operation): CompactOperation {
  const compact: CompactOperation = {
    fecha: cleanText(op.fecha, 10),
    tipo: op.tipo,
    producto: cleanText(op.producto, 90),
    unidades: Number(op.unidades) > 0 ? Number(op.unidades) : 1,
    precio: Number(op.precio) || 0,
    costes: Number(op.costes) || 0,
    beneficio: Number(op.beneficio) || 0,
    estado: op.estado,
    vendedor: cleanText(op.vendedor, 40) || 'Sin asignar',
    lugarVenta: cleanText(op.lugarVenta, 30) || 'Otro',
    material: cleanText(op.material, 70) || undefined,
    fechaLimite: cleanText(op.fechaLimite, 10) || undefined,
    comentarios: cleanText(op.comentarios, 90) || undefined,
  };
  return compact;
}

function buildMonthlySummaries(operations: Operation[]) {
  const map = new Map<
    string,
    {
      monthKey: string;
      monthLabel: string;
      numVentas: number;
      numCompras: number;
      ingresosVentasEUR: number;
      costesFilamentoVentasEUR: number;
      comprasEUR: number;
      comisionSandraEUR: number;
      beneficioNetoEUR: number;
      gramosConsumidos: number;
    }
  >();

  operations.forEach((op) => {
    if (!op || op.tipo === 'cierre') return;
    const date = parseDate(op.fecha);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const current =
      map.get(key) || {
        monthKey: key,
        monthLabel: `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`,
        numVentas: 0,
        numCompras: 0,
        ingresosVentasEUR: 0,
        costesFilamentoVentasEUR: 0,
        comprasEUR: 0,
        comisionSandraEUR: 0,
        beneficioNetoEUR: 0,
        gramosConsumidos: 0,
      };

    const costes = Math.abs(Number(op.costes) || 0);

    if (op.tipo === 'venta') {
      current.numVentas += 1;
      current.ingresosVentasEUR = Number(
        (current.ingresosVentasEUR + (Number(op.precio) || 0)).toFixed(2)
      );
      current.costesFilamentoVentasEUR = Number(
        (current.costesFilamentoVentasEUR + costes).toFixed(2)
      );
      current.comisionSandraEUR = Number(
        (current.comisionSandraEUR +
          calculateSandraCommission(op.precio, op.vendedor, op.tipo)).toFixed(2)
      );
      current.gramosConsumidos = Number(
        (current.gramosConsumidos + getOperationConsumedGrams(op, 15.99)).toFixed(2)
      );
    } else if (op.tipo === 'compra' || op.tipo === 'inversion' || op.tipo === 'otro') {
      current.numCompras += 1;
      current.comprasEUR = Number((current.comprasEUR + costes).toFixed(2));
    }

    const gastosGeneralesMes = current.comprasEUR + current.comisionSandraEUR;
    current.beneficioNetoEUR = Number(
      (
        current.ingresosVentasEUR -
        gastosGeneralesMes -
        current.comisionSandraEUR
      ).toFixed(2)
    );

    map.set(key, current);
  });

  return Array.from(map.values()).sort((a, b) => (a.monthKey < b.monthKey ? 1 : -1));
}

function buildFilamentSummary(spools: FilamentSpool[]) {
  const list = Array.isArray(spools) ? spools : [];
  const totalInicial = list.reduce(
    (sum, spool) => sum + (Number(spool.gramosIniciales) || 0),
    0
  );
  const totalRestante = list.reduce(
    (sum, spool) => sum + (Number(spool.gramosRestantes) || 0),
    0
  );
  const totalConsumido = list.reduce(
    (sum, spool) => sum + (Number(spool.gramosConsumidos) || 0),
    0
  );
  const valorStock = list.reduce(
    (sum, spool) =>
      sum +
      ((Number(spool.gramosRestantes) || 0) / 1000) *
        (Number(spool.precioBobina) || 0),
    0
  );

  return {
    numeroBobinas: list.length,
    gramosIniciales: Number(totalInicial.toFixed(2)),
    gramosRestantes: Number(totalRestante.toFixed(2)),
    gramosConsumidos: Number(totalConsumido.toFixed(2)),
    valorAproximadoStockEUR: Number(valorStock.toFixed(2)),
  };
}

export interface AiContextInput {
  rawOperations: Operation[];
  filamentStock: FilamentSpool[];
  productCatalog: ProductCatalogItem[];
  filters: FilterOptions;
  uniqueSellers: string[];
  lastSavedAt: number | null;
}

export function buildAiContext({
  rawOperations,
  filamentStock,
  productCatalog,
  filters,
  uniqueSellers,
  lastSavedAt,
}: AiContextInput) {
  const all = (Array.isArray(rawOperations) ? rawOperations : []).filter(
    (op) => op && op.tipo !== 'cierre'
  );

  const sorted = [...all].sort(
    (a, b) => parseDate(b.fecha).getTime() - parseDate(a.fecha).getTime()
  );

  const compact = sorted.map(compactOperation);
  const operationsForPrompt = compact.slice(0, MAX_OPERATIONS);

  let ingresosVentas = 0;
  let costesFilamentoVentas = 0;
  let comprasEUR = 0;
  let inversionesEUR = 0;
  let comisionSandra = 0;
  let pendienteCobro = 0;
  let unidadesVendidas = 0;
  let numVentas = 0;
  let numCompras = 0;
  let numInversiones = 0;

  const porEstado: Record<string, number> = {};
  const porTipo: Record<string, number> = {};
  const pendienteCobroPorEstado: Record<string, { operaciones: number; importeEUR: number }> =
    {};

  all.forEach((op) => {
    const costes = Math.abs(Number(op.costes) || 0);
    porEstado[op.estado] = (porEstado[op.estado] || 0) + 1;
    porTipo[op.tipo] = (porTipo[op.tipo] || 0) + 1;

    if (op.tipo === 'venta') {
      numVentas += 1;
      unidadesVendidas += Number(op.unidades) > 0 ? Number(op.unidades) : 1;
      ingresosVentas += Number(op.precio) || 0;
      costesFilamentoVentas += costes;
      comisionSandra += calculateSandraCommission(op.precio, op.vendedor, op.tipo);
    } else if (op.tipo === 'compra') {
      numCompras += 1;
      comprasEUR += costes;
    } else if (op.tipo === 'inversion') {
      numInversiones += 1;
      inversionesEUR += costes;
    }

    if (PENDING_STATUSES.has(op.estado)) {
      const importe =
        Number(op.precio) > 0
          ? Number(op.precio)
          : Number(op.beneficio) > 0
          ? Number(op.beneficio)
          : 0;
      if (importe > 0) {
        pendienteCobro += importe;
        const bucket = pendienteCobroPorEstado[op.estado] || {
          operaciones: 0,
          importeEUR: 0,
        };
        bucket.operaciones += 1;
        bucket.importeEUR = Number((bucket.importeEUR + importe).toFixed(2));
        pendienteCobroPorEstado[op.estado] = bucket;
      }
    }
  });

  const dates = all
    .map((op) => parseDate(op.fecha).getTime())
    .filter((value) => value > 0);

  const resumenGeneral = {
    totalOperaciones: all.length,
    ventas: numVentas,
    compras: numCompras,
    inversiones: numInversiones,
    unidadesVendidas,
    ingresosVentasEUR: Number(ingresosVentas.toFixed(2)),
    costesFilamentoVentasEUR: Number(costesFilamentoVentas.toFixed(2)),
    comprasEUR: Number(comprasEUR.toFixed(2)),
    inversionesEUR: Number(inversionesEUR.toFixed(2)),
    comisionSandraEUR: Number(comisionSandra.toFixed(2)),
    beneficioNetoEUR: Number(
      (
        ingresosVentas -
        (comprasEUR + inversionesEUR + comisionSandra) -
        comisionSandra
      ).toFixed(2)
    ),
    pendienteCobroEUR: Number(pendienteCobro.toFixed(2)),
    pendienteCobroPorEstado,
    porEstado,
    porTipo,
  };

  const filamentOps = compact.filter((op) =>
    FILAMENT_RE.test(`${op.producto} ${op.material || ''} ${op.comentarios || ''}`)
  );

  const spools = (Array.isArray(filamentStock) ? filamentStock : []).map((spool) => ({
    nombre: cleanText(spool.nombre, 80),
    gramosIniciales: Number(spool.gramosIniciales) || 0,
    gramosRestantes: Number(spool.gramosRestantes) || 0,
    gramosConsumidos: Number(spool.gramosConsumidos) || 0,
    precioBobinaEUR: Number(spool.precioBobina) || 0,
    bobinasCompradas: Number(spool.bobinasCompradas) || 0,
    ajusteManualGramos: Number(spool.ajusteManualGramos) || 0,
    ultimaCompraFecha: cleanText(spool.ultimaCompraFecha, 10) || undefined,
  }));

  const catalog = (Array.isArray(productCatalog) ? productCatalog : [])
    .slice(0, MAX_CATALOG_ITEMS)
    .map((item) => ({
      producto: cleanText(item.producto, 90),
      costeUnitarioEUR: Number(item.costeUnitario) || 0,
      material: cleanText(item.material, 70),
    }));

  return {
    fechaHoy: (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
    })(),
    ultimaGuarda: lastSavedAt ? new Date(lastSavedAt).toISOString() : null,
    filtrosActivos: filters,
    totalOperaciones: all.length,
    operacionesEnviadas: operationsForPrompt.length,
    rangoFechas: {
      desde: dates.length ? new Date(Math.min(...dates)).toISOString().slice(0, 10) : null,
      hasta: dates.length ? new Date(Math.max(...dates)).toISOString().slice(0, 10) : null,
    },
    resumenGeneral,
    operaciones: operationsForPrompt,
    resumenesMensuales: buildMonthlySummaries(all),
    stockFilamentos: spools,
    resumenStockFilamentos: buildFilamentSummary(filamentStock),
    bobinasStockBajo: spools
      .filter((spool) => spool.gramosRestantes < 200)
      .map((spool) => ({
        nombre: spool.nombre,
        gramosRestantes: spool.gramosRestantes,
      })),
    catalogoProductos: catalog,
    operacionesRelacionadasFilamento: filamentOps.slice(0, MAX_FILAMENT_OPERATIONS),
    vendedores: Array.isArray(uniqueSellers) ? uniqueSellers : [],
  };
}
