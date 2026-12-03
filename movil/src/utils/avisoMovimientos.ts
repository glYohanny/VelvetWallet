/**
 * Texto de la notificación cuando llegan movimientos nuevos del banco.
 *
 * Solo lógica, sin nada visual: así se prueba sin un teléfono. Quién la
 * muestra y cuándo está en servicios/notificaciones.ts y en
 * datos/useSincronizacionAutomatica.ts.
 *
 * La notificación es local: la arma y la muestra el mismo teléfono, sin pasar
 * por servidores de terceros. Por eso puede llevar el comercio y el monto.
 */
import type { Movimiento } from "@/modelo/tipos";
import { pesos } from "@/utils/formato";

/** Cuántos movimientos se nombran en el texto cuando llegan varios juntos. */
const NOMBRADOS = 3;

function nombre(m: Movimiento): string {
  return m.comercio ?? m.glosaOriginal ?? (m.monto < 0 ? "Cargo" : "Abono");
}

/** "Rappi −$18.990" o "Transferencia +$50.000". */
export function describirMovimiento(m: Movimiento): string {
  const signo = m.monto < 0 ? "−" : "+";
  return `${nombre(m)} ${signo}${pesos(Math.abs(m.monto))}`;
}

export function textoDelAviso(nuevos: Movimiento[]): { titulo: string; cuerpo: string } | null {
  if (nuevos.length === 0) return null;

  if (nuevos.length === 1) {
    const [m] = nuevos;
    return {
      titulo: m.monto < 0 ? "Nuevo gasto en tu cuenta" : "Nuevo abono en tu cuenta",
      cuerpo: `${describirMovimiento(m)} · ${m.institucion}`,
    };
  }

  const resto = nuevos.length - NOMBRADOS;
  return {
    titulo: `${nuevos.length} movimientos nuevos`,
    cuerpo:
      nuevos.slice(0, NOMBRADOS).map(describirMovimiento).join(", ") +
      (resto > 0 ? ` y ${resto} más` : ""),
  };
}
