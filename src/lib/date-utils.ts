/**
 * Converte uma string de data ISO (YYYY-MM-DD) para Date sem problemas de timezone
 * @param dateString - String no formato YYYY-MM-DD
 * @returns Date object interpretado corretamente no timezone local
 */
export function parseDateString(dateString: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateString.trim())) {
    const [year, month, day] = dateString.trim().split('-').map(Number)
    return new Date(year, month - 1, day)
  }
  return new Date(dateString)
}

/**
 * Formata uma data para o formato local português
 * @param dateString - String no formato YYYY-MM-DD ou ISO timestamp
 * @param options - Opções de formatação
 * @returns String formatada em português brasileiro
 */
export function formatDate(
  dateString: string,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }
): string {
  if (!dateString) return '-'
  try {
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateString.trim())
    const date = parseDateString(dateString)
    if (Number.isNaN(date.getTime())) return dateString

    const hasTime = options.hour !== undefined || options.minute !== undefined
    if (hasTime) {
      return date.toLocaleString('pt-BR', isDateOnly ? options : { timeZone: 'America/Sao_Paulo', ...options })
    }
    return date.toLocaleDateString('pt-BR', isDateOnly ? options : { timeZone: 'America/Sao_Paulo', ...options })
  } catch (e) {
    console.error('Erro ao formatar data:', e)
    return dateString
  }
}
