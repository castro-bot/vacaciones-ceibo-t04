import { randomUUID } from "node:crypto";
import path from "node:path";
import { Worker } from "node:worker_threads";
import express, { ErrorRequestHandler, Response } from "express";
import { status } from "@grpc/grpc-js";
import { coinciden, Datos, Registro, Saldo, sistema } from "./contrato";
import { llamar } from "./cliente";

const app = express();
app.use(express.json());
const aceptadas = new Map<string, Registro>();
const pendientes = new Set<string>();

function fallo(res: Response, codigo: number, error: string, motivo: string) {
  res.status(codigo).json({ error, motivo });
}

app.get("/health", (_, res) => {
  res.json({ status: "ok", servicio: "solicitudes", sistema });
});

app.get("/empleados/:id", async (req, res) => {
  res.json(await llamar<Saldo>("Consultar", { empleado: req.params.id }));
});

app.post("/vacaciones", async (req, res) => {
  const { empleado, dias, solicitante } = req.body ?? {};
  if (typeof empleado !== "string" || !empleado.trim() ||
      typeof solicitante !== "string" || !solicitante.trim() ||
      !Number.isInteger(dias) || dias <= 0) {
    return fallo(res, 400, "DATOS_INVALIDOS", "Indica empleado, solicitante y días enteros positivos");
  }

  const datos: Datos = { empleado, dias, solicitante };
  const clave = req.get("Idempotency-Key")?.trim() || randomUUID();
  const previa = aceptadas.get(clave);
  if (previa) {
    if (!coinciden(previa, datos)) {
      return fallo(res, 422, "CLAVE_REUTILIZADA", "La clave ya identifica otra solicitud");
    }
    res.set("Idempotent-Replayed", "true").status(201).json(previa);
    return;
  }
  if (pendientes.has(clave)) {
    return fallo(res, 409, "CLAVE_EN_CURSO", "La solicitud todavía se está procesando");
  }
  if (dias > 15) {
    return fallo(res, 422, "REGLA_NEGOCIO", "Se permiten hasta 15 días por solicitud");
  }

  pendientes.add(clave);
  try {
    const { repetida, ...registro } = await llamar<Registro & { repetida: boolean }>(
      "Descontar", { ...datos, clave }
    );
    aceptadas.set(clave, registro);
    if (repetida) res.set("Idempotent-Replayed", "true");
    res.status(201).json(registro);
  } finally {
    pendientes.delete(clave);
  }
});

app.get("/reporte", async (req, res) => {
  const valor = req.query.n ?? "100000000";
  const n = Number(valor);
  if (typeof valor !== "string" || !/^\d+$/.test(valor) || !Number.isSafeInteger(n) || n < 1) {
    return fallo(res, 400, "DATOS_INVALIDOS", "n debe ser un entero positivo");
  }
  const inicio = performance.now();
  const resultado = await new Promise<object>((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, "reporte.js"), { workerData: { sistema, n } });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (codigo) => {
      if (codigo !== 0) reject(new Error("El worker terminó inesperadamente"));
    });
  });
  res.json({ ...resultado, duracionMs: Math.round(performance.now() - inicio) });
});

const codigos: Record<number, number> = {
  [status.NOT_FOUND]: 404,
  [status.FAILED_PRECONDITION]: 409,
  [status.ALREADY_EXISTS]: 422,
  [status.UNAVAILABLE]: 503,
  [status.DEADLINE_EXCEEDED]: 504
};

const manejarError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err.type === "entity.parse.failed" || err.code === status.INVALID_ARGUMENT) {
    return fallo(res, 400, "DATOS_INVALIDOS", "Revisa el cuerpo de la solicitud");
  }
  if (codigos[err.code]) {
    return fallo(res, codigos[err.code], status[err.code], err.details);
  }
  fallo(res, 500, "ERROR_INTERNO", "No se pudo procesar la solicitud");
};
app.use(manejarError);
app.listen(3000, () => console.log("Solicitudes REST 3000"));
