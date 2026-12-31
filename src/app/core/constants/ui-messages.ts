export const UI_MESSAGES = {
  status: {
    readyForSync: 'Listo para sincronizar cotización',
    fetchingQuote: 'Consultando cotización de mercado...',
    manualAthPreservedSuffix: ' (ATH manual conservado)',
    updatedAt: (timeText: string, athSuffix = ''): string =>
      `Actualizado a las ${timeText}${athSuffix}`,
    online: 'En línea',
    offline: 'Sin conexión',
  },
  quotes: {
    tickerRequired: 'El símbolo (ticker) es obligatorio para consultar cotizaciones automáticas.',
    networkError: 'Error de conexión de red al consultar la cotización.',
    requestFailed: 'Error en la consulta de mercado.',
    fetchFailedManualFallback:
      'No se pudo obtener la cotización. Puedes editarla manualmente.',
    invalidPrice: 'Precio de mercado no válido en la respuesta del proveedor.',
    invalidAth: 'Valor de ATH no válido en la respuesta del proveedor.',
    httpsRequired: 'La URL debe usar HTTPS (https://).',
    invalidHttpsUrl: 'La URL HTTPS no es válida.',
    corsProxyHttpsRequired: 'La URL del proxy CORS debe usar HTTPS (https://).',
    yahooInvalidResponse: 'Respuesta no válida de Yahoo Finance.',
    yahooError: 'Error devuelto por Yahoo Finance.',
    yahooSymbolNotFound: 'Símbolo no encontrado en Yahoo Finance.',
    yahooInvalidPrice: 'Precio de mercado no válido en la respuesta de Yahoo Finance.',
    fmpMissingApiKey: 'Falta la clave de API de FinancialModelingPrep en Configuración.',
    fmpEmptyQuote: 'FinancialModelingPrep no devolvió cotización para este símbolo.',
    avMissingApiKey: 'Falta la clave de API de Alpha Vantage en Configuración.',
    avInvalidResponse: 'Respuesta no válida de Alpha Vantage.',
    avEmptyQuote: 'Alpha Vantage no devolvió cotización para este símbolo.',
    customProxyMissingTemplate: 'Falta la plantilla de URL de Proxy Propio en Configuración.',
    customProxyHttpsRequired: 'La URL del Proxy Propio debe usar HTTPS (https://).',
    customProxyInvalidTemplate: 'La plantilla de URL de Proxy Propio no es válida.',
    customProxyInvalidResponse: 'Respuesta JSON no válida del proxy personalizado.',
  },
  dca: {
    equityWeightWarning: (sum: number): string =>
      `Las ponderaciones de Renta Variable suman ${sum}% (deben sumar 100%).`,
    safeHavenWeightWarning: (sum: number): string =>
      `Las ponderaciones de Oro / Refugio suman ${sum}% (deben sumar 100%).`,
    noSafeHavenBudgetNotice: (pct: number): string =>
      `No hay activos de Oro / Refugio: su ${pct}% del presupuesto se asigna a Renta Variable.`,
    noEquityBudgetNotice: (pct: number): string =>
      `No hay activos de Renta Variable: su ${pct}% del presupuesto se asigna a Oro / Refugio.`,
  },
  isin: {
    empty: 'Introduce un código ISIN.',
    format:
      'El ISIN debe tener 12 caracteres: 2 letras de país, 9 alfanuméricos y 1 dígito de control.',
    checksum: 'El código ISIN no es válido (dígito de control ISO 6166 incorrecto).',
  },
  validation: {
    invalidSettingsFormat: 'La configuración no tiene un formato válido.',
    invalidBudget:
      'El presupuesto periódico debe ser mayor que 0 € y no superar 100.000.000 €.',
    invalidCategorySplit:
      'Los porcentajes de Renta Variable y Activo Refugio deben estar entre 0% y 100% y sumar 100%.',
    invalidEquitySplit:
      'La subdivisión Fija y Dinámica de Renta Variable debe estar entre 0% y 100% y sumar 100%.',
    invalidRoundingMode: 'El modo de redondeo seleccionado no es válido.',
    invalidApiSettingsFormat: 'La configuración de API no tiene un formato válido.',
    invalidProvider: 'El proveedor de cotizaciones seleccionado no es válido.',
    invalidApiKey: 'La clave de API no es válida o supera la longitud máxima permitida.',
    invalidCorsProxyUrl: 'La URL del proxy CORS no es válida.',
    corsProxyMustBeHttps: 'La URL del proxy CORS debe ser válida y usar https://.',
    invalidCustomProxyTemplate: 'La plantilla de Proxy Propio no es válida.',
    customProxyRequiredHttps:
      'La plantilla de Proxy Propio es obligatoria y debe ser una URL https:// válida.',
    customProxyMustBeHttps: 'La plantilla de Proxy Propio debe ser una URL https:// válida.',
  },
  backup: {
    importSuccess: (count: number): string =>
      `Se han restaurado ${count} activos y la configuración de la cartera.`,
    invalidJson: 'El archivo no contiene un JSON válido.',
    maxSizeExceeded: 'El archivo supera el tamaño máximo permitido (512 KB).',
    expectedObject: 'Formato de copia inválido: se esperaba un objeto JSON.',
    missingVersion: 'Formato de copia inválido: falta la versión del esquema.',
    unsupportedVersion: (found: number, expected: number): string =>
      `Versión de copia no soportada (v${found}). Versión esperada: ${expected}.`,
    invalidExportedAt: 'Formato de copia inválido: la fecha de exportación no es válida.',
    missingAssetsList: 'Estructura de copia inválida: falta la lista de activos.',
    tooManyAssets: (max: number): string =>
      `La copia supera el número máximo de activos permitido (${max}).`,
    invalidAssetAt: (position: number): string =>
      `El activo #${position} de la copia tiene un formato o valores inválidos.`,
    duplicateAssetId: (id: string): string =>
      `La copia contiene un identificador de activo duplicado (${id}).`,
    missingSettings: 'Estructura de copia inválida: falta la configuración.',
    exportWithKeyDetail: 'Archivo JSON descargado (incluye API Key sin cifrar).',
    exportWithoutKeyDetail: 'Archivo JSON descargado (API Key excluida por seguridad).',
    fileReadError: 'No se pudo leer el archivo seleccionado.',
    resetConfirm:
      '¿Restablecer cartera y parámetros por defecto? Se perderán las modificaciones locales.',
  },
  assets: {
    deleteConfirm: (ticker: string, isin: string): string =>
      `¿Estás seguro de que deseas eliminar el activo ${ticker} (${isin})?`,
    duplicateIsinDetail: (isin: string, ticker: string): string =>
      `Ya existe un activo con el ISIN ${isin} (${ticker}).`,
    categoryWeightWarningDetail: (categoryLabel: string, projectedWeight: number): string =>
      `La suma en ${categoryLabel} es del ${projectedWeight}% (debe sumar 100%).`,
  },
} as const;
