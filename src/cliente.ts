import * as grpc from "@grpc/grpc-js";
import { setTimeout as esperar } from "node:timers/promises";
import { Saldos } from "./contrato";

const cliente = new Saldos(process.env.SALDOS_GRPC ?? "127.0.0.1:50051", grpc.credentials.createInsecure(), {
  "grpc.enable_retries": 0
});

export async function llamar<T>(metodo: "Consultar" | "Descontar", datos: object): Promise<T> {
  for (let intento = 1; ; intento++) {
    try {
      return await new Promise<T>((resolve, reject) => {
        cliente[metodo](datos, { deadline: Date.now() + 2000 }, (error: grpc.ServiceError | null, valor: T) => {
          if (error) reject(error);
          else resolve(valor);
        });
      });
    } catch (error) {
      const { code } = error as grpc.ServiceError;
      if (intento === 3 || (code !== grpc.status.UNAVAILABLE && code !== grpc.status.DEADLINE_EXCEEDED)) {
        throw error;
      }
      const pausa = 200 * 2 ** (intento - 1);
      console.warn(metodo, grpc.status[code], "reintento en", pausa, "ms");
      await esperar(pausa);
    }
  }
}
