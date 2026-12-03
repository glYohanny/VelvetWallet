/**
 * Cada cuántos segundos la app vuelve a consultar a los bancos por su cuenta
 * (ver datos/useSincronizacionAutomatica.ts).
 *
 * Se configura con EXPO_PUBLIC_SINCRONIZAR_CADA_SEGUNDOS al levantar o al
 * compilar la app; 0 la apaga. Por defecto 5 segundos, para que en una prueba
 * el aviso de un pago nuevo llegue al tiro. Para uso real conviene subirlo
 * (60 o más): cada vuelta consulta a todos los bancos vinculados.
 */
export const SINCRONIZAR_POR_DEFECTO = 5;

export function intervaloSincronizacion(
  valor: string | undefined = process.env.EXPO_PUBLIC_SINCRONIZAR_CADA_SEGUNDOS,
): number {
  if (valor === undefined || valor.trim() === "") return SINCRONIZAR_POR_DEFECTO;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
