package com.estudyou.uau.equipe;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;
import com.google.firebase.messaging.FirebaseMessaging;

/**
 * A tela do app: a WebView do Capacitor carregando o painel (ver capacitor.config.ts).
 *
 * O que esta classe acrescenta é só o que o navegador não dá:
 *
 * 1. Registro no FCM e entrega do token para a página. **De propósito sem a ponte do Capacitor**:
 *    `window.Capacitor` pode sumir depois que a pessoa navega para fora (o painel tem links que
 *    saem — "Meu site", a ajuda no WhatsApp), e o aviso é justamente o que não pode depender da
 *    parte frágil. Aqui o nativo só escreve no localStorage da página; quem manda ao servidor é a
 *    própria página, com o cookie de sessão dela.
 * 2. Tela acesa enquanto o app está aberto. O Safari não tem Wake Lock e o celular do garçom
 *    apagava no meio do serviço.
 * 3. Permissão de notificação, que no Android 13+ precisa ser pedida.
 */
public class MainActivity extends BridgeActivity {

    private static final String TAG = "uau-app";

    /** A mesma chave que a página lê em src/lib/avisos-aparelho.ts. */
    private static final String CHAVE_TOKEN = "uau-app:token-fcm";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        recuarDasBarrasDoSistema();

        // Serviço de restaurante: a pessoa olha a tela dezenas de vezes por noite, com as mãos
        // ocupadas. Desbloquear a cada vez é atrito que ninguém aceita no meio do movimento.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Avisos.criarCanal(this);
        pedirPermissaoDeAviso();
        registrarNoFcm();
        // Quase tudo do produto chega sozinho (a tela vem do site). Isto é só para quando a casca
        // nativa muda — e evita que cada pessoa tenha de baixar um arquivo à mão.
        Atualizacao.conferir(this);
    }

    /**
     * Afasta a WebView das barras do sistema.
     *
     * A partir do Android 15 o app desenha de ponta a ponta da tela, por baixo da barra de status
     * e da de navegação — e o Capacitor 9 **não** devolve esse espaço para a página: o
     * `CapacitorWebView` nem usa os insets que importa. O resultado é a barra de abas do painel
     * ficando atrás dos três botões virtuais do celular, intocável.
     *
     * O tratador do próprio Capacitor (`SystemBars`) fica desligado em `capacitor.config.ts`: ele
     * muda de estratégia conforme a versão da WebView do aparelho, e num celular de restaurante
     * previsível vale mais do que bonito. Aqui o recuo é o mesmo em qualquer celular.
     */
    private void recuarDasBarrasDoSistema() {
        View raiz = findViewById(android.R.id.content);
        // Sem isto, a faixa recuada mostraria o desenho do splash (é ele o fundo da janela no tema
        // de lançamento). Marrom da marca: a mesma cor de fundo da WebView, e escura o bastante
        // para os ícones claros da barra de status e dos três botões.
        raiz.setBackgroundColor(0xFF2B1A12);

        ViewCompat.setOnApplyWindowInsetsListener(raiz, (view, janela) -> {
            // Barras do sistema e recorte de tela juntos: há celular com os três botões embaixo e
            // furo da câmera em cima, e os dois precisam ser respeitados.
            Insets barras = janela.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            // Com o teclado aberto, ele é mais alto que a barra de navegação e toma o lugar dela.
            // Sem isto, o campo de senha do login ficaria atrás do teclado — e quem digita não vê
            // o que digitou.
            Insets teclado = janela.getInsets(WindowInsetsCompat.Type.ime());
            int embaixo = Math.max(barras.bottom, teclado.bottom);

            view.setPadding(barras.left, barras.top, barras.right, embaixo);
            return WindowInsetsCompat.CONSUMED;
        });
    }

    /** Android 13+ exige pedir POST_NOTIFICATIONS; antes disso já vinha concedida. */
    private void pedirPermissaoDeAviso() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        boolean concedida = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        if (!concedida) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
        }
    }

    private void registrarNoFcm() {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(tarefa -> {
                if (!tarefa.isSuccessful() || tarefa.getResult() == null) {
                    // Sem token hoje não é motivo para travar nada: o painel continua funcionando e
                    // o aviso toca enquanto a tela está aberta. Na próxima abertura tenta de novo.
                    Log.w(TAG, "FCM não devolveu token", tarefa.getException());
                    return;
                }
                // Registrar o sucesso, e não só a falha: sem esta linha não há como distinguir
                // "funcionou" de "nunca rodou" ao ler o log de um celular de verdade — que foi
                // exatamente onde eu fiquei preso.
                Log.i(TAG, "FCM devolveu token (" + tarefa.getResult().length() + " caracteres)");
                entregarTokenParaAPagina(tarefa.getResult());
            });
        } catch (Throwable erro) {
            Log.w(TAG, "não deu para pedir o token do FCM: " + erro, erro);
        }
    }

    /**
     * Escreve o token no localStorage da página. É `evaluateJavascript` da própria WebView, não a
     * ponte do Capacitor: funciona mesmo que a ponte não esteja injetada.
     */
    void entregarTokenParaAPagina(String token) {
        if (token == null || token.isEmpty()) {
            return;
        }
        runOnUiThread(() -> {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView == null) {
                Log.w(TAG, "WebView ainda não existe; o token vai na próxima abertura");
                return;
            }
            Log.i(TAG, "entregando o token para a página");
            // O token do FCM é alfanumérico com ':', '_' e '-'. Mesmo assim vai como literal
            // escapado: nada vindo de fora é concatenado cru em JavaScript.
            String seguro = token.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "");
            String js =
                "(function(){try{"
                    + "localStorage.setItem('" + CHAVE_TOKEN + "','" + seguro + "');"
                    // Avisa a página que o token chegou, para ela registrar sem esperar um recarregamento.
                    + "window.dispatchEvent(new Event('uau-app:token'));"
                    + "}catch(e){}})();";
            webView.evaluateJavascript(js, null);
        });
    }

    /**
     * Tocar no aviso abre a tela do pedido/mesa, não a página inicial. O endereço vem do campo
     * `url` que o servidor manda (src/lib/avisos-fcm.ts) e é conferido aqui antes de abrir.
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        abrirCaminhoDoAviso(intent);
    }

    // `public`, e não `protected`: o BridgeActivity do Capacitor declara este método como público,
    // e Java não deixa reduzir a visibilidade ao sobrescrever.
    @Override
    public void onResume() {
        super.onResume();
        abrirCaminhoDoAviso(getIntent());
    }

    private void abrirCaminhoDoAviso(Intent intent) {
        if (intent == null) {
            return;
        }
        String caminho = intent.getStringExtra(Avisos.EXTRA_CAMINHO);
        if (caminho == null || caminho.isEmpty()) {
            return;
        }
        // Consome, para não reabrir a mesma tela a cada volta ao app.
        intent.removeExtra(Avisos.EXTRA_CAMINHO);
        if (!Avisos.caminhoInterno(caminho)) {
            Log.w(TAG, "aviso com endereço de fora, ignorado");
            return;
        }
        runOnUiThread(() -> {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.loadUrl(Avisos.SITE + caminho);
            }
        });
    }
}
