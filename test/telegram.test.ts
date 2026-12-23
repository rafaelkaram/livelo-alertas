import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enviar } from "../src/notify/telegram.js";

const resposta = (status: number, corpo: unknown = {}) => new Response(JSON.stringify(corpo), { status });

describe("enviar", () => {
  const buscar = vi.fn<typeof fetch>();
  const esperar = vi.fn(async (_ms: number) => {});

  beforeEach(() => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "teste");
    vi.stubEnv("TELEGRAM_CHAT_ID", "1");
    vi.stubGlobal("fetch", buscar);
    buscar.mockReset();
    esperar.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("tenta de novo depois de falha de rede e de erro do servidor", async () => {
    buscar.mockRejectedValueOnce(new Error("fetch failed")).mockResolvedValueOnce(resposta(502)).mockResolvedValueOnce(resposta(200));
    await enviar("oi", esperar);
    expect(buscar).toHaveBeenCalledTimes(3);
  });

  it("espera o tempo que o Telegram pede no limite de envios", async () => {
    buscar.mockResolvedValueOnce(resposta(429, { parameters: { retry_after: 7 } })).mockResolvedValueOnce(resposta(200));
    await enviar("oi", esperar);
    expect(esperar).toHaveBeenCalledWith(7000);
  });

  it("não repete quando o Telegram recusa a mensagem", async () => {
    buscar.mockResolvedValue(resposta(400, { description: "can't parse entities" }));
    await expect(enviar("oi", esperar)).rejects.toMatchObject({ status: 400 });
    expect(buscar).toHaveBeenCalledOnce();
  });

  it("desiste depois de três tentativas e informa o motivo", async () => {
    buscar.mockRejectedValue(new Error("fetch failed"));
    await expect(enviar("oi", esperar)).rejects.toThrow("fetch failed");
    expect(buscar).toHaveBeenCalledTimes(3);
  });
});
