import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import { loadSync } from "@grpc/proto-loader";

export const sistema = "vacaciones-ceibo-t04";
const proto = loadSync(path.join(__dirname, "../proto/vacaciones.proto"), { defaults: true });
const paquete = grpc.loadPackageDefinition(proto).vacaciones as grpc.GrpcObject;
export const Saldos = paquete.Saldos as grpc.ServiceClientConstructor;

export interface Saldo {
  empleado: string;
  disponible: number;
}

export interface Datos {
  empleado: string;
  dias: number;
  solicitante: string;
}

export interface Registro extends Datos, Saldo {
  id: string;
}

export function coinciden(a: Datos, b: Datos) {
  return a.empleado === b.empleado && a.dias === b.dias && a.solicitante === b.solicitante;
}
