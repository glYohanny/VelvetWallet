/**
 * Abonos del mes: de dónde salen los ingresos que muestra el Inicio.
 *
 * Separa tres cosas que el banco manda todas como "abono":
 *  · el sueldo, que se cuenta como base fija aunque llegue a fin de mes;
 *  · los ingresos extra (una devolución, un trabajo extra), que sí se suman;
 *  · las transferencias entre cuentas propias, que no son plata nueva.
 *
 * Las cifras salen de las mismas funciones del Inicio (utils/abonos.ts y
 * utils/resumen.ts), así que lo que se ve aquí cuadra con la tarjeta de
 * ingresos.
 */
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Nota, Pantalla, Seccion } from "@/components/Pantalla";
import { espacio, fuente, radio } from "@/constants/tema";
import { useMovimientos } from "@/datos/MovimientosContexto";
import type { Movimiento } from "@/modelo/tipos";
import { obtenerPerfil, type Perfil } from "@/servicios/perfil";
import { crearEstilos, useColores } from "@/tema/TemaContexto";
import { abonosDelMes, sueldoBase, type AbonoDelMes } from "@/utils/abonos";
import { claveMes, fechaCorta, nombreMes, pesos } from "@/utils/formato";
import { resumenDelMes } from "@/utils/resumen";

type NombreIcono = keyof typeof Ionicons.glyphMap;

export default function Abonos() {
  const estilos = useEstilos();
  const router = useRouter();
  const { movimientos } = useMovimientos();
  const parametros = useLocalSearchParams<{ mes?: string }>();
  const [perfil, setPerfil] = useState<Perfil | null>(null);

  useFocusEffect(
    useCallback(() => {
      obtenerPerfil().then(setPerfil).catch(() => {});
    }, []),
  );

  const volver = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (movimientos.length === 0) {
    return (
      <Pantalla titulo="Abonos" onAtras={volver}>
        <Nota>Todavía no hay movimientos. Conecta tu banco desde el Inicio.</Nota>
      </Pantalla>
    );
  }

  const mes = parametros.mes ?? claveMes(movimientos[0].fecha);
  const base = sueldoBase(movimientos, perfil);
  const resumen = resumenDelMes(movimientos, mes, perfil);
  const abonos = abonosDelMes(movimientos, mes, base);
  const deSueldo = abonos.filter((a) => a.tipo === "sueldo");
  const otros = abonos.filter((a) => a.tipo === "otro");
  const propias = abonos.filter((a) => a.tipo === "propia");

  const origenSueldo = !base
    ? "Todavía no se reconoce un sueldo en tus abonos. Puedes declararlo en Cuentas."
    : base.origen === "declarado"
      ? "El que declaraste en Cuentas."
      : `Detectado en tus abonos${base.glosa ? `: "${base.glosa}"` : ""}.`;

  return (
    <Pantalla titulo="Abonos" etiqueta={nombreMes(mes)} onAtras={volver}>
      <View style={estilos.resumen}>
        <Text style={estilos.rotulo}>INGRESOS DE {nombreMes(mes).toUpperCase()}</Text>
        <Text style={estilos.total}>{pesos(resumen.ingresos)}</Text>
        <View style={estilos.linea}>
          <Text style={estilos.lineaTexto}>Sueldo</Text>
          <Text style={estilos.lineaMonto}>{pesos(resumen.sueldo)}</Text>
        </View>
        <View style={estilos.linea}>
          <Text style={estilos.lineaTexto}>Otros ingresos</Text>
          <Text style={estilos.lineaMonto}>+{pesos(resumen.otrosIngresos)}</Text>
        </View>
      </View>

      <Seccion titulo="Sueldo" />
      <Text style={estilos.explica}>{origenSueldo}</Text>
      {deSueldo.length > 0 ? (
        <Lista abonos={deSueldo} icono="briefcase-outline" />
      ) : base ? (
        <Nota>
          El abono del sueldo no llegó en {nombreMes(mes).toLowerCase()}. Igual se cuenta como base
          todo el mes, porque llega a fin de mes.
        </Nota>
      ) : null}

      <Seccion titulo="Otros ingresos" />
      {otros.length > 0 ? (
        <Lista abonos={otros} icono="add-circle-outline" signo="+" />
      ) : (
        <Nota>No te llegaron otros abonos este mes.</Nota>
      )}

      {propias.length > 0 ? (
        <>
          <Seccion titulo="Entre tus cuentas · no suman" />
          <Lista abonos={propias} icono="swap-horizontal-outline" apagado />
          <Nota>
            Es plata que pasó de una de tus cuentas a otra: no es un ingreso nuevo, así que no se
            suma al disponible.
          </Nota>
        </>
      ) : null}
    </Pantalla>
  );
}

function Lista({
  abonos,
  icono,
  signo = "",
  apagado = false,
}: {
  abonos: AbonoDelMes[];
  icono: NombreIcono;
  signo?: string;
  apagado?: boolean;
}) {
  const estilos = useEstilos();
  const colores = useColores();
  return (
    <View style={estilos.grupo}>
      {abonos.map(({ movimiento: m }, i) => (
        <View key={m.id} style={[estilos.fila, i > 0 && estilos.conLinea]}>
          <View style={estilos.icono}>
            <Ionicons name={icono} size={17} color={colores.texto2} />
          </View>
          <View style={estilos.cuerpo}>
            <Text style={estilos.descripcion} numberOfLines={1}>
              {nombreDe(m)}
            </Text>
            <Text style={estilos.detalle}>
              {fechaCorta(m.fecha)} · {m.institucion}
            </Text>
          </View>
          <Text style={[estilos.monto, apagado && estilos.montoApagado]}>
            {signo}
            {pesos(m.monto)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function nombreDe(m: Movimiento): string {
  return m.comercio ?? m.glosaOriginal ?? "Abono";
}

const useEstilos = crearEstilos((colores) => StyleSheet.create({
  resumen: { backgroundColor: colores.tarjeta, borderRadius: radio.l, padding: espacio.l, gap: espacio.s },
  rotulo: { color: colores.texto3, fontFamily: fuente.tituloMedio, fontSize: 12, letterSpacing: 1.2 },
  total: { color: colores.texto, fontFamily: fuente.titulo, fontSize: 30, letterSpacing: -0.5 },
  linea: { flexDirection: "row", justifyContent: "space-between" },
  lineaTexto: { color: colores.texto2, fontFamily: fuente.texto, fontSize: 14 },
  lineaMonto: { color: colores.texto, fontFamily: fuente.textoMedio, fontSize: 14 },
  explica: { color: colores.texto3, fontFamily: fuente.texto, fontSize: 13, marginBottom: espacio.s },
  grupo: { backgroundColor: colores.tarjeta, borderRadius: radio.l, paddingHorizontal: espacio.l },
  fila: { flexDirection: "row", alignItems: "center", gap: espacio.m, paddingVertical: espacio.m },
  conLinea: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colores.linea },
  icono: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colores.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  cuerpo: { flex: 1, gap: 2 },
  descripcion: { color: colores.texto, fontFamily: fuente.textoMedio, fontSize: 14.5 },
  detalle: { color: colores.texto3, fontFamily: fuente.texto, fontSize: 12.5 },
  monto: { color: colores.texto, fontFamily: fuente.textoFuerte, fontSize: 14.5 },
  montoApagado: { color: colores.texto3 },
}));
