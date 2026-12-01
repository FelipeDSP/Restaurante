import { Landing } from "./_landing/landing";

// A landing mostra preço, e preço depende da data (a promoção acaba sozinha em
// `PROMOCAO.terminaEm`). Hoje a página é montada a cada visita, porque o `metadataBase` do layout
// lê o `SITE_URL` em tempo de execução — mas isso é consequência de outra decisão, que alguém
// pode reverter sem perceber a ligação. Foi o que aconteceu em 01/12: a página era prerenderizada,
// a data tinha sido lida no build de novembro e a Black Friday continuou em cartaz depois de
// acabar. Com `revalidate`, se a landing voltar a ser estática o preço fica errado por cinco
// minutos, não por um ano (o padrão do Next é `false`, que é cache para sempre).
export const revalidate = 300;

// Landing page do produto (marca uau foods), portada da versão feita no Bitrix em 29/10.
export default function Inicio() {
  return <Landing />;
}
