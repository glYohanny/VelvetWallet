/**
 * Los abonos del mes: qué es sueldo, qué es un ingreso extra y qué es solo
 * plata que se movió entre las cuentas de la misma persona.
 *
 * Solo lógica, sin nada visual. De aquí salen los ingresos del Inicio y la
 * pantalla de Abonos, así que las dos cuentan lo mismo.
 *
 * Reglas:
 *  · Sueldo base: el que declaró la persona; si no declaró, el que detecta el
 *    backend; si todavía no llegó esa respuesta, el que se detecta aquí con el
 *    MISMO criterio del backend (motor/sueldo.py): el abono que se repite con
 *    la misma glosa en al menos 3 meses distintos, por la mediana.
 *  · Transferencia entre cuentas propias: la glosa lo dice ("entre cuentas
 *    propias"), o hay un cargo del mismo monto en OTRA cuenta de la persona
 *    con un día de diferencia como máximo. No es plata nueva: no suma.
 *  · Abono de sueldo: el que calza con el sueldo base. Ya está contado en el
 *    sueldo base, así que tampoco suma otra vez.
 *  · Todo lo demás es un ingreso extra del mes y SÍ suma: una devolución, un
 *    trabajo extra, una transferencia de un tercero.
 */
import type { Movimiento } from "@/modelo/tipos";
import { claveMes } from "@/utils/formato";

/** Meses distintos para aceptar un abono como sueldo (igual que el backend). */
export const MINIMO_MESES_SUELDO = 3;

export type OrigenSueldo = "declarado" | "detectado";

export type SueldoBase = {
  monto: number;
  /** Glosa con que llega el sueldo. null si se declaró y no hay evidencia. */
  glosa: string | null;
  origen: OrigenSueldo;
};

/** Lo que entrega GET /api/perfil (ver servicios/perfil.ts). */
export type PerfilSueldo = {
  sueldoDeclarado: number | null;
  sueldoDetectado: { monto: number; glosa: string } | null;
};

export type TipoAbono = "sueldo" | "otro" | "propia";

export type AbonoDelMes = { movimiento: Movimiento; tipo: TipoAbono };

const PROPIAS = /cuentas?\s+propias?|entre\s+(mis\s+|tus\s+)?cuentas/i;
const TRANSFERENCIA = /transferencia/i;
const UN_DIA = 24 * 60 * 60 * 1000;

/**
 * Reduce una glosa a lo que la identifica, como `clave_comercio` del backend:
 * sin tildes, sin números ni signos, todo junto. "Abono de remuneración 0930"
 * y "ABONO DE REMUNERACION" quedan iguales.
 */
export function claveGlosa(glosa: string): string {
  const palabras = glosa
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .match(/[a-z]+/g);
  return palabras && palabras.length ? palabras.join("") : glosa.trim().toLowerCase();
}

function textoDe(m: Movimiento): string {
  return `${m.glosaOriginal ?? ""} ${m.comercio ?? ""}`;
}

function mediana(valores: number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
}

/**
 * El sueldo que se ve en los abonos, o null si no hay evidencia.
 *
 * Si el clasificador ya marcó un abono como "Sueldo", manda ese. Si no, se
 * busca el abono que se repite con la misma glosa en varios meses; entre
 * varios, gana el de más meses y, si empatan, el de monto mayor. Un abono
 * suelto nunca califica: así un depósito puntual no puede pasar por sueldo.
 */
export function detectarSueldo(movimientos: Movimiento[]): SueldoBase | null {
  const abonos = movimientos.filter((m) => m.monto > 0 && !m.excluido);

  const categorizado = abonos
    .filter((m) => m.categoria === "Sueldo")
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0];
  if (categorizado) {
    return { monto: categorizado.monto, glosa: categorizado.glosaOriginal, origen: "detectado" };
  }

  const grupos = new Map<string, Movimiento[]>();
  for (const m of abonos) {
    if (TRANSFERENCIA.test(textoDe(m))) continue;
    const clave = claveGlosa(m.glosaOriginal ?? "");
    grupos.set(clave, [...(grupos.get(clave) ?? []), m]);
  }

  let mejor: { meses: number; base: SueldoBase } | null = null;
  for (const grupo of grupos.values()) {
    const meses = new Set(grupo.map((m) => claveMes(m.fecha))).size;
    if (meses < MINIMO_MESES_SUELDO) continue;
    const reciente = grupo.reduce((a, b) => (a.fecha > b.fecha ? a : b));
    const base: SueldoBase = {
      monto: mediana(grupo.map((m) => m.monto)),
      glosa: reciente.glosaOriginal,
      origen: "detectado",
    };
    if (!mejor || meses > mejor.meses || (meses === mejor.meses && base.monto > mejor.base.monto)) {
      mejor = { meses, base };
    }
  }
  return mejor?.base ?? null;
}

/**
 * El sueldo con que se calcula el mes. Manda lo declarado, después lo que
 * detectó el backend y, mientras esa respuesta no llega, lo que se ve aquí.
 */
export function sueldoBase(
  movimientos: Movimiento[],
  perfil?: PerfilSueldo | null,
): SueldoBase | null {
  const local = detectarSueldo(movimientos);
  const glosaConocida = perfil?.sueldoDetectado?.glosa ?? local?.glosa ?? null;

  if (perfil?.sueldoDeclarado != null) {
    return { monto: perfil.sueldoDeclarado, glosa: glosaConocida, origen: "declarado" };
  }
  if (perfil?.sueldoDetectado) {
    return { monto: perfil.sueldoDetectado.monto, glosa: perfil.sueldoDetectado.glosa, origen: "detectado" };
  }
  return local;
}

/** ¿Es plata que solo se movió de una cuenta de la persona a otra? */
export function esTransferenciaPropia(abono: Movimiento, movimientos: Movimiento[]): boolean {
  if (PROPIAS.test(textoDe(abono))) return true;
  const cuando = new Date(abono.fecha).getTime();
  return movimientos.some(
    (m) =>
      m.monto === -abono.monto &&
      m.cuentaId !== abono.cuentaId &&
      Math.abs(new Date(m.fecha).getTime() - cuando) <= UN_DIA,
  );
}

export function esAbonoDeSueldo(abono: Movimiento, sueldo: SueldoBase | null): boolean {
  if (!sueldo) return false;
  if (abono.categoria === "Sueldo") return true;
  if (sueldo.glosa) return claveGlosa(abono.glosaOriginal ?? "") === claveGlosa(sueldo.glosa);
  // Sueldo declarado sin evidencia en los abonos: se reconoce por el monto.
  return Math.abs(abono.monto - sueldo.monto) <= sueldo.monto * 0.1;
}

/** Los abonos de un mes, del más reciente al más antiguo, con su tipo. */
export function abonosDelMes(
  movimientos: Movimiento[],
  mes: string,
  sueldo: SueldoBase | null,
): AbonoDelMes[] {
  return movimientos
    .filter((m) => m.monto > 0 && !m.excluido && claveMes(m.fecha) === mes)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    .map((m) => ({
      movimiento: m,
      tipo: esTransferenciaPropia(m, movimientos)
        ? "propia"
        : esAbonoDeSueldo(m, sueldo)
          ? "sueldo"
          : "otro",
    }));
}

/** Suma de los ingresos extra del mes (los que no son sueldo ni traspasos). */
export function otrosIngresos(abonos: AbonoDelMes[]): { total: number; cantidad: number } {
  const otros = abonos.filter((a) => a.tipo === "otro");
  return { total: otros.reduce((s, a) => s + a.movimiento.monto, 0), cantidad: otros.length };
}
