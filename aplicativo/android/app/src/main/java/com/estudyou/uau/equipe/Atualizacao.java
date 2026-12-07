package com.estudyou.uau.equipe;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * "Tem versão nova? Quer atualizar?"
 *
 * O app é uma casca em volta do site, então quase tudo que muda no produto chega sozinho ao abrir.
 * Isto aqui é só para quando a **casca** muda — som do aviso, canal de notificação, recuo das
 * barras —, que é raro, mas sem isto obrigaria cada pessoa a baixar um arquivo do GitHub à mão.
 *
 * O caminho inteiro depende de uma coisa só: o APK novo ser assinado com a **mesma chave** do
 * instalado. É o Android que exige, e é por isso que a chave do projeto existe.
 */
final class Atualizacao {

    private Atualizacao() {}

    private static final String TAG = "uau-app";
    private static final String PREFS = "uau-app";
    private static final String ADIADA = "atualizacao-adiada";
    private static final String BAIXANDO = "atualizacao-baixando";

    /** Consultado no nosso site, não no GitHub: o app só conhece um endereço. */
    private static final String ENDERECO_VERSAO = Avisos.SITE + "/api/app/versao";

    static void conferir(Activity atividade) {
        new Thread(() -> {
            try {
                JSONObject versao = buscar();
                if (versao == null) {
                    return;
                }
                int disponivel = versao.optInt("versionCode", 0);
                int instalada = atividade
                    .getPackageManager()
                    .getPackageInfo(atividade.getPackageName(), 0)
                    .versionCode;

                if (disponivel <= instalada) {
                    return;
                }
                // Quem disse "agora não" não é perguntado de novo pela mesma versão. Insistir a
                // cada abertura faria a pessoa aprender a tocar em "agora não" sem ler.
                SharedPreferences prefs = atividade.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                if (prefs.getInt(ADIADA, 0) == disponivel) {
                    return;
                }
                String nome = versao.optString("versionName", String.valueOf(disponivel));
                String url = versao.optString("url", "");
                if (url.isEmpty()) {
                    return;
                }
                atividade.runOnUiThread(() -> perguntar(atividade, disponivel, nome, url));
            } catch (Throwable erro) {
                // `Throwable`, não `Exception`: foi isto que deixou um `NoSuchMethodError` derrubar
                // o app inteiro num Galaxy S9. Erro de API que não existe no Android do aparelho é
                // `Error`, não `Exception`, e passava direto pelo catch antigo — numa thread, isso
                // mata o processo.
                //
                // A atualização é conveniência; o app é o trabalho da pessoa. Nada daqui pode
                // atrapalhar quem está no meio do serviço: falhou, tenta na próxima abertura.
                Log.w(TAG, "não deu para conferir a versão: " + erro, erro);
            }
        }).start();
    }

    private static JSONObject buscar() throws Exception {
        HttpURLConnection conexao = (HttpURLConnection) new URL(ENDERECO_VERSAO).openConnection();
        conexao.setConnectTimeout(8000);
        conexao.setReadTimeout(8000);
        try {
            // 204 = "não sei dizer agora" (o site não alcançou o armazém). Nada a fazer.
            if (conexao.getResponseCode() != 200) {
                return null;
            }
            try (InputStream entrada = conexao.getInputStream()) {
                return new JSONObject(lerTudo(entrada));
            }
        } finally {
            conexao.disconnect();
        }
    }

    /**
     * Lê o corpo da resposta no braço.
     *
     * `InputStream.readAllBytes()` seria uma linha — mas só existe a partir do **Android 13**, e o
     * `minSdk` deste app é 26. O compilador aceita e o celular derruba o app na hora de rodar, que
     * foi exatamente o que aconteceu num Galaxy S9 com Android 10.
     */
    private static String lerTudo(InputStream entrada) throws Exception {
        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        byte[] pedaco = new byte[4096];
        int lidos;
        // Resposta de versão é minúscula; o teto evita que uma resposta errada encha a memória.
        while ((lidos = entrada.read(pedaco)) != -1 && saida.size() < 64 * 1024) {
            saida.write(pedaco, 0, lidos);
        }
        return saida.toString("UTF-8");
    }

    private static void perguntar(Activity atividade, int codigo, String nome, String url) {
        if (atividade.isFinishing()) {
            return;
        }
        new AlertDialog.Builder(atividade)
            .setTitle("Nova versão disponível")
            .setMessage(
                "A versão " + nome + " do app está pronta.\n\n"
                    + "Baixar agora? O celular vai pedir para confirmar a instalação, e o app abre de novo em seguida."
            )
            .setPositiveButton("Atualizar", (d, b) -> baixar(atividade, nome, url))
            .setNegativeButton("Agora não", (d, b) -> {
                atividade
                    .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putInt(ADIADA, codigo)
                    .apply();
            })
            .setCancelable(true)
            .show();
    }

    private static void baixar(Activity atividade, String nome, String url) {
        DownloadManager gerente = atividade.getSystemService(DownloadManager.class);
        if (gerente == null) {
            return;
        }
        // O download roda fora do app, com aviso próprio na barra: a pessoa pode guardar o celular
        // e voltar a trabalhar enquanto baixa.
        DownloadManager.Request pedido = new DownloadManager.Request(Uri.parse(url))
            .setTitle("uau foods")
            .setDescription("Baixando a versão " + nome)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setMimeType("application/vnd.android.package-archive")
            .setDestinationInExternalFilesDir(atividade, null, "uau-equipe.apk");

        File anterior = new File(atividade.getExternalFilesDir(null), "uau-equipe.apk");
        if (anterior.exists()) {
            anterior.delete();
        }

        long id = gerente.enqueue(pedido);
        atividade.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(BAIXANDO, id).apply();
        Toast.makeText(atividade, "Baixando a atualização...", Toast.LENGTH_SHORT).show();

        BroadcastReceiver aoTerminar = new BroadcastReceiver() {
            @Override
            public void onReceive(Context contexto, Intent intent) {
                long terminado = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (terminado != id) {
                    return;
                }
                contexto.unregisterReceiver(this);
                if (baixouBem(gerente, id)) {
                    instalar(atividade);
                } else {
                    Toast.makeText(atividade, "Não deu para baixar a atualização.", Toast.LENGTH_LONG).show();
                }
            }
        };
        IntentFilter quandoBaixar = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        // A versão com `flags` só existe a partir do Android 13, e no 13+ ela é obrigatória para
        // receptor de evento do sistema. Chamar a nova num Android 10 derruba o app.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            atividade.registerReceiver(aoTerminar, quandoBaixar, Context.RECEIVER_EXPORTED);
        } else {
            atividade.registerReceiver(aoTerminar, quandoBaixar);
        }
    }

    private static boolean baixouBem(DownloadManager gerente, long id) {
        try (Cursor c = gerente.query(new DownloadManager.Query().setFilterById(id))) {
            if (c == null || !c.moveToFirst()) {
                return false;
            }
            return c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) == DownloadManager.STATUS_SUCCESSFUL;
        } catch (Exception erro) {
            return false;
        }
    }

    private static void instalar(Activity atividade) {
        File apk = new File(atividade.getExternalFilesDir(null), "uau-equipe.apk");
        if (!apk.exists()) {
            return;
        }
        // Android 8+ exige a permissão "instalar apps desconhecidos" **por app**. Sem ela, mandar
        // o instalador abrir não faz nada; o certo é levar a pessoa à tela onde ela libera.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !atividade.getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(
                atividade,
                "Libere \"instalar apps desconhecidos\" para o uau foods e toque em Atualizar de novo.",
                Toast.LENGTH_LONG
            ).show();
            atividade.startActivity(
                new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
                    .setData(Uri.parse("package:" + atividade.getPackageName()))
            );
            return;
        }

        Uri uri = FileProvider.getUriForFile(atividade, atividade.getPackageName() + ".fileprovider", apk);
        atividade.startActivity(
            new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK)
        );
    }
}
