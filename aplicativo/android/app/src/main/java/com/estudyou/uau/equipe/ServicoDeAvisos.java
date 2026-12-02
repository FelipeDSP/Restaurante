package com.estudyou.uau.equipe;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * Recebe o aviso do FCM e o mostra.
 *
 * Por que montar a notificação na mão, em vez de deixar o FCM mostrar sozinho: a notificação
 * automática só aparece com o app **fechado**, e some quando ele está aberto — justamente a hora
 * em que o garçom está com o celular na mão e precisa ver que a mesa 12 chamou. Montando aqui, o
 * aviso aparece sempre, e ainda leva o caminho da tela certa no toque.
 */
public class ServicoDeAvisos extends FirebaseMessagingService {

    private static final String TAG = "uau-app";

    /**
     * O token muda sozinho (reinstalação, limpeza de dados, rotação do Google). Quando isso
     * acontece o servidor ainda tem o antigo, que morre em silêncio — por isso o novo é entregue
     * à página na próxima abertura, que o registra de novo.
     */
    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        Log.i(TAG, "token do FCM trocado; a página registra na próxima abertura");
    }

    @Override
    public void onMessageReceived(RemoteMessage mensagem) {
        super.onMessageReceived(mensagem);

        Map<String, String> dados = mensagem.getData();
        RemoteMessage.Notification aviso = mensagem.getNotification();

        String titulo = aviso != null && aviso.getTitle() != null ? aviso.getTitle() : "uau foods";
        String corpo = aviso != null && aviso.getBody() != null ? aviso.getBody() : "";
        String caminho = dados.get("url");
        // A mesma "tag" do servidor: o aviso novo do mesmo assunto substitui o anterior em vez de
        // empilhar três linhas do mesmo pedido.
        String tag = dados.get("tag");

        if (corpo.isEmpty()) {
            return;
        }

        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (caminho != null && Avisos.caminhoInterno(caminho)) {
            intent.putExtra(Avisos.EXTRA_CAMINHO, caminho);
        }

        PendingIntent toque = PendingIntent.getActivity(
            this,
            tag != null ? tag.hashCode() : 0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder construtor = new NotificationCompat.Builder(this, Avisos.CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle(titulo)
            .setContentText(corpo)
            // Texto inteiro quando a pessoa puxa o aviso: "Mesa 12: pedido nº 34 pronto para
            // levar" não cabe numa linha em celular pequeno.
            .setStyle(new NotificationCompat.BigTextStyle().bigText(corpo))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setContentIntent(toque)
            .setAutoCancel(true);

        NotificationManager gerente = getSystemService(NotificationManager.class);
        if (gerente == null) {
            return;
        }
        // O canal pode não existir se o aviso chegar antes da primeira abertura do app.
        Avisos.criarCanal(this);
        gerente.notify(tag != null ? tag : "aviso", 1, construtor.build());
    }
}
