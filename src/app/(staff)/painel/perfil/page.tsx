import type { Metadata } from "next";
import { headers } from "next/headers";

import { MeuPerfil } from "@/components/staff/meu-perfil";
import { ehAppNativo } from "@/lib/app-nativo";
import { chavePublicaAvisos } from "@/lib/avisos-equipe";
import { exigirAcesso } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Meu perfil" };

export default async function PerfilPage() {
  const acesso = await exigirAcesso("painel");
  // Dentro do app nativo, o aviso vem pelo FCM e quem liga é o próprio app: esconder o liga/desliga
  // do navegador evita o mesmo celular ficar inscrito nos dois caminhos e vibrar duas vezes.
  const noApp = ehAppNativo((await headers()).get("user-agent"));
  return (
    <main className="flex flex-col gap-6 p-4 md:p-6">
      <MeuPerfil
        usuarioId={acesso.usuario.id}
        nome={acesso.nome}
        telefone={acesso.telefone}
        foto={acesso.foto}
        email={acesso.usuario.email}
        funcao={acesso.funcao}
        som={acesso.usuario.som}
        avisos={acesso.usuario.avisos}
        chaveAvisos={noApp ? null : chavePublicaAvisos()}
      />
    </main>
  );
}
