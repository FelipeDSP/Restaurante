"use client";

import { useEffect } from "react";

import { EVENTO_TOKEN_APP, lerTokenDoApp, registrarTokenDoApp } from "@/lib/avisos-aparelho";

// Dentro do app nativo: pega o token do FCM que o lado nativo deixou e o registra no servidor,
// ligado à pessoa que está logada aqui.
//
// Não desenha nada. Só existe porque o registro precisa acontecer **com a sessão da página** — é
// o cookie dela que diz de quem é o aparelho. O nativo não tem como saber isso: ele só sabe o
// token, e quem está logado pode mudar (troca de turno, celular emprestado).
//
// Fica no layout do painel, e não numa tela, porque o garçom pode abrir o app direto nas Mesas e
// nunca passar pelo Início.
export function RegistrarAparelho() {
  useEffect(() => {
    let cancelado = false;

    // O Capacitor repassa o console da página para o log do Android (tag `Capacitor/Console`),
    // então estas linhas são lidas com o celular no cabo — inclusive em build de release, onde a
    // depuração da WebView não existe. Só aparecem dentro do app: fora dele este componente nem
    // é montado. Foi a falta disto que fez o registro falhar em silêncio por uma tarde.
    const diga = (texto: string) => console.info("[uau-app] " + texto);
    diga("registro do aparelho: componente montado");

    const registrar = async () => {
      const token = lerTokenDoApp();
      if (cancelado) return;
      if (!token) {
        diga("registro do aparelho: o lado nativo ainda não entregou o token");
        return;
      }
      // Falha aqui é silenciosa para quem usa: o aviso na tela continua funcionando e a próxima
      // abertura tenta de novo. Um toast de erro no meio do serviço não ajuda ninguém — mas o log
      // precisa dizer o que houve.
      const r = await registrarTokenDoApp(token);
      if (cancelado) return;
      diga(
        r.ok
          ? "registro do aparelho: OK (" + r.status + ")"
          : "registro do aparelho: FALHOU status=" + r.status + " " + (r.erro ?? ""),
      );
    };

    // O token costuma já estar ali quando a página carrega; o evento cobre a primeira abertura,
    // em que o nativo ainda está pedindo o token ao Firebase.
    const aoAvisar = () => void registrar();
    aoAvisar();
    window.addEventListener(EVENTO_TOKEN_APP, aoAvisar);
    return () => {
      cancelado = true;
      window.removeEventListener(EVENTO_TOKEN_APP, aoAvisar);
    };
  }, []);

  return null;
}
