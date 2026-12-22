import { parentPort, workerData } from "node:worker_threads";

function crearAleatorio(nombreSistema: string): () => number {
  let s = 2166136261;
  for (const c of nombreSistema) {
    s ^= c.codePointAt(0)!;
    s = Math.imul(s, 16777619);
  }
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const { sistema, n } = workerData as { sistema: string; n: number };
const r = crearAleatorio(sistema);
const tramos = ["1-5", "6-10", "11-20", "21-30"].map(tramo => ({
  tramo, empleados: 0, dias: 0, provision: 0
}));

let dias = 0;
let provision = 0;
for (let i = 0; i < n; i++) {
  const anios = 1 + Math.floor(r() * 30);
  const sueldo = 46000 + Math.floor(r() * 300000);
  const diasVacaciones = 15 + Math.min(15, Math.max(0, anios - 5));
  const centavos = Math.round(sueldo * diasVacaciones / 30);
  const grupo = tramos[anios <= 5 ? 0 : anios <= 10 ? 1 : anios <= 20 ? 2 : 3];
  grupo.empleados++;
  grupo.dias += diasVacaciones;
  grupo.provision += centavos;
  dias += diasVacaciones;
  provision += centavos;
}

for (const grupo of tramos) grupo.provision /= 100;
parentPort?.postMessage({ registros: n, dias, provision: provision / 100, tramos });
