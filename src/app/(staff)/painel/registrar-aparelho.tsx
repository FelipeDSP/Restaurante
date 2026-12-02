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

    const registrar = () => {
      const token = lerTokenDoApp();
      if (!token || cancelado) return;
      // Falha aqui é silenciosa de propósito: o aviso na tela continua funcionando, e a próxima
      // abertura do app tenta de novo. Um toast de erro no meio do serviço não ajuda ninguém.
      void registrarTokenDoApp(token);
    };

    // O token costuma já estar ali quando a página carrega; o evento cobre a primeira abertura,
    // em que o nativo ainda está pedindo o token ao Firebase.
    registrar();
    window.addEventListener(EVENTO_TOKEN_APP, registrar);
    return () => {
      cancelado = true;
      window.removeEventListener(EVENTO_TOKEN_APP, registrar);
    };
  }, []);

  return null;
}
