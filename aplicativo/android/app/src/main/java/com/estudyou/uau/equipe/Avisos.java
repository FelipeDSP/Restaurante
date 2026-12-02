package com.estudyou.uau.equipe;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;

/**
 * O canal de notificação da equipe e as regras de endereço dos avisos.
 *
 * O canal existe separado do resto porque é ele que carrega o que o navegador nunca deu: o toque
 * da casa (o mesmo `aviso.mp3` que a equipe já ouve na tela), a vibração e a importância máxima,
 * que faz o aviso aparecer por cima em vez de só na barra. No Android, isso é decidido na criação
 * do canal e **não muda depois** — mexer em som ou vibração exige um canal de id novo.
 */
final class Avisos {

    private Avisos() {}

    static final String CANAL = "chamados";
    static final String EXTRA_CAMINHO = "caminho";

    /** Mesmo endereço do `server.url` em capacitor.config.ts. */
    static final String SITE = "https://uau.estudyou.com";

    /**
     * Só caminho do próprio site. O aviso chega pela rede, então o endereço dele é dado de fora:
     * sem isto, um aviso forjado poderia mandar a WebView para qualquer lugar levando a sessão
     * da equipe junto. "//outro.site" é endereço de fora disfarçado de caminho — por isso a
     * segunda condição.
     */
    static boolean caminhoInterno(String caminho) {
        return caminho.startsWith("/") && !caminho.startsWith("//");
    }

    static void criarCanal(Context contexto) {
        NotificationManager gerente = contexto.getSystemService(NotificationManager.class);
        if (gerente == null || gerente.getNotificationChannel(CANAL) != null) {
            return;
        }

        NotificationChannel canal = new NotificationChannel(
            CANAL,
            "Chamados e pedidos",
            // MAX: é trabalho com cliente esperando na mesa. Aviso que fica quieto na barra não
            // serve para "mesa 12 pediu a conta".
            NotificationManager.IMPORTANCE_HIGH
        );
        canal.setDescription("Chamados do salão, pedidos do delivery e pratos prontos.");

        // USAGE_NOTIFICATION_RINGTONE toca no volume de toque, não no de mídia: numa cozinha
        // barulhenta, o volume de mídia costuma estar baixo e ninguém ouve.
        AudioAttributes audio = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        canal.setSound(Uri.parse("android.resource://" + contexto.getPackageName() + "/raw/aviso"), audio);

        canal.enableVibration(true);
        // Dois toques curtos, não um zumbido: no bolso, com barulho em volta, o padrão passa batido.
        canal.setVibrationPattern(new long[] { 0, 400, 200, 400 });
        canal.enableLights(true);
        canal.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        // Nada aqui é conversa privada do cliente (o texto da mensagem nunca vai no aviso), então
        // pode aparecer na tela de bloqueio — que é onde o garçom realmente vai ver.
        canal.setShowBadge(true);

        gerente.createNotificationChannel(canal);
    }
}
