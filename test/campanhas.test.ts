import { describe, expect, it } from "vitest";
import { selecionarCampanhas } from "../src/core/campanhas.js";
import type { Oferta } from "../src/core/types.js";

const xfer = (over: Partial<Extract<Oferta, { tipo: "transferencia" }>> = {}): Oferta => ({
  tipo: "transferencia",
  id: "AZLSkuTransfer",
  parceiro: "Azul Fidelidade",
  programa: "azul",
  url: "https://www.livelo.com.br/livelo-para-parceiros/azul",
  tiers: [{ pct: 80, condicao: "Clube Livelo" }, { pct: 100, condicao: "Clube Azul 12 a 35 meses" }],
  meuBonusPct: 100,
  janela: { fim: new Date("2026-10-20T23:59:00-03:00") },
  exigeOptIn: true,
  regras: "",
  incerta: false,
  ...over,
});

const agora = new Date("2026-10-04T12:00:00Z");

describe("campanhas publicadas para o passagens-alertas", () => {
  it("publica o bônus já resolvido para o perfil, não a faixa genérica", () => {
    expect(selecionarCampanhas([xfer()], agora)).toEqual([
      { programa: "azul", bonusPct: 100, fim: new Date("2026-10-20T23:59:00-03:00").toISOString() },
    ]);
  });

  it("não publica campanha cujo bônus não deu para identificar", () => {
    expect(selecionarCampanhas([xfer({ meuBonusPct: undefined, incerta: true })], agora)).toEqual([]);
  });

  it("não publica campanha vencida — do outro lado ela viraria resgate barato que não existe", () => {
    const vencida = xfer({ janela: { fim: new Date("2026-09-30T23:59:00-03:00") } });

    expect(selecionarCampanhas([vencida], agora)).toEqual([]);
  });

  it("fica com o maior bônus quando há duas campanhas do mesmo programa", () => {
    const campanhas = selecionarCampanhas([xfer({ meuBonusPct: 80 }), xfer({ meuBonusPct: 110 })], agora);

    expect(campanhas).toHaveLength(1);
    expect(campanhas[0]?.bonusPct).toBe(110);
  });

  it("ignora parceiro que não casa com nenhum programa conhecido", () => {
    expect(selecionarCampanhas([xfer({ programa: undefined })], agora)).toEqual([]);
  });

  it("ignora ofertas que não são de transferência", () => {
    const blog: Oferta = {
      tipo: "blog",
      id: "post-1",
      titulo: "Livelo com 100% de bônus",
      url: "https://exemplo.com",
      fonte: "Blog",
      motivos: ["bônus"],
    };

    expect(selecionarCampanhas([blog], agora)).toEqual([]);
  });
});
