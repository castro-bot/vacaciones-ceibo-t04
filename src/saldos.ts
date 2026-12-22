import { randomUUID } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import express from "express";
import * as grpc from "@grpc/grpc-js";
import { coinciden, Datos, Registro, Saldo, Saldos, sistema } from "./contrato";

const saldos = new Map<string, number>([
  ["EMP-001", 22], ["EMP-002", 15], ["EMP-003", 0], ["EMP-004", 18],
  ["EMP-005", 4], ["EMP-006", 12], ["EMP-007", 25], ["EMP-008", 9]
]);
const registros = new Map<string, Registro>();
const retardo = Number(process.env.RETARDO_MS ?? 0);

const consultar: grpc.handleUnaryCall<{ empleado: string }, Saldo> = (call, responder) => {
  const { empleado } = call.request;
  const disponible = saldos.get(empleado);
  if (disponible === undefined) {
    return responder({ code: grpc.status.NOT_FOUND, details: "Empleado inexistente" });
  }
  responder(null, { empleado, disponible });
};

type Peticion = Datos & { clave: string };
type Resultado = Registro & { repetida: boolean };

const descontar: grpc.handleUnaryCall<Peticion, Resultado> = async (call, responder) => {
  const { clave, empleado, dias, solicitante } = call.request;
  if (!clave || !empleado.trim() || !solicitante.trim() || dias <= 0) {
    return responder({ code: grpc.status.INVALID_ARGUMENT, details: "Solicitud incompleta o días inválidos" });
  }
  if (retardo > 0) await esperar(retardo);

  const anterior = registros.get(clave);
  if (anterior) {
    if (!coinciden(anterior, call.request)) {
      return responder({ code: grpc.status.ALREADY_EXISTS, details: "Clave registrada con otros datos" });
    }
    return responder(null, { ...anterior, repetida: true });
  }

  const saldo = saldos.get(empleado);
  if (saldo === undefined) {
    return responder({ code: grpc.status.NOT_FOUND, details: "Empleado inexistente" });
  }
  if (saldo < dias) {
    return responder({ code: grpc.status.FAILED_PRECONDITION, details: "Días disponibles insuficientes" });
  }
  const disponible = saldo - dias;
  const registro = { id: randomUUID(), empleado, dias, solicitante, disponible };
  saldos.set(empleado, disponible);
  registros.set(clave, registro);
  responder(null, { ...registro, repetida: false });
};

const servidor = new grpc.Server();
servidor.addService(Saldos.service, { Consultar: consultar, Descontar: descontar });
servidor.bindAsync("0.0.0.0:50051", grpc.ServerCredentials.createInsecure(), (error) => {
  if (error) throw error;
  const app = express();
  app.get("/health", (_, res) => {
    res.json({ status: "ok", servicio: "saldos", sistema });
  });
  app.listen(3001, () => console.log("Saldos gRPC 50051, health 3001"));
});
