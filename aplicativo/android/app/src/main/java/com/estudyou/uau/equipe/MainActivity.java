package com.estudyou.uau.equipe;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;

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

        // Serviço de restaurante: a pessoa olha a tela dezenas de vezes por noite, com as mãos
        // ocupadas. Desbloquear a cada vez é atrito que ninguém aceita no meio do movimento.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Avisos.criarCanal(this);
        pedirPermissaoDeAviso();
        registrarNoFcm();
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
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(tarefa -> {
            if (!tarefa.isSuccessful() || tarefa.getResult() == null) {
                // Sem token hoje não é motivo para travar nada: o painel continua funcionando e o
                // aviso toca enquanto a tela está aberta. Na próxima abertura tenta de novo.
                Log.w(TAG, "FCM não devolveu token", tarefa.getException());
                return;
            }
            entregarTokenParaAPagina(tarefa.getResult());
        });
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
