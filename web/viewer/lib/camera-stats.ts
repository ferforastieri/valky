/**
 * Buckets do intervalo a partir das estatísticas da câmera. A contagem vem da
 * própria barra do gráfico: criar o bucket com zero mostrava "0 eventos" no
 * cabeçalho mesmo com a lista preenchida.
 */
export interface StatsInterval {
  start: string;
  end: string;
  count: number;
}

export function dayInterval(day: string, count: number): StatsInterval | null {
  const start = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + 86_400_000);
  return { start: start.toISOString(), end: end.toISOString(), count };
}

export function hourInterval(hour: number, count: number, now: Date = new Date()): StatsInterval {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour));
  const end = new Date(start.getTime() + 3_600_000);
  return { start: start.toISOString(), end: end.toISOString(), count };
}
