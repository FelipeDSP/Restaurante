"use client";

import { Bell, Share, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { type EstadoPush, estadoDoAparelho, ligarAvisos } from "@/lib/avisos-aparelho";

// Quem é chamado pelo celular (garçom, delivery) e está com os avisos desligados não descobre
// isso: descobre que o chamado não chegou. Este aviso mora no topo do painel, onde ele já está,
// em vez de dentro de "Meu perfil > Notificações", que ninguém abre.
//
// Fica quieto quando não há nada a fazer: avisos já ligados, navegador sem suporte, iPhone antigo
// demais (nesses o aviso só repetiria todo dia uma impossibilidade). E só aparece para quem o
// servidor avisa de verdade — quem não tem `garcom_app` nem `delivery` não recebe push nenhum.

const CHAVE_FECHADO = "aviso-celular:fechado";

// O "fechar" é lembrado junto com o estado que o causou: quem fechou o pedido de instalar no
// iPhone e depois instalou volta a ser cobrado de ligar, que é outro passo.
function lerFechado(): string | null {
  try {
    return sessionStorage.getItem(CHAVE_FECHADO);
  } catch {
    return null;
  }
}

function gravarFechado(estado: string) {
  try {
    sessionStorage.setItem(CHAVE_FECHADO, estado);
  } catch {
    // armazenamento bloqueado: só não lembra, e o aviso volta na próxima tela
  }
}

export function AvisoCelular({ chavePublica }: { chavePublica: string | null }) {
  // O servidor não sabe o aparelho: desenha "carregando" (nada) e o cliente lê o de verdade.
  const doAparelho = useSyncExternalStore(
    () => () => {},
    estadoDoAparelho,
    () => "carregando" as EstadoPush,
  );
  const [mudado, setMudado] = useState<EstadoPush | null>(null);
  const [fechado, setFechado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const estado = mudado ?? doAparelho;

  if (!chavePublica) return null;
  if (estado === "carregando" || estado === "ligado" || estado === "sem-suporte" || estado === "iphone-antigo") return null;
  if (fechado || lerFechado() === estado) return null;

  async function ligar() {
    setOcupado(true);
    const { estado: novo, erro } = await ligarAvisos(chavePublica!);
    setMudado(novo);
    if (erro) toast.error(erro);
    else if (novo === "ligado") toast.success("Pronto. Mandamos um aviso de teste agora.", { duration: 8000 });
    setOcupado(false);
  }

  function fechar() {
    gravarFechado(estado);
    setFechado(true);
  }

  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950 print:hidden"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        {estado === "desligado" ? (
          <>
            <span>Este aparelho não vai te avisar com o app fechado.</span>
            <button
              type="button"
              disabled={ocupado}
              onClick={ligar}
              className="inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4 disabled:opacity-60"
            >
              <Bell className="size-4" aria-hidden />
              {ocupado ? "Ligando..." : "Ligar os avisos"}
            </button>
          </>
        ) : null}

        {/* iPhone a partir do iOS 16.4: recebe, mas só depois de ir para a tela de início. Os três
            toques vão escritos aqui porque não há botão que faça isso pela pessoa. */}
        {estado === "instalar-no-iphone" ? (
          <span className="flex flex-wrap items-center gap-x-1.5">
            Para ser avisado neste iPhone, toque em
            <Share className="size-4 shrink-0" aria-hidden />
            <strong>Compartilhar</strong> e em <strong>Adicionar à Tela de Início</strong>. Depois abra o app por lá.
          </span>
        ) : null}

        {estado === "bloqueado" ? (
          <span>
            Os avisos estão bloqueados para este site neste aparelho. Libere nas configurações do navegador e volte.
          </span>
        ) : null}
      </div>

      <button
        type="button"
        onClick={fechar}
        aria-label="Fechar aviso"
        className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-amber-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
