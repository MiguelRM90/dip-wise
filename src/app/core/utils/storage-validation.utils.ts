import { Asset, AssetCategory, QuoteStatus } from '../models/asset.model';
import {
  DEFAULT_PORTFOLIO_SETTINGS,
  PortfolioSettings,
  QuoteProviderType,
  RoundingMode,
} from '../models/portfolio.model';
import {
  MAX_VALID_QUOTE_PRICE,
  buildCustomProxyUrl,
  normalizeCurrencyCode,
  validateHttpsUrl,
} from './market-quote.utils';

export const CURRENT_BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 512 * 1024;
export const MAX_STORAGE_RAW_BYTES = 512 * 1024;
export const MAX_ASSETS_COUNT = 200;
export const MAX_TOTAL_BUDGET = 100_000_000;

const VALID_CATEGORIES = new Set<AssetCategory>(['equity', 'safe_haven']);
const VALID_STATUSES = new Set<QuoteStatus>(['idle', 'loading', 'success', 'error']);
const VALID_ROUNDING_MODES = new Set<RoundingMode>(['exact_integer', 'exact_cents']);
const VALID_PROVIDERS = new Set<QuoteProviderType>([
  'yahoo_cors',
  'fmp',
  'alphavantage',
  'custom_proxy',
]);

const ASSET_ISIN_REGEX = /^[A-Z0-9]{2,32}$/;
const ASSET_TICKER_REGEX = /^[A-Z0-9._^=-]{0,32}$/;
const PERCENTAGE_TOLERANCE = 0.01;

export interface ParsedBackupPayload {
  version: number;
  exportedAt: string;
  settings: PortfolioSettings;
  assets: Asset[];
}

export function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumberInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function validatePortfolioSettingsDraft(
  raw: unknown,
  options?: { allowPartialApiSettings?: boolean },
):
  | { valid: true; settings: PortfolioSettings }
  | { valid: false; tab: 'strategy' | 'api'; message: string } {
  if (!isPlainObject(raw)) {
    return {
      valid: false,
      tab: 'strategy',
      message: 'La configuración no tiene un formato válido.',
    };
  }

  const totalBudget = raw['totalBudget'];
  if (!isFiniteNumberInRange(totalBudget, Number.EPSILON, MAX_TOTAL_BUDGET) || totalBudget <= 0) {
    return {
      valid: false,
      tab: 'strategy',
      message: 'El presupuesto periódico debe ser mayor que 0 € y no superar 100.000.000 €.',
    };
  }

  const equityPercentage = raw['equityPercentage'];
  const safeHavenPercentage = raw['safeHavenPercentage'];
  if (
    !isFiniteNumberInRange(equityPercentage, 0, 100) ||
    !isFiniteNumberInRange(safeHavenPercentage, 0, 100) ||
    Math.abs(equityPercentage + safeHavenPercentage - 100) > PERCENTAGE_TOLERANCE
  ) {
    return {
      valid: false,
      tab: 'strategy',
      message:
        'Los porcentajes de Renta Variable y Activo Refugio deben estar entre 0% y 100% y sumar 100%.',
    };
  }

  const equityFixedBaseRatio = raw['equityFixedBaseRatio'];
  const equityDynamicRatio = raw['equityDynamicRatio'];
  if (
    !isFiniteNumberInRange(equityFixedBaseRatio, 0, 100) ||
    !isFiniteNumberInRange(equityDynamicRatio, 0, 100) ||
    Math.abs(equityFixedBaseRatio + equityDynamicRatio - 100) > PERCENTAGE_TOLERANCE
  ) {
    return {
      valid: false,
      tab: 'strategy',
      message:
        'La subdivisión Fija y Dinámica de Renta Variable debe estar entre 0% y 100% y sumar 100%.',
    };
  }

  const roundingMode = raw['roundingMode'];
  if (typeof roundingMode !== 'string' || !VALID_ROUNDING_MODES.has(roundingMode as RoundingMode)) {
    return {
      valid: false,
      tab: 'strategy',
      message: 'El modo de redondeo seleccionado no es válido.',
    };
  }

  const allowPartial = Boolean(options?.allowPartialApiSettings);
  const rawApiSettings = raw['apiSettings'];
  let apiObj: Record<string, unknown>;

  if (allowPartial && rawApiSettings === undefined) {
    apiObj = { ...DEFAULT_PORTFOLIO_SETTINGS.apiSettings };
  } else if (isPlainObject(rawApiSettings)) {
    apiObj = rawApiSettings;
  } else {
    return {
      valid: false,
      tab: 'api',
      message: 'La configuración de API no tiene un formato válido.',
    };
  }

  const provider = apiObj['provider'];
  if (typeof provider !== 'string' || !VALID_PROVIDERS.has(provider as QuoteProviderType)) {
    return {
      valid: false,
      tab: 'api',
      message: 'El proveedor de cotizaciones seleccionado no es válido.',
    };
  }

  const rawApiKey =
    allowPartial && apiObj['apiKey'] === undefined
      ? DEFAULT_PORTFOLIO_SETTINGS.apiSettings.apiKey
      : apiObj['apiKey'];
  if (typeof rawApiKey !== 'string' || rawApiKey.trim().length > 256) {
    return {
      valid: false,
      tab: 'api',
      message: 'La clave de API no es válida o supera la longitud máxima permitida.',
    };
  }
  const apiKey = rawApiKey.trim();

  const rawCorsProxyUrl =
    allowPartial && apiObj['corsProxyUrl'] === undefined
      ? DEFAULT_PORTFOLIO_SETTINGS.apiSettings.corsProxyUrl
      : apiObj['corsProxyUrl'];
  if (typeof rawCorsProxyUrl !== 'string' || rawCorsProxyUrl.trim().length > 512) {
    return {
      valid: false,
      tab: 'api',
      message: 'La URL del proxy CORS no es válida.',
    };
  }
  const corsProxyUrl = rawCorsProxyUrl.trim();
  if (corsProxyUrl && !validateHttpsUrl(corsProxyUrl).valid) {
    return {
      valid: false,
      tab: 'api',
      message: 'La URL del proxy CORS debe ser válida y usar https://.',
    };
  }

  const rawCustomTemplate =
    allowPartial && apiObj['customProxyUrlTemplate'] === undefined
      ? DEFAULT_PORTFOLIO_SETTINGS.apiSettings.customProxyUrlTemplate
      : apiObj['customProxyUrlTemplate'];
  if (typeof rawCustomTemplate !== 'string' || rawCustomTemplate.trim().length > 1024) {
    return {
      valid: false,
      tab: 'api',
      message: 'La plantilla de Proxy Propio no es válida.',
    };
  }
  const customProxyUrlTemplate = rawCustomTemplate.trim();

  if (provider === 'custom_proxy') {
    if (
      !customProxyUrlTemplate ||
      !buildCustomProxyUrl(customProxyUrlTemplate, 'IWDA.AS', 'IE00B4L5Y983').valid
    ) {
      return {
        valid: false,
        tab: 'api',
        message: 'La plantilla de Proxy Propio es obligatoria y debe ser una URL https:// válida.',
      };
    }
  } else if (
    customProxyUrlTemplate &&
    !buildCustomProxyUrl(customProxyUrlTemplate, 'IWDA.AS', 'IE00B4L5Y983').valid
  ) {
    return {
      valid: false,
      tab: 'api',
      message: 'La plantilla de Proxy Propio debe ser una URL https:// válida.',
    };
  }

  return {
    valid: true,
    settings: {
      totalBudget,
      equityPercentage,
      safeHavenPercentage,
      equityFixedBaseRatio,
      equityDynamicRatio,
      roundingMode: roundingMode as RoundingMode,
      apiSettings: {
        provider: provider as QuoteProviderType,
        apiKey,
        corsProxyUrl,
        customProxyUrlTemplate,
      },
    },
  };
}

export function parseAssetRecord(raw: unknown): Asset | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const rawId = raw['id'];
  if (typeof rawId !== 'string') {
    return null;
  }
  const id = rawId.trim();
  if (id.length < 1 || id.length > 128) {
    return null;
  }

  const rawIsin = raw['isin'];
  if (typeof rawIsin !== 'string') {
    return null;
  }
  const isin = rawIsin.trim().toUpperCase();
  if (!ASSET_ISIN_REGEX.test(isin)) {
    return null;
  }

  const rawTicker = raw['ticker'];
  if (typeof rawTicker !== 'string') {
    return null;
  }
  const ticker = rawTicker.trim().toUpperCase();
  if (!ASSET_TICKER_REGEX.test(ticker)) {
    return null;
  }

  const rawName = raw['name'];
  if (typeof rawName !== 'string') {
    return null;
  }
  const name = rawName.trim();
  if (name.length < 1 || name.length > 200) {
    return null;
  }

  const category = raw['category'];
  if (typeof category !== 'string' || !VALID_CATEGORIES.has(category as AssetCategory)) {
    return null;
  }

  const baseWeightPercentage = raw['baseWeightPercentage'];
  if (!isFiniteNumberInRange(baseWeightPercentage, 0, 100)) {
    return null;
  }

  const currentPrice = raw['currentPrice'];
  if (!isFiniteNumberInRange(currentPrice, 0, MAX_VALID_QUOTE_PRICE)) {
    return null;
  }

  const athPrice = raw['athPrice'];
  if (!isFiniteNumberInRange(athPrice, 0, MAX_VALID_QUOTE_PRICE)) {
    return null;
  }

  const asset: Asset = {
    id,
    isin,
    ticker,
    name,
    category: category as AssetCategory,
    baseWeightPercentage,
    currentPrice,
    athPrice,
  };

  const rawDynamicMultiplier = raw['dynamicMultiplier'];
  if (rawDynamicMultiplier !== undefined) {
    if (!isFiniteNumberInRange(rawDynamicMultiplier, 0, 100)) {
      return null;
    }
    asset.dynamicMultiplier = rawDynamicMultiplier;
  }

  const rawCurrency = raw['currency'];
  if (rawCurrency !== undefined && rawCurrency !== null && rawCurrency !== '') {
    if (typeof rawCurrency !== 'string') {
      return null;
    }
    const normalizedCurrency = normalizeCurrencyCode(rawCurrency);
    if (!normalizedCurrency) {
      return null;
    }
    asset.currency = normalizedCurrency;
  }

  const rawLastUpdated = raw['lastUpdated'];
  if (rawLastUpdated !== undefined) {
    if (typeof rawLastUpdated !== 'string' || rawLastUpdated.length > 64) {
      return null;
    }
    asset.lastUpdated = rawLastUpdated;
  }

  const rawStatus = raw['status'];
  if (rawStatus !== undefined) {
    if (typeof rawStatus !== 'string' || !VALID_STATUSES.has(rawStatus as QuoteStatus)) {
      return null;
    }
    asset.status = rawStatus === 'loading' ? 'idle' : (rawStatus as QuoteStatus);
  }

  const rawStatusMessage = raw['statusMessage'];
  if (rawStatusMessage !== undefined) {
    if (typeof rawStatusMessage !== 'string') {
      return null;
    }
    asset.statusMessage = rawStatusMessage.trim().slice(0, 200);
  }

  return asset;
}

export function parseStoredAssets(rawJson: string): Asset[] | null {
  if (typeof rawJson !== 'string' || getUtf8ByteLength(rawJson) > MAX_STORAGE_RAW_BYTES) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  let items: unknown[];
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (isPlainObject(parsed)) {
    if (parsed['version'] !== CURRENT_BACKUP_VERSION || !Array.isArray(parsed['assets'])) {
      return null;
    }
    items = parsed['assets'];
  } else {
    return null;
  }

  if (items.length > MAX_ASSETS_COUNT) {
    return null;
  }

  const assets: Asset[] = [];
  const seenIds = new Set<string>();
  for (const item of items) {
    const asset = parseAssetRecord(item);
    if (!asset || seenIds.has(asset.id)) {
      return null;
    }
    seenIds.add(asset.id);
    assets.push(asset);
  }

  return assets;
}

export function parseStoredSettings(rawJson: string): PortfolioSettings | null {
  if (typeof rawJson !== 'string' || getUtf8ByteLength(rawJson) > MAX_STORAGE_RAW_BYTES) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  if (!isPlainObject(parsed)) {
    return null;
  }

  if ('version' in parsed && parsed['version'] !== CURRENT_BACKUP_VERSION) {
    return null;
  }

  const validated = validatePortfolioSettingsDraft(parsed, { allowPartialApiSettings: true });
  return validated.valid ? validated.settings : null;
}

export function parseBackupJson(
  rawJson: string,
): { valid: true; data: ParsedBackupPayload } | { valid: false; message: string } {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return {
      valid: false,
      message: 'El archivo no contiene un JSON válido.',
    };
  }

  if (getUtf8ByteLength(rawJson) > MAX_BACKUP_BYTES) {
    return {
      valid: false,
      message: 'El archivo supera el tamaño máximo permitido (512 KB).',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      message: 'El archivo no contiene un JSON válido.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      valid: false,
      message: 'Formato de copia inválido: se esperaba un objeto JSON.',
    };
  }

  const version = parsed['version'];
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return {
      valid: false,
      message: 'Formato de copia inválido: falta la versión del esquema.',
    };
  }

  if (version !== CURRENT_BACKUP_VERSION) {
    return {
      valid: false,
      message: `Versión de copia no soportada (v${version}). Versión esperada: ${CURRENT_BACKUP_VERSION}.`,
    };
  }

  const rawExportedAt = parsed['exportedAt'];
  let exportedAt = new Date().toISOString();
  if (rawExportedAt !== undefined) {
    if (typeof rawExportedAt !== 'string' || rawExportedAt.length > 64) {
      return {
        valid: false,
        message: 'Formato de copia inválido: la fecha de exportación no es válida.',
      };
    }
    exportedAt = rawExportedAt;
  }

  const rawAssets = parsed['assets'];
  if (!Array.isArray(rawAssets)) {
    return {
      valid: false,
      message: 'Estructura de copia inválida: falta la lista de activos.',
    };
  }

  if (rawAssets.length > MAX_ASSETS_COUNT) {
    return {
      valid: false,
      message: `La copia supera el número máximo de activos permitido (${MAX_ASSETS_COUNT}).`,
    };
  }

  const assets: Asset[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawAssets.length; i++) {
    const asset = parseAssetRecord(rawAssets[i]);
    if (!asset) {
      return {
        valid: false,
        message: `El activo #${i + 1} de la copia tiene un formato o valores inválidos.`,
      };
    }
    if (seenIds.has(asset.id)) {
      return {
        valid: false,
        message: `La copia contiene un identificador de activo duplicado (${asset.id}).`,
      };
    }
    seenIds.add(asset.id);
    assets.push(asset);
  }

  const rawSettings = parsed['settings'];
  if (!isPlainObject(rawSettings)) {
    return {
      valid: false,
      message: 'Estructura de copia inválida: falta la configuración.',
    };
  }

  const settingsValidation = validatePortfolioSettingsDraft(rawSettings, {
    allowPartialApiSettings: false,
  });
  if (!settingsValidation.valid) {
    return {
      valid: false,
      message: settingsValidation.message,
    };
  }

  return {
    valid: true,
    data: {
      version,
      exportedAt,
      settings: settingsValidation.settings,
      assets,
    },
  };
}
