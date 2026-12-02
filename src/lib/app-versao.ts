import "server-only";

// Qual é a versão mais nova do app da equipe, e onde baixá-la.
//
// O APK fica num Release do GitHub (o repositório é público, então o arquivo é baixável sem
// autenticação) e o site é a fachada: o app só conhece `uau.estudyou.com`. Se um dia o armazém
// mudar — para o volume da VPS, como o app de impressão, ou para a Play Store —, muda só aqui, e
// nenhum celular instalado precisa saber.
//
// Por que não o volume da VPS desde já: publicar lá da CI exigiria uma chave SSH nos segredos do
// repositório. Mais uma credencial para guardar, para um arquivo que é público de qualquer jeito.

const RELEASE = "https://github.com/FelipeDSP/Restaurante/releases/latest/download";

export const URL_APK = `${RELEASE}/uau-equipe.apk`;

export type VersaoDoApp = {
  // O mesmo `versionCode` do APK (o número da execução da CI). É por ele que o app decide se o
  // que está no site é mais novo do que o que está instalado.
  versionCode: number;
  versionName: string;
  url: string;
};

// O Release é consultado no servidor, não no celular: assim o app não depende do GitHub estar no
// ar nem gasta a cota de requisições de lá por aparelho.
export async function versaoMaisNova(): Promise<VersaoDoApp | null> {
  try {
    const resposta = await fetch(`${RELEASE}/versao.json`, {
      redirect: "follow",
      // Uma consulta a cada 10 min para todo mundo. Versão nova de app não é urgente — o que é
      // urgente (o aviso de chamado) não passa por aqui.
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(8000),
    });
    if (!resposta.ok) return null;
    const dados = (await resposta.json()) as Partial<VersaoDoApp>;
    if (typeof dados.versionCode !== "number" || !Number.isInteger(dados.versionCode)) return null;
    return {
      versionCode: dados.versionCode,
      versionName: typeof dados.versionName === "string" ? dados.versionName : String(dados.versionCode),
      url: URL_APK,
    };
  } catch {
    // Sem versão conhecida, o app simplesmente não oferece atualização. Nunca é motivo para
    // atrapalhar quem está trabalhando.
    return null;
  }
}
