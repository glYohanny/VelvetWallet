/**
 * PM2: los cuatro servicios de Velvet Wallet bajo un administrador de procesos.
 *
 * Lo usa iniciar.ps1 (no hace falta llamarlo a mano). Frente a abrir una
 * ventana por servicio, PM2:
 *   · vuelve a levantar un servicio si se cae (autorestart), con una pausa
 *     entre intentos y un tope, para no quedar en un ciclo infinito;
 *   · deja los registros de todos en logs/ con fecha y hora;
 *   · muestra el estado de todos de una vez:  pm2 status
 *
 * Comandos útiles:
 *   pm2 status                    estado de los servicios
 *   pm2 logs velvet-backend       registros en vivo (o sin nombre: todos)
 *   pm2 restart velvet-backend    reinicia uno
 *   .\iniciar.cmd -Detener        cierra todo
 *
 * iniciar.ps1 define estas variables antes de llamar a PM2:
 *   VELVET_PY       python.exe del .venv
 *   VELVET_ESCUCHA  127.0.0.1 (solo este PC) o 0.0.0.0 (modo -Red)
 *   y, en modo -Red, las direcciones con la IP del PC (ver iniciar.ps1).
 *
 * Sin --reload: para una demo conviene que el código no se recargue solo a
 * mitad de camino. Si se cambia código, se vuelve a correr iniciar.cmd.
 */
const path = require("path");

const raiz = __dirname;
const py = process.env.VELVET_PY || path.join(raiz, ".venv", "Scripts", "python.exe");
const escucha = process.env.VELVET_ESCUCHA || "127.0.0.1";

/** Solo las variables que vienen definidas (las del modo -Red, por ejemplo). */
function desde(...nombres) {
  const env = {};
  for (const n of nombres) if (process.env[n]) env[n] = process.env[n];
  return env;
}

/** Lo común a todos: reinicio automático acotado y registros en logs/. */
function servicio(nombre, extra) {
  return {
    name: nombre,
    autorestart: true,
    // Si se cae, espera 2 s y vuelve a intentar, como máximo 15 veces
    // seguidas. Un proceso que vivió menos de 10 s cuenta como caída.
    restart_delay: 2000,
    max_restarts: 15,
    min_uptime: "10s",
    time: true,
    // Un solo archivo por servicio: uvicorn escribe hasta "Application startup
    // complete" por el canal de errores, y separarlos solo confunde.
    out_file: path.join(raiz, "logs", `${nombre}.log`),
    error_file: path.join(raiz, "logs", `${nombre}.log`),
    ...extra,
  };
}

const uvicorn = (modulo, puerto) => ["-m", "uvicorn", modulo, "--host", escucha, "--port", String(puerto)];

const apps = [
  servicio("velvet-simulador", {
    cwd: path.join(raiz, "simulador"),
    script: py,
    args: uvicorn("app.main:app", 8001),
    interpreter: "none",
    env: { PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1", ...desde("SFA_REDIRECT_URIS") },
  }),
  servicio("velvet-austral", {
    cwd: path.join(raiz, "simulador"),
    script: py,
    args: uvicorn("app.main:app", 8002),
    interpreter: "none",
    env: { PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1", SFA_BANCO: "austral", ...desde("SFA_REDIRECT_URIS") },
  }),
  servicio("velvet-backend", {
    cwd: path.join(raiz, "backend"),
    script: py,
    args: uvicorn("api.main:app", 8000),
    interpreter: "none",
    env: {
      PYTHONIOENCODING: "utf-8",
      PYTHONUNBUFFERED: "1",
      ...desde(
        "SFA_AUTORIZAR_URL",
        "SFA_AUSTRAL_URL",
        "SFA_REDIRECT_URI",
        "VELVET_RETORNOS_PERMITIDOS",
        "VELVET_RETORNO",
      ),
    },
  }),
];

// La app web (Expo). iniciar.ps1 -SinApp la deja fuera.
if (process.env.VELVET_SIN_APP !== "1") {
  apps.push(
    servicio("velvet-app", {
      cwd: path.join(raiz, "movil"),
      script: path.join(raiz, "movil", "node_modules", "expo", "bin", "cli"),
      args: ["start", "--web", "--port", "8081"],
      interpreter: "node",
      env: { ...desde("EXPO_PUBLIC_SINCRONIZAR_CADA_SEGUNDOS") },
    }),
  );
}

module.exports = { apps };
