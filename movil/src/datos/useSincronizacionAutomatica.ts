/**
 * Sincronización automática + notificación de movimientos nuevos.
 *
 * El estándar del SFA es de consulta: Velvet le pide los datos al banco, el
 * banco no avisa solo. Para enterarse de un pago apenas ocurre, la app
 * vuelve a consultar cada pocos segundos mientras está abierta y, si llegó
 * algo nuevo, lo avisa con una notificación local del teléfono.
 *
 * Cada cuánto: ver constants/sincronizacion.ts (5 segundos por defecto, para
 * la prueba; configurable con EXPO_PUBLIC_SINCRONIZAR_CADA_SEGUNDOS).
 *
 * Se monta una sola vez, en el layout de las pestañas: corre mientras hay
 * sesión, en cualquier pestaña.
 */
import { useEffect, useRef } from "react";

import { intervaloSincronizacion } from "@/constants/sincronizacion";
import { useMovimientos } from "@/datos/MovimientosContexto";
import { avisar, prepararNotificaciones } from "@/servicios/notificaciones";
import { useSesion } from "@/sesion/SesionContexto";
import { textoDelAviso } from "@/utils/avisoMovimientos";

export function useSincronizacionAutomatica(): void {
  const { usuario } = useSesion();
  const { sincronizar, sincronizando, cargaInicial, conexiones } = useMovimientos();
  const segundos = intervaloSincronizacion();
  const hayBancos = conexiones.some((c) => (c.fuente ?? "sfa") === "sfa");

  // Refs: el intervalo no se rearma cada vez que cambian estos valores.
  const enCurso = useRef(false);
  const manual = useRef(sincronizando);
  const puedeAvisar = useRef(false);

  useEffect(() => {
    manual.current = sincronizando;
  }, [sincronizando]);

  useEffect(() => {
    if (!usuario || cargaInicial || !hayBancos || segundos <= 0) return;

    let vivo = true;
    prepararNotificaciones()
      .then((ok) => {
        puedeAvisar.current = ok;
      })
      .catch(() => {
        puedeAvisar.current = false;
      });

    const id = setInterval(async () => {
      // Si el usuario tocó "Sincronizar" o la vuelta anterior no terminó, se
      // salta esta: nunca dos consultas al banco a la vez.
      if (enCurso.current || manual.current) return;
      enCurso.current = true;
      try {
        const r = await sincronizar({ silencioso: true });
        const aviso = textoDelAviso(r.movimientosNuevos);
        if (vivo && aviso && puedeAvisar.current) await avisar(aviso.titulo, aviso.cuerpo);
      } catch {
        // Silencioso: un banco caído o sin red no debe llenar la pantalla de
        // errores cada pocos segundos. La próxima vuelta lo intenta de nuevo.
      } finally {
        enCurso.current = false;
      }
    }, segundos * 1000);

    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [usuario, cargaInicial, hayBancos, segundos, sincronizar]);
}
