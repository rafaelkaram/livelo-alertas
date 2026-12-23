import type { Avaliacao } from "../core/types.js";

const API = "https://api.telegram.org";
/** O Telegram corta mensagens acima de 4096 caracteres. */
const LIMITE = 4000;

const TENTATIVAS = 3;
const ESPERA_MAXIMA_MS = 30_000;

export class ErroTelegram extends Error {
  constructor(
    readonly status: number,
    corpo: string,
  ) {
    super(`Telegram respondeu ${status}: ${corpo}`);
    this.name = "ErroTelegram";
  }
}

const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function esperaPedida(corpo: string): number | undefined {
  try {
    const segundos = (JSON.parse(corpo) as { parameters?: { retry_after?: number } }).parameters?.retry_after;
    return segundos === undefined ? undefined : segundos * 1000;
  } catch {
    return undefined;
  }
}

const escapar = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const link = (texto: string, url: string): string => `<a href="${escapar(url)}">${escapar(texto)}</a>`;

export function credenciais(): { token: string; chatId: string } | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  return token && chatId ? { token, chatId } : null;
}

async function enviarPedaco(cred: { token: string; chatId: string }, texto: string, esperar: typeof dormir): Promise<void> {
  for (let tentativa = 1; ; tentativa++) {
    let erro: Error;
    let espera = 1000 * 2 ** (tentativa - 1);

    try {
      const res = await fetch(`${API}/bot${cred.token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: cred.chatId,
          text: texto,
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return;

      const corpo = await res.text();
      erro = new ErroTelegram(res.status, corpo);
      espera = esperaPedida(corpo) ?? espera;
    } catch (causa) {
      erro = causa instanceof Error ? causa : new Error(String(causa));
    }

    const momentanea = !(erro instanceof ErroTelegram) || erro.status === 429 || erro.status >= 500;
    if (!momentanea || tentativa >= TENTATIVAS || espera > ESPERA_MAXIMA_MS) throw erro;
    await esperar(espera);
  }
}

export async function enviar(texto: string, esperar = dormir): Promise<void> {
  const cred = credenciais();
  if (!cred) throw new Error("TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID não configurados");

  for (const pedaco of fatiar(texto)) {
    await enviarPedaco(cred, pedaco, esperar);
  }
}

/** Quebra em blocos respeitando as linhas em branco entre ofertas. */
export function fatiar(texto: string, limite = LIMITE): string[] {
  if (texto.length <= limite) return [texto];

  const pedacos: string[] = [];
  let atual = "";

  for (const bloco of texto.split("\n\n")) {
    if (atual && `${atual}\n\n${bloco}`.length > limite) {
      pedacos.push(atual);
      atual = bloco;
    } else {
      atual = atual ? `${atual}\n\n${bloco}` : bloco;
    }
  }

  if (atual) pedacos.push(atual);
  return pedacos;
}

const ICONE = { transferencia: "✈️", parceiro: "🛒", blog: "📰" } as const;

export function formatarOferta(a: Avaliacao): string {
  const { oferta } = a;

  if (oferta.tipo === "blog") {
    return [
      `${ICONE.blog} <b>${escapar(oferta.titulo)}</b>`,
      `${escapar(oferta.fonte)} · ${link("ler", oferta.url)}`,
    ].join("\n");
  }

  const titulo =
    oferta.tipo === "transferencia"
      ? `${ICONE.transferencia} <b>${escapar(oferta.parceiro)}</b> — transferência bonificada`
      : `${ICONE.parceiro} <b>${escapar(oferta.parceiro)}</b>`;

  const links = [link("ver na Livelo", oferta.url)];
  if (oferta.tipo === "transferencia" && oferta.linkOptIn) links.unshift(link("cadastrar na campanha", oferta.linkOptIn));

  return [titulo, ...a.destaques.map((d) => escapar(d)), `→ ${links.join(" · ")}`].join("\n");
}

export function montarMensagem(avaliacoes: Avaliacao[], cabecalho: string): string {
  return [`<b>${escapar(cabecalho)}</b>`, ...avaliacoes.map(formatarOferta)].join("\n\n");
}

/** Um scraper quebrado em silêncio é pior do que não ter alerta nenhum. */
export async function avisarQuebra(erros: readonly Error[]): Promise<void> {
  if (erros.length === 0 || !credenciais()) return;

  await enviar(
    [`⚠️ <b>Alerta Livelo com problema</b>`, ...erros.map((e) => escapar(`• ${e.message}`))].join("\n"),
  );
}
