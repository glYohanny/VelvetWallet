/**
 * Pruebas del texto de la notificación de movimientos nuevos y del intervalo
 * de la sincronización automática.
 */
import { intervaloSincronizacion, SINCRONIZAR_POR_DEFECTO } from "@/constants/sincronizacion";
import { describirMovimiento, textoDelAviso } from "@/utils/avisoMovimientos";

import { movimiento } from "./ayuda";

describe("textoDelAviso", () => {
  it("sin movimientos nuevos no hay aviso", () => {
    expect(textoDelAviso([])).toBeNull();
  });

  it("un gasto dice el comercio, el monto y el banco", () => {
    const rappi = movimiento({ monto: -18_990, comercio: "Rappi", institucion: "Banco Simulado SFA" });
    expect(textoDelAviso([rappi])).toEqual({
      titulo: "Nuevo gasto en tu cuenta",
      cuerpo: "Rappi −$18.990 · Banco Simulado SFA",
    });
  });

  it("un abono se anuncia como abono, con signo +", () => {
    const abono = movimiento({ monto: 50_000, comercio: "Transferencia" });
    const aviso = textoDelAviso([abono]);
    expect(aviso?.titulo).toBe("Nuevo abono en tu cuenta");
    expect(aviso?.cuerpo).toContain("Transferencia +$50.000");
  });

  it("sin comercio usa la glosa del banco", () => {
    expect(describirMovimiento(movimiento({ monto: -6_947, comercio: null, glosaOriginal: "PAGO PSP 4471" })))
      .toBe("PAGO PSP 4471 −$6.947");
  });

  it("varios juntos: cuántos son y los tres primeros", () => {
    const nuevos = [
      movimiento({ monto: -1_000, comercio: "A" }),
      movimiento({ monto: -2_000, comercio: "B" }),
      movimiento({ monto: -3_000, comercio: "C" }),
      movimiento({ monto: -4_000, comercio: "D" }),
      movimiento({ monto: -5_000, comercio: "E" }),
    ];
    expect(textoDelAviso(nuevos)).toEqual({
      titulo: "5 movimientos nuevos",
      cuerpo: "A −$1.000, B −$2.000, C −$3.000 y 2 más",
    });
  });
});

describe("intervaloSincronizacion", () => {
  it("por defecto, 5 segundos", () => {
    expect(intervaloSincronizacion(undefined)).toBe(SINCRONIZAR_POR_DEFECTO);
    expect(intervaloSincronizacion("")).toBe(5);
  });

  it("respeta el valor configurado", () => {
    expect(intervaloSincronizacion("60")).toBe(60);
  });

  it("0 o un valor inválido la apaga", () => {
    expect(intervaloSincronizacion("0")).toBe(0);
    expect(intervaloSincronizacion("abc")).toBe(0);
    expect(intervaloSincronizacion("-3")).toBe(0);
  });
});
