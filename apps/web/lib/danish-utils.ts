/**
 * Danish utility functions for localization and formatting
 */

/**
 * Format currency in Danish Kroner (DKK)
 */
export function formatCurrency(amount: number, includeSymbol: boolean = true): string {
  const formatted = new Intl.NumberFormat('da-DK', {
    style: 'decimal',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)

  return includeSymbol ? `${formatted} kr` : formatted
}

/**
 * Format percentage in Danish locale
 */
export function formatPercentage(value: number, decimals: number = 1): string {
  return new Intl.NumberFormat('da-DK', {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}

/**
 * Format number with Danish locale
 */
export function formatNumber(value: number, decimals: number = 2): string {
  return new Intl.NumberFormat('da-DK', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}

/**
 * Format date in Danish locale
 */
export function formatDate(date: Date | string, format: 'short' | 'long' | 'dateOnly' = 'short'): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date

  switch (format) {
    case 'long':
      return dateObj.toLocaleDateString('da-DK', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    case 'dateOnly':
      return dateObj.toLocaleDateString('da-DK')
    case 'short':
    default:
      return dateObj.toLocaleDateString('da-DK', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
  }
}

/**
 * Format time in Danish locale
 */
export function formatTime(date: Date | string): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date
  return dateObj.toLocaleTimeString('da-DK', {
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Format datetime in Danish locale
 */
export function formatDateTime(date: Date | string): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date
  return dateObj.toLocaleString('da-DK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Parse Danish currency string to number
 */
export function parseCurrency(currencyString: string): number {
  const cleaned = currencyString
    .replace(/\s*kr\s*$/i, '') // Remove 'kr' suffix
    .replace(/\./g, '') // Remove thousand separators
    .replace(',', '.') // Replace comma with decimal point

  return parseFloat(cleaned) || 0
}

/**
 * Format area in square meters with Danish locale
 */
export function formatArea(area: number): string {
  return `${formatNumber(area, 1)} m²`
}

/**
 * Format length in meters with Danish locale
 */
export function formatLength(length: number): string {
  return `${formatNumber(length, 1)} m`
}

/**
 * Format VAT (Danish Moms) display
 */
export function formatVat(amount: number, rate: number = 0.25): string {
  return `${formatCurrency(amount)} (moms ${formatPercentage(rate, 0)})`
}

/**
 * Calculate and format price per unit with Danish currency
 */
export function formatPricePerUnit(totalPrice: number, quantity: number, unit: string): string {
  if (quantity === 0) return `0,00 kr/${unit}`
  const pricePerUnit = totalPrice / quantity
  return `${formatCurrency(pricePerUnit)}/${unit}`
}

/**
 * Danish postal code validation
 */
export function validatePostalCode(postalCode: string): boolean {
  const cleaned = postalCode.trim()
  return /^\d{4}$/.test(cleaned)
}

/**
 * Danish phone number formatting
 */
export function formatPhoneNumber(phoneNumber: string): string {
  const cleaned = phoneNumber.replace(/\D/g, '')
  
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 2)} ${cleaned.slice(2, 4)} ${cleaned.slice(4, 6)} ${cleaned.slice(6, 8)}`
  }
  
  return phoneNumber // Return original if not 8 digits
}

/**
 * Danish measurement units translation
 */
export const DANISH_UNITS = {
  'm2': 'm²',
  'lm': 'løbende meter',
  'stk': 'stykker',
  'timer': 'timer',
  'pkg': 'pakke',
  'liter': 'liter',
  'kg': 'kilogram'
} as const

/**
 * Get Danish unit label
 */
export function getDanishUnit(unit: string): string {
  return DANISH_UNITS[unit as keyof typeof DANISH_UNITS] || unit
}

/**
 * Danish room type translations
 */
export const DANISH_ROOM_TYPES = {
  'living_room': 'Stue',
  'bedroom': 'Soveværelse',
  'kitchen': 'Køkken',
  'bathroom': 'Badeværelse',
  'hallway': 'Gang',
  'office': 'Kontor',
  'dining_room': 'Spisestue',
  'utility_room': 'Bryggers',
  'basement': 'Kælder',
  'attic': 'Loft',
  'garage': 'Garage',
  'other': 'Andet'
} as const

/**
 * Get Danish room type label
 */
export function getDanishRoomType(roomType: string): string {
  return DANISH_ROOM_TYPES[roomType as keyof typeof DANISH_ROOM_TYPES] || roomType
}

/**
 * Format business registration number (CVR)
 */
export function formatCVR(cvr: string): string {
  const cleaned = cvr.replace(/\D/g, '')
  
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 2)} ${cleaned.slice(2, 4)} ${cleaned.slice(4, 6)} ${cleaned.slice(6, 8)}`
  }
  
  return cvr
}

/**
 * Validate Danish CVR number
 */
export function validateCVR(cvr: string): boolean {
  const cleaned = cvr.replace(/\D/g, '')
  return /^\d{8}$/.test(cleaned)
}