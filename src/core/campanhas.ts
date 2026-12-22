import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { estaVigente } from "./datas.js";
import type { Oferta } from "./types.js";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const ARQUIVO = join(RAIZ, "state/campanhas.json");

export type CampanhaPublicada = {
  programa: string;
  bonusPct: number;
  fim?: string;
};

/**
 * As campanhas de transferência vigentes, no formato que o passagens-alertas consome.
 *
 * Os dois projetos conversam por **dado**, não por código: lá nada é importado daqui, só
 * este JSON é lido. Mudar o formato quebra o outro repositório em silêncio, então o
 * contrato é estreito de propósito — programa, bônus e fim, nada mais.
 *
 * Só entra campanha com o bônus já resolvido para o perfil configurado: publicar a faixa
 * genérica faria a conta do resgate lá do outro lado usar um bônus que você não tem.
 */
export function selecionarCampanhas(ofertas: readonly Oferta[], agora = new Date()): CampanhaPublicada[] {
  const porPrograma = new Map<string, CampanhaPublicada>();

  for (const o of ofertas) {
    if (o.tipo !== "transferencia") continue;
    if (!o.programa || o.meuBonusPct === undefined) continue;
    if (!estaVigente(o.janela, agora)) continue;

    // Duas campanhas para o mesmo programa: fica a de maior bônus.
    const atual = porPrograma.get(o.programa);
    if (atual && atual.bonusPct >= o.meuBonusPct) continue;

    porPrograma.set(o.programa, {
      programa: o.programa,
      bonusPct: o.meuBonusPct,
      fim: o.janela.fim?.toISOString(),
    });
  }

  return [...porPrograma.values()].sort((a, b) => b.bonusPct - a.bonusPct);
}

export async function publicarCampanhas(ofertas: readonly Oferta[], agora = new Date()): Promise<void> {
  const conteudo = {
    atualizadoEm: agora.toISOString(),
    campanhas: selecionarCampanhas(ofertas, agora),
  };

  await mkdir(dirname(ARQUIVO), { recursive: true });
  await writeFile(ARQUIVO, `${JSON.stringify(conteudo, null, 2)}\n`);
}
