/**
 * Pruebas de los abonos del mes: qué es sueldo, qué es ingreso extra y qué es
 * una transferencia entre cuentas propias. De aquí salen los ingresos del
 * Inicio, así que un abono mal separado cambia el disponible.
 */
import { abonosDelMes, detectarSueldo, esTransferenciaPropia, sueldoBase } from "@/utils/abonos";
import { resumenDelMes, sueldoDetectado } from "@/utils/resumen";

import { movimiento, sueldo } from "./ayuda";

const NOV = "2026-11";

/** Un abono sin categoría, como los que llegan del banco. */
function abono(monto: number, glosa: string, fecha: string, campos = {}) {
  return movimiento({ monto, glosaOriginal: glosa, comercio: glosa, categoria: null, fecha, ...campos });
}

/** El sueldo como llega del banco: sin categoría, la misma glosa cada mes. */
function sueldosSinCategoria(meses: string[], monto = 850_000) {
  return meses.map((m) => abono(monto, "Abono de remuneracion", `${m}-30T12:00:00.000Z`));
}

describe("detectarSueldo", () => {
  it("manda el abono que el clasificador marcó como Sueldo", () => {
    expect(detectarSueldo([sueldo({ fecha: "2026-09-30T12:00:00.000Z" })])?.monto).toBe(850_000);
  });

  it("reconoce el abono que se repite con la misma glosa en 3 meses, por la mediana", () => {
    const movs = [
      ...sueldosSinCategoria(["2026-08", "2026-09"]),
      abono(900_000, "ABONO DE REMUNERACIÓN 1030", "2026-10-30T12:00:00.000Z"),
    ];
    const base = detectarSueldo(movs);
    expect(base?.monto).toBe(850_000);
    expect(base?.origen).toBe("detectado");
  });

  it("un depósito suelto NO pasa por sueldo", () => {
    const movs = [
      ...sueldosSinCategoria(["2026-08", "2026-09", "2026-10"]),
      abono(50_000, "Deposito", "2026-11-20T12:00:00.000Z"),
    ];
    expect(detectarSueldo(movs)?.monto).toBe(850_000);
    expect(sueldoDetectado(movs)?.glosaOriginal).toBe("Abono de remuneracion");
  });

  it("sin evidencia de 3 meses no propone nada", () => {
    expect(detectarSueldo(sueldosSinCategoria(["2026-09", "2026-10"]))).toBeNull();
  });
});

describe("sueldoBase", () => {
  const movs = sueldosSinCategoria(["2026-08", "2026-09", "2026-10"]);

  it("manda lo declarado por la persona", () => {
    const base = sueldoBase(movs, { sueldoDeclarado: 1_000_000, sueldoDetectado: null });
    expect(base).toEqual({ monto: 1_000_000, glosa: "Abono de remuneracion", origen: "declarado" });
  });

  it("si no declaró, usa lo que detectó el backend", () => {
    const base = sueldoBase(movs, {
      sueldoDeclarado: null,
      sueldoDetectado: { monto: 860_000, glosa: "Abono de remuneracion" },
    });
    expect(base?.monto).toBe(860_000);
  });

  it("sin respuesta del backend, lo detecta aquí", () => {
    expect(sueldoBase(movs, null)?.monto).toBe(850_000);
  });
});

describe("transferencias entre cuentas propias", () => {
  it("se reconocen por la glosa", () => {
    const t = abono(120_000, "Transferencia entre cuentas propias", "2026-11-05T12:00:00.000Z");
    expect(esTransferenciaPropia(t, [t])).toBe(true);
  });

  it("se reconocen por el par: el mismo monto sale de otra cuenta tuya ese día", () => {
    const sale = movimiento({ monto: -70_000, cuentaId: "CTA-0001", fecha: "2026-11-10T09:00:00.000Z" });
    const entra = abono(70_000, "Transferencia", "2026-11-10T09:01:00.000Z", { cuentaId: "CTA-0002" });
    expect(esTransferenciaPropia(entra, [sale, entra])).toBe(true);
  });

  it("una transferencia de un tercero NO es propia", () => {
    const entra = abono(50_000, "Transferencia", "2026-11-30T12:00:00.000Z");
    expect(esTransferenciaPropia(entra, [entra])).toBe(false);
  });
});

describe("abonosDelMes y resumenDelMes", () => {
  const historia = sueldosSinCategoria(["2026-08", "2026-09", "2026-10", "2026-11"]);

  it("separa sueldo, ingresos extra y traspasos propios", () => {
    const movs = [
      ...historia,
      abono(100_000, "Transferencia", "2026-11-30T12:00:00.000Z"),
      abono(50_000, "Transferencia", "2026-11-30T12:00:00.000Z"),
      abono(120_000, "Transferencia entre cuentas propias", "2026-11-05T12:00:00.000Z"),
    ];
    const tipos = abonosDelMes(movs, NOV, detectarSueldo(movs)).map((a) => [a.movimiento.monto, a.tipo]);
    expect(tipos).toEqual(
      expect.arrayContaining([
        [850_000, "sueldo"],
        [100_000, "otro"],
        [50_000, "otro"],
        [120_000, "propia"],
      ]),
    );
  });

  it("los ingresos son sueldo + extra, sin contar el sueldo dos veces ni los traspasos", () => {
    const movs = [
      ...historia,
      abono(100_000, "Transferencia", "2026-11-30T12:00:00.000Z"),
      abono(50_000, "Transferencia", "2026-11-30T12:00:00.000Z"),
      abono(120_000, "Transferencia entre cuentas propias", "2026-11-05T12:00:00.000Z"),
      movimiento({ monto: -5_000, fecha: "2026-11-30T12:00:00.000Z" }),
    ];
    const r = resumenDelMes(movs, NOV);
    expect(r.sueldo).toBe(850_000);
    expect(r.otrosIngresos).toBe(150_000);
    expect(r.cantidadOtrosIngresos).toBe(2);
    expect(r.ingresos).toBe(1_000_000);
    expect(r.disponible).toBe(995_000);
  });

  it("un depósito suelto suma como extra en vez de reemplazar al sueldo", () => {
    const movs = [...historia, abono(50_000, "Deposito", "2026-11-20T12:00:00.000Z")];
    const r = resumenDelMes(movs, NOV);
    expect(r.sueldo).toBe(850_000);
    expect(r.ingresos).toBe(900_000);
  });

  it("un abono excluido por la persona no suma", () => {
    const movs = [...historia, abono(50_000, "Transferencia", "2026-11-30T12:00:00.000Z", { excluido: true })];
    expect(resumenDelMes(movs, NOV).otrosIngresos).toBe(0);
  });
});
